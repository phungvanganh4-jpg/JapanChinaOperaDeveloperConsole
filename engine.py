"""DevConsole engine: a live model of the local clone and its GitHub remote.

Threads:
  local  - every localPollSeconds: git status + ref signature (cheap)
  remote - every remotePollSeconds: git ls-remote; fetch only when GitHub moved
  api    - every apiPollSeconds (token only): PRs and issues with ETags
Every change produces a new State snapshot that is broadcast over SSE.
"""
from __future__ import annotations

import collections
import hashlib
import json
import os
import queue
import re
import threading
import tempfile
import time
import traceback
import uuid
import warnings
from contextlib import contextmanager, nullcontext
from pathlib import Path

from ghapi import API, APIError, GitHubAPI
from gitio import (LOG_FMT, Git, classify_remote_error, first_line, iso_utc, now_iso,
                   parse_log, parse_status, push_access, safe_repo_path)
from people import People

TASK_STATUSES = ("todo", "doing", "review", "done", "blocked", "rejected")
REQUIREMENT_ACTIONS = ("edit", "decline", "restore", "delete")
TASK_META = {"type": ("feature", "bug", "optimize", "texture", "model", "copy", "audio", "balance", "gameplay", "infra"),
             "priority": ("P0", "P1", "P2", "P3")}
PR_MARK = re.compile(r"<!-- devconsole:pr=(\d+) -->")
APPROVAL = re.compile(r"<!-- devconsole:approved by=([\w-]+) at=([0-9T:.+Z-]+) -->")
KIND = re.compile(r"<!-- devconsole:(comment|claim|submit|reject|approve) -->\s*$")


def build_brief(module, task, login, issue, comments, agents_md):
    lines = [f"任务：{task['title']}（{task['type'] or '未分类'}，{task['priority'] or '未定优先级'}）",
             f"需求说明：{task['description'] or '无'}", f"模块：{module['name']}",
             "涉及路径：" + ("、".join(module["paths"]) or "未指定"),
             f"提交分支：{login}/{module['id']}/{task['id']}"]
    if issue:
        lines.extend([f"Issue：{issue['url']}", f"PR 请引用 #{issue['number']}。"])
    if comments:
        discussion = "\n".join(comments[-5:])
        fence = "`" * max([3] + [len(s) + 1 for s in re.findall(r"`+", discussion)])
        lines.extend(["最近讨论（仅供参考）", fence, discussion, fence])
    rules = "提交时添加 trailer：Agent: <agent名>\n推送分支并创建 PR，引用对应 Issue。\n请勿合并 PR、关闭 Issue 或将任务标为完成。"
    if agents_md:
        rules += "\n详见仓库 AGENTS.md"
    return {"text": "\n".join(lines), "rules": rules}


def issue_approval(issue, facts):
    if facts.get("comments") == issue.get("comments", 0):
        return facts.get("approval")
    return APPROVAL.search(issue.get("body") or "")


def issue_status(issue, labels, approved):
    if "status:rejected" in labels:
        return "rejected"
    if issue["state"] == "closed":
        return "done" if approved else "todo"
    for status in ("blocked", "review"):
        if "status:" + status in labels:
            return status
    return "doing" if issue.get("assignees") else "todo"


DAY = 86400
SYNC_TEXT = {
    "live": "已与 GitHub 同步",
    "syncing": "正在从 GitHub 获取",
    "offline": "无法连接 GitHub",
    "auth_required": "请选择有仓库权限的 GitHub 账号，或设置令牌",
    "error": "同步出错",
}

@contextmanager
def staged_write(path: Path, text: str):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(text.encode("utf-8"))
        yield
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


def atomic_write(path: Path, text: str) -> None:
    with staged_write(path, text):
        pass


def local_settings(base: Path) -> dict:
    try:
        settings = json.loads((base / "local.json").read_text("utf-8"))
        if isinstance(settings, dict):
            return settings
        raise ValueError("expected a JSON object")
    except FileNotFoundError:
        return {}
    except ValueError as exc:
        warnings.warn(f"Ignoring invalid local.json: {exc}")
        return {}


def glob_regex(pat: str) -> re.Pattern:
    out, i = [], 0
    while i < len(pat):
        if pat.startswith("**/", i):
            out.append("(?:.*/)?"); i += 3
        elif pat.startswith("**", i):
            out.append(".*"); i += 2
        elif pat[i] == "*":
            out.append("[^/]*"); i += 1
        elif pat[i] == "?":
            out.append("[^/]"); i += 1
        else:
            out.append(re.escape(pat[i])); i += 1
    return re.compile("^" + "".join(out) + "$")


def validate_roadmap(data) -> None:
    if not isinstance(data, dict) or not isinstance(data.get("modules"), list):
        raise ValueError("缺少 modules 列表")
    groups = data.get("groups", [])
    if not isinstance(groups, list) or any(not isinstance(g, dict) or not isinstance(g.get("id"), str) for g in groups):
        raise ValueError("groups 必须是含字符串 id 的对象列表")
    for module in data["modules"]:
        if not isinstance(module, dict) or not isinstance(module.get("id"), str):
            raise ValueError("module.id 必须是字符串")
        paths = module.get("paths", [])
        if not isinstance(paths, list) or not all(isinstance(p, str) for p in paths):
            raise ValueError("module.paths 必须是字符串列表")
        if not isinstance(module.get("group", ""), str):
            raise ValueError("module.group 必须是字符串")
        tasks = module.get("tasks", [])
        if not isinstance(tasks, list) or not all(isinstance(t, dict) for t in tasks):
            raise ValueError("module.tasks 必须是对象列表")
        for row in [module, *tasks]:
            for key in ("owner", "agent", "title", "status"):
                if row.get(key) is not None and not isinstance(row[key], str):
                    raise ValueError(f"{key} 必须是字符串或 null")


def dump_roadmap(data: dict) -> str:
    """Stable JSON layout: one task per line, so concurrent edits merge cleanly."""
    j = lambda v: json.dumps(v, ensure_ascii=False)
    lines = ["{"]
    keys = list(data)
    for i, k in enumerate(keys):
        tail = "," if i < len(keys) - 1 else ""
        v = data[k]
        if k == "groups" and isinstance(v, list):
            lines.append('  "groups": [')
            lines += [f"    {j(g)}{',' if n < len(v) - 1 else ''}" for n, g in enumerate(v)]
            lines.append("  ]" + tail)
        elif k == "modules" and isinstance(v, list):
            lines.append('  "modules": [')
            for n, m in enumerate(v):
                lines.append("    {")
                mk = list(m)
                for t, kk in enumerate(mk):
                    c = "," if t < len(mk) - 1 else ""
                    if kk == "tasks":
                        lines.append('      "tasks": [')
                        lines += [f"        {j(task)}{',' if u < len(m[kk]) - 1 else ''}" for u, task in enumerate(m[kk])]
                        lines.append("      ]" + c)
                    else:
                        lines.append(f"      {j(kk)}: {j(m[kk])}{c}")
                lines.append("    }" + ("," if n < len(v) - 1 else ""))
            lines.append("  ]" + tail)
        else:
            lines.append(f"  {j(k)}: {j(v)}{tail}")
    lines.append("}")
    return "\n".join(lines) + "\n"


class Subscriber:
    def __init__(self):
        self.ready = threading.Condition()
        self.events = collections.deque()
        self.snapshot = None
        self.closed = False

    def offer(self, event, data):
        with self.ready:
            if event == "snapshot":
                self.snapshot = (event, data)
            elif len(self.events) < 500:
                self.events.append((event, data))
            else:
                self.closed = True
            self.ready.notify()
            return not self.closed

    def get(self, timeout):
        with self.ready:
            if not self.ready.wait_for(lambda: self.closed or self.snapshot or self.events, timeout):
                raise queue.Empty
            if self.closed:
                return None
            if self.snapshot:
                snapshot, self.snapshot = self.snapshot, None
                return snapshot
            return self.events.popleft()


class Engine:
    def __init__(self, base: Path, cfg: dict, token: str | None, token_source: str | None = None):
        self.base, self.cfg = base, cfg
        self.repo = (base / cfg.get("repoPath", "../RegionMemes")).resolve()
        self.remote = cfg.get("remote", "origin")
        self.git = Git(self.repo, token, cfg.get("gitCredentialUser"))
        self._project_sig = None
        self.people = People([], {})
        self.regions = {}
        self._reload_project(initial=True)
        self.state_lock = threading.RLock()
        self.op_lock = threading.Lock()
        self.stop = threading.Event()
        self.remote_wake = threading.Event()
        self.api_poll_lock = threading.Lock()
        self.api_wake = threading.Event()
        self._subs: set[Subscriber] = set()
        self._subs_lock = threading.Lock()
        self.logs: collections.deque = collections.deque(maxlen=200)
        self.version = 0
        self.state: dict | None = None
        self.state_json = "null"
        self._digest = None
        self.local: dict | None = None
        self.remote_model: dict | None = None
        self._recorded_heads: dict | None = None
        self._remote_check_lock = threading.Lock()
        self._building_sig = None
        self._compose_error = None
        self._identity = ({}, 0.0)
        self._roadmap_cache = (None, None)
        self._plan_cache = (None, {})
        self._attr_cache = (None, {})
        self._graph_cache = (None, {})
        self._api_version = 0
        self._ci_cache = {}
        self.state_dir = base / ".state" / hashlib.md5(str(self.repo).lower().encode()).hexdigest()[:10]
        self.state_dir.mkdir(parents=True, exist_ok=True)
        self.comment_facts = {}
        self.issue_task_labels = set()
        self.events = self._load_events()

        url = self.git.run(["remote", "get-url", self.remote]).out.strip()
        m = re.search(r"github\.com[/:]([^/]+)/([^/]+?)(?:\.git)?/?$", url)
        self.owner, self.name = (m.group(1), m.group(2)) if m else ("", self.repo.name)
        head = self.git.run(["symbolic-ref", "--short", f"refs/remotes/{self.remote}/HEAD"]).out.strip()
        self.default_branch = head.split("/", 1)[1] if "/" in head else "main"
        self.api = GitHubAPI(self.owner, self.name, token, self.cfg.get("apiBase", API)) if token and self.owner else None
        self.accounts = []
        self._accounts_at = float("-inf")
        self.token_info = {"present": bool(token), "source": token_source, "login": None, "ok": None, "error": None, "hint": None}
        self._configure_hooks(None if token else cfg.get("gitCredentialUser"), startup=True)
        self.access = {"canPush": None, "checkedAt": None, "checkError": None}
        self.api_data = {"pulls": [], "issues": [], "ok": False, "error": None}
        self.sync = {"status": "syncing", "lastRemoteCheckAt": None, "lastFetchAt": None, "lastError": None,
                     "pollSeconds": cfg.get("remotePollSeconds", 10), "remoteHead": None, "localTrackingHead": None}
        if cfg.get("useLoginToken") and cfg.get("gitCredentialUser"):
            ok, message, _ = self.use_login(startup=True)
            if not ok:
                self.log("warn", "github", message)

    # ------------------------------------------------------------------ pub/sub
    def subscribe(self) -> Subscriber:
        q = Subscriber()
        with self._subs_lock:
            self._subs.add(q)
        return q

    def unsubscribe(self, q: Subscriber) -> None:
        with self._subs_lock:
            self._subs.discard(q)

    def broadcast(self, event: str, data_json: str) -> None:
        with self._subs_lock:
            for q in list(self._subs):
                if not q.offer(event, data_json):
                    self._subs.discard(q)

    def log(self, level: str, source: str, message: str) -> None:
        entry = {"ts": now_iso(), "level": level, "source": source, "message": message}
        self.logs.append(entry)
        print(f"[{entry['ts']}] {level:5} {source:7} {message}", flush=True)
        self.broadcast("log", json.dumps(entry, ensure_ascii=False))

    # ------------------------------------------------------------------ lifecycle
    def start(self) -> None:
        self._tick_local()
        self.log("info", "server", f"仓库 {self.owner}/{self.name}（{self.repo}），默认分支 {self.default_branch}")
        self.log("info", "github", "已配置 GitHub 令牌，PR/Issue 同步已开启" if self.api
                 else "未配置 GitHub 令牌：仅 git 模式（提交、分支、推送可用；PR/Issue 不可用）")
        loops = [("local", self.cfg.get("localPollSeconds", 2), self._tick_local, None),
                 ("remote", self.sync["pollSeconds"], self._tick_remote, self.remote_wake),
                 ("api", self.cfg.get("apiPollSeconds", 30), self._tick_api, self.api_wake)]
        for name, every, fn, wake in loops:
            threading.Thread(target=self._loop, args=(name, every, fn, wake), daemon=True, name=name).start()

    def _loop(self, name, every, fn, wake) -> None:
        while not self.stop.is_set():
            try:
                fn()
            except Exception as e:  # keep polling no matter what
                self.log("error", "server", f"{name} 轮询出错：{e}")
                traceback.print_exc()
            if wake:
                wake.wait(every)
                wake.clear()
            else:
                self.stop.wait(every)

    def _reload_project(self, initial=False) -> bool:
        """Merge config.json < <repo>/.devconsole.json < local.json for people/regions/agentOwners."""
        path = self.repo / ".devconsole.json"
        try:
            st = path.stat()
            sig = (st.st_mtime_ns, st.st_size)
        except OSError:
            sig = None
        if sig == self._project_sig and not initial:
            return False
        self._project_sig = sig
        repo_cfg = {}
        if sig:
            try:
                data = json.loads(path.read_text("utf-8"))
                if not isinstance(data, dict):
                    raise ValueError("expected a JSON object")
                repo_cfg = data
            except (OSError, ValueError) as exc:
                warnings.warn(f"Ignoring invalid .devconsole.json: {exc}")
        loc = local_settings(self.base)
        people: dict = {}
        for layer in (self.cfg, repo_cfg, loc):
            for p in layer.get("people") or []:
                if isinstance(p, dict) and p.get("key"):
                    people[p["key"]] = p
        regions, owners = {}, {}
        for layer in (self.cfg, repo_cfg, loc):
            if isinstance(layer.get("regions"), dict):
                regions.update(layer["regions"])
            if isinstance(layer.get("agentOwners"), dict):
                owners.update(layer["agentOwners"])
        self.people = People(list(people.values()), owners)
        self.regions = regions
        if not initial:
            self._attr_cache = (None, {})
            self.log("info", "server", "已重新载入 .devconsole.json")
            self.compose(force=True)
        return True

    def _tick_local(self) -> None:
        self._reload_project()
        self.refresh_accounts()
        self.refresh_local()
        self.compose()

    def _tick_remote(self) -> None:
        self.check_remote()
        self.compose()

    def _tick_api(self) -> None:
        with self.api_poll_lock:
            self._poll_api()

    def _poll_api(self):
        api = self.api
        if api is None:
            return
        login = self.token_info["login"]
        try:
            if not login:
                login = self._validate_token(api)
            pulls, issues = api.poll()
            ci = {}
            for p in pulls:
                sha = p.get("head", {}).get("sha")
                if sha and p["state"] == "open" and sha not in ci:
                    ci[sha] = self._check_runs(api, sha)
            pulls = [dict(p, ci=ci.get(p.get("head", {}).get("sha")) if p["state"] == "open" else None)
                     for p in pulls]
            error = None
        except APIError as e:
            error = str(e).replace(api._token, "[redacted]")
        except Exception:
            error = "无法读取 GitHub API 响应"
        with self.state_lock:
            if self.api is not api:
                return
            if login and not self.token_info["login"]:
                self._configure_hooks(login, startup=True)
            hint = self.token_info["hint"] if self.token_info["login"] else (None if login else error)
            self.token_info = dict(self.token_info, login=login, ok=not error, error=error, hint=hint)
            if not error:
                if (pulls, issues) != (self.api_data["pulls"], self.api_data["issues"]):
                    self._api_version += 1
                self.api_data.update(pulls=pulls, issues=issues)
                self.issue_task_labels = {label["name"] for i in issues for label in i.get("labels", [])
                                          if label["name"].startswith("task:")}
                self._ci_cache = {sha: self._ci_cache[sha] for sha in ci if sha in self._ci_cache}
            if error and self.api_data["error"] != error:
                self.log("error", "github", error)
            self.api_data.update(ok=not error, error=error)
        self.compose()

    def _check_runs(self, api, sha):
        cached = self._ci_cache.get(sha)
        if cached and cached[0] is api and time.monotonic() < cached[1]:
            return cached[2]
        checks, page = [], 1
        try:
            while True:
                batch = api.get(f"{api.repo}/commits/{sha}/check-runs?per_page=100&page={page}")
                checks.extend(batch["check_runs"])
                if not batch["check_runs"] or len(checks) >= batch.get("total_count", len(checks)):
                    break
                page += 1
        except APIError as exc:
            self.log("warn", "github", f"无法读取 {sha[:7]} 的检查结果：{exc}")
            return None
        completed = [c.get("conclusion") for c in checks if c["status"] == "completed"]
        if any(c not in ("success", "neutral", "skipped") for c in completed):
            status = "failure"
        else:
            status = "success" if checks and len(completed) == len(checks) else "pending"
        # Recheck pending heads on the next poll and pick up reruns of finished checks.
        self._ci_cache[sha] = (api, time.monotonic() + (0 if status == "pending" else 300), status)
        return status

    # ------------------------------------------------------------------ local
    def refresh_local(self) -> None:
        r = self.git.run(["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"], timeout=20)
        if not r.ok:
            self.log("error", "git", f"git status 失败：{first_line(r.err)}")
            return
        st = parse_status(r.out)
        st["remoteSig"] = self.remote_signature()
        st["outgoing"], st["incoming"] = [], []
        base = st["upstream"] or f"{self.remote}/{self.default_branch}"
        if st["head"] and (st["ahead"] or not st["upstream"]):
            st["outgoing"] = self._log([f"{base}..HEAD", "-n", "100"])
        if st["head"] and st["behind"]:
            st["incoming"] = self._log([f"HEAD..{base}", "-n", "100"])
        with self.state_lock:
            ident, at = self._identity
            if time.time() - at > 30:
                self._configure_hooks()
                ident = {"name": self.git.run(["config", "user.name"]).out.strip(),
                         "email": self.git.run(["config", "user.email"]).out.strip(),
                         "scope": "local" if self.git.run(["config", "--local", "user.email"]).out.strip() else "global"}
                self._identity = (ident, time.time())
            st["identity"] = ident
            self.local = st

    def _log(self, args: list[str]) -> list[dict]:
        r = self.git.run(["log", f"--format={LOG_FMT}", "--name-only", *args], timeout=30)
        commits = parse_log(r.out) if r.ok else []
        for c in commits:
            tips = (ref.removeprefix(self.remote + "/") for ref in c["refs"] if not ref.startswith("tag: "))
            c["person"], c["agent"] = self.people.attribute(c, tips)
        return commits

    # ------------------------------------------------------------------ remote
    def _set_sync(self, **kw) -> None:
        prev = self.sync["status"]
        self.sync.update(kw)
        now = self.sync["status"]
        if now != prev:
            if now == "live":
                self.log("info", "poller", "已与 GitHub 同步")
            elif now != "syncing":
                self.log("warn" if now == "offline" else "error", "poller",
                         f"{SYNC_TEXT[now]}（{self.sync['lastError']}）")

    def check_remote(self) -> bool:
        with self._remote_check_lock:
            return self._check_remote()

    def _check_remote(self) -> bool:
        r = self.git.run(["ls-remote", "--heads", "--tags", self.remote], timeout=30)
        if not r.ok:
            status, err = classify_remote_error(r.err or r.out), first_line(r.err or r.out)
            self._remote_fails = getattr(self, "_remote_fails", 0) + 1
            if self._remote_fails == 1 and status != "auth_required" and self.sync["status"] == "live":
                self.sync["lastError"] = err
                self.log("info", "poller", "GitHub 连接抖动，已自动重试")
            else:
                self._set_sync(status=status, lastError=err)
            return False
        self._remote_fails = 0
        heads, tags = {}, {}
        for line in r.out.splitlines():
            sha, _, ref = line.partition("\t")
            if ref.startswith("refs/heads/"):
                heads[ref[11:]] = sha
            elif ref.startswith("refs/tags/") and not ref.endswith("^{}"):
                tags[ref[10:]] = sha
        tracking, local_tags = {}, {}
        for line in self.git.run(["for-each-ref", "--format=%(objectname) %(refname)",
                                  f"refs/remotes/{self.remote}", "refs/tags"]).out.splitlines():
            sha, _, ref = line.partition(" ")
            prefix = f"refs/remotes/{self.remote}/"
            if ref.startswith(prefix) and ref != prefix + "HEAD":
                tracking[ref[len(prefix):]] = sha
            elif ref.startswith("refs/tags/"):
                local_tags[ref[10:]] = sha
        tags_changed = any(local_tags.get(tag) != sha for tag, sha in tags.items())
        self.sync.update(lastRemoteCheckAt=now_iso(), remoteHead=heads.get(self.default_branch))
        ok = True
        if heads != tracking or tags_changed:
            self._set_sync(status="syncing")
            self.compose()
            with self.op_lock:
                ok = self._fetch(tags_changed)
        self._recorded_heads = (heads if self._recorded_heads is None else
                                self._record_branch_events(self._recorded_heads, heads))
        if not ok:
            return False
        self._set_sync(status="live", lastError=None)
        return True

    def _fetch(self, tags_changed: bool) -> bool:
        tag_args = ["--tags", "--force"] if tags_changed else []
        heads = f"+refs/heads/*:refs/remotes/{self.remote}/*"
        r = self.git.run(["fetch", "--prune", "--no-prune-tags", "--refmap=", *tag_args, self.remote, heads], timeout=120)
        if r.ok:
            self.sync["lastFetchAt"] = now_iso()
            changed = [ln.strip() for ln in r.err.splitlines() if "->" in ln]
            if changed:
                self.log("info", "git", "从 GitHub 获取了更新：" + "；".join(changed[:6]))
        else:
            self._set_sync(status=classify_remote_error(r.err), lastError=first_line(r.err))
        return r.ok

    def _record_branch_events(self, old: dict, new: dict) -> dict:
        recorded = new.copy()
        added = []
        for name in new.keys() - old.keys():
            added.append(("branch_created", name, new[name], f"新建分支 {name}"))
        for name in old.keys() - new.keys():
            added.append(("branch_deleted", name, old[name], f"删除分支 {name}"))
        for name in new.keys() & old.keys():
            if new[name] != old[name]:
                r = self.git.run(["merge-base", "--is-ancestor", old[name], new[name]])
                if r.code == 1:
                    added.append(("force_push", name, new[name], f"{name} 被强制推送（历史被改写）"))
                elif not r.ok:
                    recorded[name] = old[name]  # Retry ancestry after a failed fetch.
        for kind, name, sha, text in added:
            self.events.append({"id": f"e:{uuid.uuid4().hex[:10]}", "ts": now_iso(), "type": kind,
                                "branch": name, "sha": sha, "text": text})
            self.log("warn" if kind == "force_push" else "info", "poller", text)
        if added:
            self.events = self.events[-200:]
            (self.state_dir / "events.json").write_text(json.dumps(self.events, ensure_ascii=False), "utf-8")

        return recorded

    def _load_events(self) -> list:
        try:
            return json.loads((self.state_dir / "events.json").read_text("utf-8"))
        except (OSError, ValueError):
            return []

    def remote_signature(self):
        refs = self.git.run(["for-each-ref", "--format=%(objectname) %(refname)",
                             f"refs/remotes/{self.remote}", "refs/tags"]).out
        return hashlib.md5(refs.encode()).hexdigest()

    def build_remote_model(self, sig: str) -> dict | None:
        if self.remote_signature() != sig:
            return None
        rd = f"refs/remotes/{self.remote}/{self.default_branch}"
        tracking_head = self.git.run(["rev-parse", "--verify", "-q", rd]).out.strip() or None
        commits = self._log([f"--remotes={self.remote}", "--source", "--date-order", "-n", "2000"])
        default_set = set(self.git.run(["rev-list", "-n", "5000", tracking_head]).out.split()) if tracking_head else set()
        by_sha = {c["sha"]: c for c in commits}
        branches = []
        prefix = f"refs/remotes/{self.remote}/"
        fmt = "--format=%(refname)%1f%(objectname)"
        counts_fmt = fmt + f"%1f%(ahead-behind:{rd})" if tracking_head else fmt
        refs = self.git.run(["for-each-ref", counts_fmt, prefix])
        if not refs.ok and "unknown field name" in refs.err:
            refs = self.git.run(["for-each-ref", fmt, prefix])
        if not refs.ok:
            raise RuntimeError(first_line(refs.err))
        for line in refs.out.splitlines():
            ref, sha, *counts = line.split("\x1f")
            name = ref[len(prefix):]
            if name == "HEAD":
                continue
            b = {"name": name, "sha": sha, "isDefault": name == self.default_branch,
                 "ahead": 0, "behind": 0, "files": []}
            if not b["isDefault"] and tracking_head:
                cnt = (counts[0].split() if counts else
                       self.git.run(["rev-list", "--left-right", "--count", f"{ref}...{rd}"]).out.split())
                if len(cnt) == 2:
                    b["ahead"], b["behind"] = map(int, cnt)
                if b["ahead"]:
                    b["files"] = self.git.run(["diff", "--name-only", f"{rd}...{ref}"]).out.splitlines()
            if sha not in by_sha:
                extra = self._log(["-1", sha])
                if extra:
                    by_sha[sha] = extra[0]
            branches.append(b)
        ordered = sorted(by_sha.values(), key=lambda c: c["ts"], reverse=True)
        return {"sig": self.remote_signature(), "commits": ordered, "bySha": by_sha, "defaultSet": default_set,
                "branches": branches, "trackingHead": tracking_head}

    # ------------------------------------------------------------------ roadmap
    def load_roadmap(self) -> dict:
        rp = self.cfg.get("roadmapPath", "roadmap.json")
        local_path = self.repo / rp
        dirty = any(c["path"] == rp for c in self.local["changes"])
        try:
            st = local_path.stat()
            lkey = (st.st_mtime_ns, st.st_size)
        except OSError:
            lkey = None
        key = (self.remote_model["trackingHead"], lkey, dirty)
        if self._roadmap_cache[0] == key:
            return self._roadmap_cache[1]
        remote_txt = None
        if self.remote_model["trackingHead"]:
            r = self.git.run(["show", f"{self.remote}/{self.default_branch}:{rp}"])
            remote_txt = r.out if r.ok else None
        candidates = []
        if dirty and lkey:
            candidates.append(("local", local_path, "roadmap.json 有本地未推送的修改，提交并推送后队友才能看到"))
        if remote_txt is not None:
            candidates.append(("remote", remote_txt, None))
        if not dirty and lkey:
            candidates.append(("local", local_path, "roadmap.json 已在本地提交，但还没有推送到 GitHub"))
        draft = self.base / "roadmap.default.json"
        candidates.append(("draft", draft, "仓库里还没有 roadmap.json，当前显示控制台自带的草稿；"
                                           "在任务卡上修改状态会在仓库中生成 roadmap.json"))
        errors = []
        for source, text, note in candidates:
            try:
                data = json.loads(text.read_text("utf-8") if isinstance(text, Path) else text)
                validate_roadmap(data)
            except Exception as e:
                errors.append(f"{source} 版本解析失败：{e}")
                continue
            if errors:
                note = "；".join(errors + ([note] if note else []))
            res = {"data": data, "source": source, "path": rp, "dirty": dirty, "note": note,
                   "digest": hashlib.md5(json.dumps(data, sort_keys=True).encode()).hexdigest()}
            self._roadmap_cache = (key, res)
            return res
        raise RuntimeError("roadmap 无法解析：" + "；".join(errors))

    # ------------------------------------------------------------------ compose
    def compose(self, force: bool = False) -> None:
        try:
            self._compose(force)
        except Exception as exc:
            message = f"状态生成失败：{type(exc).__name__}: {exc}"
            with self.state_lock:
                self.sync["lastError"] = message
                if self._compose_error == message:
                    return
                self._compose_error = message
                self.log("error", "server", message)
                if self.state:
                    sync = dict(self.state["sync"], status="error", statusText=SYNC_TEXT["error"], lastError=message)
                    self.version += 1
                    self.state = dict(self.state, version=self.version, generatedAt=now_iso(), sync=sync)
                    self.state_json = json.dumps(self.state, ensure_ascii=False)
                    self.broadcast("snapshot", self.state_json)

    def _compose(self, force: bool) -> None:
        with self.state_lock:
            if self.local is None:
                return
            sig = self.local["remoteSig"]
            rebuild = self.remote_model is None or sig != self.remote_model["sig"]
            if rebuild:
                if self._building_sig is not None:
                    return
                self._building_sig = sig
        if rebuild:
            try:
                model = self.build_remote_model(sig)
                with self.state_lock:
                    if model and self.local["remoteSig"] == sig == model["sig"] and (
                            not model["trackingHead"] or model["trackingHead"] in model["bySha"]):
                        self.remote_model = model
            finally:
                with self.state_lock:
                    self._building_sig = None
        with self.state_lock:
            if self.remote_model is None or self.remote_model["sig"] != self.local["remoteSig"]:
                return
            if self._compose_error and self.sync["lastError"] == self._compose_error:
                self.sync["lastError"] = None
            roadmap = self.load_roadmap()
            state = self._assemble(roadmap)
            self._graph_version = (sig, self._api_version, roadmap["digest"], self._project_sig)
            self._graph_roadmap = roadmap
            force = force or bool(self._compose_error)
            self._compose_error = None
            digest = hashlib.md5(json.dumps(state, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
            if digest == self._digest and not force:
                return
            self._digest = digest
            self.version += 1
            state = {"version": self.version, "generatedAt": now_iso(), **state}
            self.state = state
            self.state_json = json.dumps(state, ensure_ascii=False)
            self.broadcast("snapshot", self.state_json)

    def _matchers(self, roadmap: dict):
        digest, cache = self._attr_cache
        if digest != roadmap["digest"]:
            cache = {}
            self._attr_cache = (roadmap["digest"], cache)
            self._module_res = [(m["id"], [glob_regex(p) for p in m.get("paths", [])])
                                for m in roadmap["data"]["modules"]]
        res = self._module_res

        def mods_for(paths) -> list[str]:
            return [mid for mid, rxs in res if any(rx.match(p) for p in paths if p for rx in rxs)]

        def commit_mods(c) -> list[str]:
            if c["sha"] not in cache:
                cache[c["sha"]] = mods_for(c["files"])
            return cache[c["sha"]]
        return mods_for, commit_mods

    def _pub_commit(self, c: dict, mods: list[str]) -> dict:
        return {"sha": c["sha"], "short": c["sha"][:7], "subject": c["subject"], "date": c["date"],
                "authorName": c["authorName"], "authorEmail": c["authorEmail"],
                "person": c.get("person"), "agent": c.get("agent"), "modules": mods, "refs": c["refs"]}

    def _assemble(self, roadmap: dict) -> dict:
        rm, loc, people = self.remote_model, self.local, self.people
        now = time.time()
        mods_for, commit_mods = self._matchers(roadmap)
        mdefs = roadmap["data"]["modules"]
        mod_ids = {m["id"] for m in mdefs}
        def empty_work():
            return {"modules": set(), "branches": [], "tasks": [], "lastActiveAt": None}

        current = collections.defaultdict(empty_work)
        delegated, agent_owners = collections.defaultdict(dict), collections.defaultdict(set)
        def record(person, agent, mods, date=None, *, recent=False, recent48=False, branch=None, task=None):
            rows = [current[agent or person]]
            if agent:
                row = delegated[person].setdefault(agent, {"agent": agent, "commits7d": 0, "commits48h": 0, **empty_work()})
                row["commits7d"] += recent
                row["commits48h"] += recent48
                rows.append(row)
                if person:
                    agent_owners[agent].add(person)
            for row in rows:
                row["modules"].update(mods)
                if date and date > (row["lastActiveAt"] or ""):
                    row["lastActiveAt"] = date
                if branch:
                    row["branches"].append(branch)
                if task:
                    row["tasks"].append(task)

        # commit history -> contributors, last commits, people activity
        contrib = {mid: {} for mid in mod_ids}
        last_commit = {}
        for c in rm["commits"]:
            mods = commit_mods(c)
            keys = [k for k in (c["person"], c["agent"]) if k]
            recent = now - c["ts"] < 7 * DAY
            record(c["person"], c["agent"], mods if recent else (), c["date"], recent=recent,
                   recent48=now - c["ts"] < 2 * DAY)
            for m in mods:
                last_commit.setdefault(m, c)
                for k in keys:
                    e = contrib[m].setdefault(k, {"person": k, "commits": 0, "lastAt": c["date"]})
                    e["commits"] += 1

        # branches
        branches, branch_mods = [], collections.defaultdict(list)
        active_days = self.cfg.get("activeBranchDays", 14)
        for b in rm["branches"]:
            lc = rm["bySha"].get(b["sha"])
            segs = b["name"].split("/")
            mods = [s for s in segs[1:] if s in mod_ids] or mods_for(b["files"])
            person, agent = people.attribute(lc, [b["name"]]) if lc else (None, None)
            merged = not b["isDefault"] and b["ahead"] == 0
            active = (not b["isDefault"] and not merged and lc is not None and now - lc["ts"] < active_days * DAY)
            pb = {"name": b["name"], "sha": b["sha"], "short": b["sha"][:7], "isDefault": b["isDefault"],
                  "lastCommit": dict(self._pub_commit(lc, commit_mods(lc)), person=person, agent=agent) if lc else None,
                  "ahead": b["ahead"], "behind": b["behind"], "modules": mods,
                  "person": person, "agent": agent, "merged": merged, "active": active}
            branches.append(pb)
            if active:
                for m in mods:
                    branch_mods[m].append(pb)
                record(person, agent, mods, lc["date"], branch=b["name"])
        branches.sort(key=lambda b: (not b["isDefault"], -(rm["bySha"].get(b["sha"], {}).get("ts", 0))))

        # local changes
        changes, local_mods = [], collections.Counter()
        for ch in loc["changes"]:
            mods = mods_for([ch["path"], ch["origPath"]])
            local_mods.update(mods)
            changes.append({**ch, "modules": mods})

        # GitHub API overlay
        pulls, issues, issue_tasks = [], [], collections.defaultdict(list)
        overlays = {}
        roadmap_keys = {f"task:{m['id']}/{t['id']}": (m["id"], str(t["id"]))
                        for m in mdefs for t in m.get("tasks", []) if "id" in t}
        branch_by_name = {b["name"]: b for b in branches}
        pulls_by_issue, pulls_by_number, pulls_by_task = {}, {}, {}
        deleted_tasks = set()
        plan_pr = None
        repo_slug = re.escape(f"{self.owner}/{self.name}")
        references = re.compile(rf"(?<![\w/])(?:{repo_slug}#|https://github\.com/{repo_slug}/issues/|#)(\d+)\b", re.I)
        for p in self.api_data["pulls"]:
            labels = [l["name"] for l in p.get("labels", [])]
            head = p.get("head", {}).get("ref", "")
            mods = sorted({l[7:] for l in labels if l.startswith("module:")} & mod_ids
                          | set(branch_by_name.get(head, {}).get("modules", [])))
            state = "merged" if p.get("merged_at") else p.get("state", "open")
            pulls.append({"number": p["number"], "title": p["title"], "state": state, "draft": p.get("draft", False),
                          "headSha": p.get("head", {}).get("sha"), "ci": p.get("ci"),
                          "author": people.by_login(p["user"]["login"]) if p.get("user") else None,
                          "branch": head, "base": p.get("base", {}).get("ref", ""), "url": p["html_url"],
                          "updatedAt": iso_utc(p["updated_at"])[0], "createdAt": iso_utc(p["created_at"])[0],
                          "mergedAt": iso_utc(p["merged_at"])[0] if p.get("merged_at") else None, "modules": mods})
            pulls_by_number[p["number"]] = pulls[-1]
            parts = head.split("/", 3)
            if state in ("open", "merged") and len(parts) >= 3 and parts[0]:
                key = (parts[1], parts[2])
                previous = pulls_by_task.get(key)
                if not previous or (state == "open", p["number"]) > (previous["state"] == "open", previous["number"]):
                    pulls_by_task[key] = {k: pulls[-1][k] for k in ("number", "url", "state")}
            if (re.fullmatch(r"[^/]+/plan/.+", head) and self.token_info["login"]
                    and (p.get("user") or {}).get("login", "").lower() == self.token_info["login"].lower()
                    and (plan_pr is None or p["number"] > plan_pr["number"])):
                plan_pr = dict(number=p["number"], url=p["html_url"], state=state, autoMerge=bool(p.get("auto_merge")))
            for number in references.findall(p.get("body") or ""):
                pulls_by_issue.setdefault(int(number), pulls[-1])
        for i in self.api_data["issues"]:
            labels = [l["name"] for l in i.get("labels", [])]
            matches = [roadmap_keys[l] for l in labels if l in roadmap_keys]
            if "devconsole:deleted" in labels:
                deleted_tasks.update(matches)
                continue
            mods = sorted({l[7:] for l in labels if l.startswith("module:")} & mod_ids)
            assignees = [people.by_login(a["login"]) for a in i.get("assignees", [])]
            issues.append({"number": i["number"], "title": i["title"], "state": i["state"], "assignees": assignees,
                           "labels": labels, "url": i["html_url"], "updatedAt": iso_utc(i["updated_at"])[0],
                           "createdAt": iso_utc(i["created_at"])[0], "modules": mods})
            number = i["number"]
            fact = self.comment_facts.get(number, {})
            approval = issue_approval(i, fact)
            approved = approval and i["state"] == "closed"
            owner = next((k for k in assignees if not people.is_agent(k)), None)
            agent = next((people.label(l[6:], "agent") for l in labels if l.startswith("agent:")), None)
            agent = agent or next((k for k in assignees if people.is_agent(k)), None)
            saved_pr = PR_MARK.search(i.get("body") or "")
            pr_num = fact.get("pr") or (int(saved_pr[1]) if saved_pr else None)
            linked = pulls_by_number.get(pr_num) or pulls_by_issue.get(number)
            pr = {k: linked[k] for k in ("number", "url", "state")} if linked else None
            fields = dict(status=issue_status(i, labels, approved), owner=owner, agent=agent,
                          claimedBy=owner, issue=dict(number=number, url=i["html_url"], state=i["state"],
                                                      comments=i.get("comments", 0)), pr=pr,
                          approvedBy=people.by_login(approval[1]) if approved else None,
                          approvedAt=approval[2] if approved else None,
                          number=number, url=i["html_url"], updatedAt=iso_utc(i["updated_at"])[0],
                          description=PR_MARK.sub("", APPROVAL.sub("", i.get("body") or "")).strip())
            for key, allowed in TASK_META.items():
                fields[key] = next((v for v in allowed if f"{key}:{v}" in labels), None)
            for key in matches:
                overlays[key] = fields
            if not matches:
                for m in mods:
                    issue_tasks[m].append(dict(fields, id=f"#{number}", title=i["title"], source="issue"))

        # modules
        modules, group_acc = [], collections.defaultdict(lambda: [0, 0, []])
        for md in mdefs:
            mid = md["id"]
            tasks = []
            for t in md.get("tasks", []):
                if (mid, str(t.get("id"))) in deleted_tasks:
                    continue
                st = t.get("status", "todo")
                tasks.append({"type": t.get("type"), "priority": t.get("priority"), "description": t.get("description", ""),
                              "issue": None, "claimedBy": None, "pr": None, "approvedBy": None, "approvedAt": None,
                              "id": str(t.get("id", "")), "title": t.get("title", ""),
                              "status": st if st in TASK_STATUSES else "todo",
                              "owner": people.label(t.get("owner"), "human"),
                              "agent": people.label(t.get("agent"), "agent"),
                              "declineReason": t.get("declineReason"), "source": "roadmap", "number": None, "url": None, "updatedAt": None})
                tasks[-1].update(overlays.get((mid, tasks[-1]["id"]), {}))
            tasks += issue_tasks.get(mid, [])
            for t in tasks:
                if not t["pr"]:
                    t["pr"] = pulls_by_task.get((mid, t["id"]))
            done = sum(t["status"] == "done" for t in tasks)
            total = len(tasks)
            statuses = {t["status"] for t in tasks}
            mpulls = [p["number"] for p in pulls if mid in p["modules"] and p["state"] == "open"]
            if md.get("status") in ("planned", "active", "review", "done", "blocked"):
                status = md["status"]
            elif total and done == total:
                status = "done"
            elif "doing" in statuses or branch_mods.get(mid) or mpulls:
                status = "active"
            elif "review" in statuses:
                status = "review"
            elif "blocked" in statuses:
                status = "blocked"
            elif done:
                status = "active"
            else:
                status = "planned"
            owners = []
            for t in sorted(tasks, key=lambda t: t["status"] == "done"):
                if not people.is_agent(t["agent"]):
                    t["agent"] = None
                if people.is_agent(t["owner"]):
                    t["agent"], t["owner"] = t["agent"] or t["owner"], None
                if t["status"] in ("doing", "review"):
                    record(t["owner"], t["agent"], [mid], t["updatedAt"], task=f"{mid}/{t['id']}")
                for k in (t["owner"], t["agent"]):
                    if k and k not in owners:
                        owners.append(k)
            lc = last_commit.get(mid)
            bts = [rm["bySha"][b["sha"]]["ts"] for b in branch_mods[mid]]
            last_ts = max(bts + ([lc["ts"]] if lc else []), default=None)
            modules.append({
                "id": mid, "group": md.get("group", ""), "name": md.get("name", mid),
                "description": md.get("description", ""), "regions": md.get("regions", []),
                "paths": md.get("paths", []), "status": status,
                "progress": {"done": done, "total": total, "pct": round(100 * done / total) if total else 0},
                "tasks": tasks, "owners": owners,
                "contributors": sorted(contrib[mid].values(), key=lambda e: -e["commits"]),
                "activeBranches": [b["name"] for b in branch_mods.get(mid, [])],
                "localChanges": local_mods.get(mid, 0),
                "lastCommit": self._pub_commit(lc, commit_mods(lc)) if lc else None,
                "lastActivityAt": iso_ts(last_ts) if last_ts else None,
                "pulls": mpulls,
            })
            g = group_acc[md.get("group", "")]
            g[0] += done; g[1] += total; g[2].append(mid)
        groups = []
        for gd in roadmap["data"].get("groups", []):
            d, t, ids = group_acc.get(gd["id"], [0, 0, []])
            groups.append({"id": gd["id"], "name": gd.get("name", gd["id"]), "path": gd.get("path", ""),
                           "description": gd.get("description", ""), "moduleIds": ids,
                           "progress": {"done": d, "total": t, "pct": round(100 * d / t) if t else 0}})

        # people
        ident = loc["identity"]
        me = people.resolve(ident.get("name", ""), ident.get("email", "")) if ident.get("email") else None
        def public_work(row):
            work = dict(row, modules=sorted(row["modules"]))
            if "agent" in row:
                work["state"] = "recent" if row["commits48h"] else "assigned"
            return work

        out_people, members, active_people = {}, [], []
        cutoff = iso_ts(now - 7 * DAY)
        for key in list(people.p):
            own = public_work(current[key])
            out_people[key] = {**people.public(key), "current": own}
            if people.is_agent(key):
                out_people[key]["owners"] = sorted(agent_owners[key])
                continue
            agents = [public_work(row) for row in delegated[key].values()]
            members.append({"person": key, "current": own, "agents": agents})
            if any((row["lastActiveAt"] or "") > cutoff for row in [own, *agents]):
                active_people.append(key)
        members.sort(key=lambda m: m["current"]["lastActiveAt"] or "", reverse=True)

        # activity feed
        activity = []
        for c in rm["commits"][:100]:
            activity.append({"id": f"c:{c['sha']}", "ts": c["date"], "type": "commit", "person": c["person"],
                             "agent": c["agent"], "branch": c["source"] or None, "sha": c["sha"],
                             "text": c["subject"], "modules": commit_mods(c)})
        for e in self.events[-100:]:
            b = branch_by_name.get(e["branch"])
            activity.append({**e, "person": b["person"] if b else None, "agent": b["agent"] if b else None,
                             "modules": b["modules"] if b else []})
        for p in pulls[:30]:
            verb = {"merged": "合并了", "closed": "关闭了", "open": "打开了"}[p["state"]]
            activity.append({"id": f"pr:{p['number']}", "ts": p["mergedAt"] or p["updatedAt"], "type": "pr",
                             "person": p["author"], "agent": None, "branch": p["branch"], "sha": None,
                             "text": f"{verb} PR #{p['number']}：{p['title']}", "modules": p["modules"]})
        for i in issues[:30]:
            activity.append({"id": f"is:{i['number']}", "ts": i["updatedAt"], "type": "issue",
                             "person": i["assignees"][0] if i["assignees"] else None, "agent": None,
                             "branch": None, "sha": None,
                             "text": f"{'关闭了' if i['state'] == 'closed' else '更新了'} Issue #{i['number']}：{i['title']}",
                             "modules": i["modules"]})
        activity.sort(key=lambda a: a["ts"], reverse=True)

        default_commits = [self._pub_commit(c, commit_mods(c)) for c in rm["commits"]
                           if c["sha"] in rm["defaultSet"]][: self.cfg.get("recentCommits", 60)]
        tasks_total = sum(m["progress"]["total"] for m in modules)
        tasks_done = sum(m["progress"]["done"] for m in modules)
        sync = {**self.sync, "localTrackingHead": rm["trackingHead"], "statusText": SYNC_TEXT[self.sync["status"]],
                "api": {"mode": "token" if self.api else "none", "ok": self.api_data["ok"],
                        "error": self.api_data["error"], "rateLimit": self.api.rate_limit if self.api else None}}
        files = list(self.plan_changes(loc["head"]))
        return {
            "auth": self.auth(), "plan": dict(files=files, dirty=bool(files), pr=plan_pr),
            "repo": {"path": str(self.repo), "owner": self.owner, "name": self.name,
                     "url": f"https://github.com/{self.owner}/{self.name}" if self.owner else "",
                     "defaultBranch": self.default_branch},
            "sync": sync,
            "local": {"branch": loc["branch"], "head": loc["head"], "upstream": loc["upstream"],
                      "ahead": loc["ahead"], "behind": loc["behind"], "detached": loc["detached"],
                      "conflicts": loc["conflicts"],
                      "identity": {"name": ident.get("name", ""), "email": ident.get("email", ""), "person": me},
                      "changes": changes,
                      "outgoing": [self._pub_commit(c, commit_mods(c)) for c in loc["outgoing"]],
                      "incoming": [self._pub_commit(c, commit_mods(c)) for c in loc["incoming"]]},
            "summary": {"modules": len(modules), "modulesDone": sum(m["status"] == "done" for m in modules),
                        "tasks": tasks_total, "tasksDone": tasks_done,
                        "pct": round(100 * tasks_done / tasks_total) if tasks_total else 0,
                        "activePeople": sorted(active_people)},
            "regions": self.regions,
            "groups": groups, "modules": modules, "people": out_people,
            "members": members, "unassignedAgents": [public_work(row) for row in delegated[None].values()],
            "branches": branches,
            "commits": default_commits, "activity": activity[:100], "pulls": pulls, "issues": issues,
            "roadmap": {k: roadmap[k] for k in ("source", "path", "dirty", "note")},
        }

    # ------------------------------------------------------------------ operations
    def plan_changes(self, sha):
        paths = [self.repo / name for name in ("roadmap.json", ".devconsole.json")]
        stamps = tuple(path.stat().st_mtime_ns if path.is_file() else None for path in paths)
        cached, changes = self._plan_cache
        if (sha, stamps) != cached:
            changes = {}
            names = [path.name for path in paths]
            tracked = ["diff", "--no-renames", "--name-only", sha] if sha else ["ls-files", "--cached"]
            dirty = set()
            for args in (tracked, ["ls-files", "--others"]):
                result = self.git.run([*args, "--", *names])
                if not result.ok:
                    raise ValueError(result.err)
                dirty.update(result.out.splitlines())
            for path, stamp in zip(paths, stamps):
                if path.name not in dirty:
                    continue
                blob = self.git.run(["show", f"{sha}:{path.name}"], binary=True) if sha else None
                old = blob.out if blob and blob.ok else None
                new = path.read_bytes() if stamp is not None else None
                changes[path.name] = old, new
            self._plan_cache = (sha, stamps), changes
        return changes

    def submit_plan(self, message):
        extra = {}
        def checked(*args):
            result = self.git.run(list(args))
            if not result.ok:
                raise ValueError(result.text)
            return result.out.strip()

        def entries(raw):
            rows = {}
            for module in json.loads(raw or b"{}").get("modules", []):
                mid = module["id"]
                rows["模块 " + mid] = {k: v for k, v in module.items() if k != "tasks"}
                for task in module.get("tasks", []):
                    rows[f"任务 {mid}/{task['id']}"] = task
            return rows

        def go():
            sha = checked("rev-parse", "--verify", "HEAD")
            changes = self.plan_changes(sha)
            if not changes:
                return False, "计划没有改动", ""
            old, new = map(entries, changes.get("roadmap.json", (None, None)))
            lines = []
            for label, keys in (("新增", new.keys() - old), ("移除", old.keys() - new),
                                ("修改", {k for k in old.keys() & new if old[k] != new[k]})):
                if keys:
                    items = sorted(keys)
                    lines.append(label + "：" + "、".join(items[:8]) + (f" 等 {len(items)} 项" if len(items) > 8 else ""))
            if ".devconsole.json" in changes:
                lines.append("更新 .devconsole.json")
            summary = "\n".join(lines) or "、".join(changes)
            title = "计划修改：" + (message.strip() or summary.splitlines()[0])
            actor = self.token_info["login"] or self.api.get("/user")["login"]
            branch = f"{actor}/plan/{time.strftime('%Y%m%d-%H%M')}"
            tracking = f"refs/remotes/{self.remote}/{self.default_branch}"
            checked("fetch", self.remote, f"+refs/heads/{self.default_branch}:{tracking}")
            with tempfile.TemporaryDirectory() as directory:
                tmp = str(Path(directory) / "work")
                patch = str(Path(directory) / "plan.patch")
                checked("worktree", "add", "--detach", tmp, tracking)
                try:
                    conflicts = []
                    for name, (old, _) in changes.items():
                        args = ["diff", "--binary", "--full-index", "--no-ext-diff", "--no-textconv",
                                "--src-prefix=a/", "--dst-prefix=b/", f"--output={patch}"]
                        if old is None:
                            result = self.git.run([*args, "--no-index", "--", "/dev/null", name])
                            if result.code != 1:
                                raise ValueError(result.err or f"无法生成 {name} 补丁")
                        else:
                            checked(*args, sha, "--", name)
                        if not self.git.run(["-C", tmp, "apply", "--3way", patch]).ok:
                            conflicts.append(name)
                    if conflicts:
                        extra["conflicts"] = conflicts
                        return False, "计划修改与 GitHub 上的最新版本冲突，请先拉取（同步）后再提交", "、".join(conflicts)
                    checked("-C", tmp, "switch", "-c", branch)
                    checked("-C", tmp, "commit", "-m", title, "--trailer", "Plan-Change: true")
                    checked("push", "--no-verify", self.remote, branch)
                    pr = self.api.create_pr(title, branch, self.default_branch, summary)
                    extra.update(pr=dict(number=pr["number"], url=pr["html_url"]), autoMerge=True)
                    try:
                        self.api.graphql("""mutation($id: ID!) { enablePullRequestAutoMerge(input: {
                            pullRequestId: $id, mergeMethod: SQUASH }) { clientMutationId } }""", {"id": pr["node_id"]})
                    except APIError:
                        extra["autoMerge"] = False
                    return True, "已启用自动合并" if extra["autoMerge"] else "请仓库管理员开启 Allow auto-merge", ""
                finally:
                    self.api_wake.set()
                    checked("worktree", "remove", "--force", tmp)
                    checked("worktree", "prune")
        return self.run_op("plan", "提交计划", go) | extra

    def run_op(self, kind: str, title: str, fn) -> dict:
        op_id = uuid.uuid4().hex[:8]
        self.broadcast("op", json.dumps({"id": op_id, "kind": kind, "status": "running", "title": title,
                                         "output": ""}, ensure_ascii=False))
        try:
            ok, message, output = fn()
        except Exception as e:
            ok, message, output = False, f"内部错误：{e}", traceback.format_exc()
        self.broadcast("op", json.dumps({"id": op_id, "kind": kind, "status": "ok" if ok else "error",
                                         "title": title, "output": output}, ensure_ascii=False))
        self.log("info" if ok else "error", "op", f"{title}：{message}")
        try:
            self.refresh_local()
            self.compose(force=True)
        except Exception as e:
            self.log("error", "server", f"刷新失败：{e}")
        return {"ok": ok, "opId": op_id, "message": message, "output": output}

    def refresh_accounts(self, force=False) -> None:
        with self.state_lock:
            started = time.monotonic()
            if not force and started - self._accounts_at < 30:
                return
            self._accounts_at = started
        result = self.git.run(["credential-manager", "github", "list"])
        if result.ok:
            names = (line.strip() for line in result.out.splitlines())
            with self.state_lock:
                if self._accounts_at == started:
                    self.accounts = list(dict.fromkeys(n for n in names if re.fullmatch(r"[\w-]+", n, re.ASCII)))

    def _configure_hooks(self, login=None, startup=False):
        config = ["config", "--local"]
        owner = self.git.run([*config, "devconsole.owner"])
        present = (self.repo / ".githooks/prepare-commit-msg").is_file()
        if login and present and (not startup or owner.code == 1):
            if (self.git.run([*config, "core.hooksPath", ".githooks"]).ok
                    and self.git.run([*config, "devconsole.owner", login]).ok):
                self.log("info", "git", f"已启用 agent 归属钩子（Owner: {login}）")
                owner = self.git.run([*config, "devconsole.owner"])
        self.hooks = {"installed": present and self.git.run(["config", "core.hooksPath"]).out.rstrip("\r\n") == ".githooks",
                      "owner": owner.out.strip() or None}

    def auth(self) -> dict:
        with self.state_lock:
            user, token = self.git.credentials
            return {"method": "token" if token else "gcm" if user else "none", "account": user,
                    "accounts": self.accounts, "token": self.token_info, "hooks": self.hooks, **self.access,
                    "identity": self._identity[0], "needsSetup": not token and user not in self.accounts}

    def check_access(self):
        result = self.git.run(["ls-remote", self.remote])
        if result.ok:
            source = (self.git.run(["rev-parse", "--verify", "-q", "HEAD"]).out.strip()
                      or self.git.run(["rev-list", "-1", "--all"]).out.strip() or "HEAD")
            # A pre-push hook (e.g. Git LFS) can upload even on a dry run.
            result = self.git.run(["push", "--dry-run", "--no-verify", "--recurse-submodules=no",
                                   self.remote, f"{source}:refs/heads/devconsole-access-check"])
        can_push, error = push_access(result)
        self.access = {"canPush": can_push, "checkedAt": now_iso(), "checkError": error}
        return can_push is True, error or ("可以推送" if can_push else "没有推送权限"), ""

    def select_account(self, account):
        self.refresh_accounts()
        if account is not None and account not in self.accounts:
            return False, "请选择列表中的 GitHub 账号", ""
        if account != self.git.credentials[0] and local_settings(self.base).get("useLoginToken"):
            self.set_token(None)
        self._save_settings(gitCredentialUser=account)
        with self.state_lock:
            self.git.credentials = (account, self.git.credentials[1])
            self._configure_hooks(self.token_info["login"] if self.git.credentials[1] else account)
            self.access = dict.fromkeys(self.access)
        self.remote_wake.set()
        if not self.auth()["needsSetup"]:
            self.check_access()
        return True, "已更新 GitHub 账号", ""

    def login(self):
        before = set(self.accounts)
        login = self.git.run(["credential-manager", "github", "login"], interactive=True, timeout=300)
        if not login.ok:
            return False, "GitHub 登录超时" if login.code == 124 else "无法完成 GitHub 登录", ""
        self.refresh_accounts(force=True)
        added = set(self.accounts) - before
        if len(added) != 1:
            # NOTE: A repeat login or multiple additions give no unambiguous new account.
            return False, "请从列表中选择刚登录的账号", ""
        return self.select_account(added.pop())

    def _token_failure(self, hint):
        with self.state_lock:
            self.token_info = dict(self.token_info, hint=hint)
        return False, hint, ""

    @staticmethod
    def _validate_token(api):
        login = None
        try:
            user, headers = api.get_with_headers("/user")
            login = user["login"]
            scopes = headers.get("X-OAuth-Scopes")
            if scopes is not None and "repo" not in {s.strip() for s in scopes.split(",")}:
                raise APIError("", 403)
            api.get(api.repo)
            return login
        except Exception as exc:
            hints = {401: "令牌无效或已过期", 403: "缺少 repo 权限（请用经典令牌并勾选 repo）",
                     404: "该账号无权访问这个仓库（请确认是协作者）"}
            if login and api._token.startswith("github_pat_"):
                hints[404] = "个人仓库请使用经典令牌（ghp_）"
            raise APIError(hints.get(getattr(exc, "status", None), "令牌验证失败，请检查网络和仓库访问权限")) from None

    def use_login(self, startup=False):
        account = self.git.credentials[0]
        if not account or not re.fullmatch(r"[\w-]+", account, re.ASCII):
            return self._token_failure("请先选择 GitHub 账号")
        try:
            result = Git(self.repo, cred_user=account).run(["credential", "fill"], timeout=20,
                        input_text=f"protocol=https\nhost=github.com\nusername={account}\n\n")
            password = re.search(r"^password=([^\r\n]+)", result.out, re.M) if result.ok else None
        except OSError:
            password = None
        if password:
            return self.set_token(password[1], source="login", startup=startup)
        return self._token_failure("无法读取该账号的 GitHub 登录凭据")

    def set_token(self, token, source="file", startup=False):
        path = self.base / ".secrets" / "github_token"
        api = login = None
        if token is None:
            self._save_settings(useEnvToken=False, useLoginToken=False)
            path.unlink(missing_ok=True)
        else:
            if not isinstance(token, str) or not re.fullmatch(r"[!-~]+", token):
                return self._token_failure("令牌格式无效")
            if not self.owner:
                return self._token_failure("令牌验证需要 GitHub 仓库")
            api = GitHubAPI(self.owner, self.name, token, self.cfg.get("apiBase", API))
            try:
                login = self._validate_token(api)
            except APIError as exc:
                return self._token_failure(str(exc))
            if source == "login" and login.casefold() != self.git.credentials[0].casefold():
                return self._token_failure("登录凭据与所选 GitHub 账号不符")
            if not startup:
                if source == "file":
                    atomic_write(path, token + "\n")
                else:
                    path.unlink(missing_ok=True)
                self._save_settings(useLoginToken=source == "login")
        with self.state_lock:
            self.comment_facts.clear()
            self.api = api
            self._api_version += 1
            self._ci_cache.clear()
            self.api_data = {"pulls": [], "issues": [], "ok": False, "error": None}
            self.token_info = {"present": bool(token), "source": source if token else None,
                               "login": login, "ok": True if token else None, "error": None, "hint": None}
            self.git.credentials = (self.git.credentials[0], token)
            self._configure_hooks(login)
            self.access = dict.fromkeys(self.access)
        self.api_wake.set()
        self.remote_wake.set()
        return True, "已更新 GitHub 令牌", ""

    def _save_settings(self, **updates):
        settings = local_settings(self.base) | updates
        atomic_write(self.base / "local.json", json.dumps(settings, ensure_ascii=False, indent=2) + "\n")

    def set_identity(self, name, email):
        if not all(isinstance(v, str) and v.strip() and not re.search(r"[\x00-\x1f]", v)
                   for v in (name, email)) or "@" not in email:
            return False, "请填写姓名及包含 @ 的邮箱", ""
        with self.state_lock:
            self._identity = (self._identity[0], 0.0)
            for key, value in (("user.name", name), ("user.email", email)):
                if not self.git.run(["config", "--local", key, value.strip()]).ok:
                    return False, f"无法写入 {key}", ""
        return True, "已更新此仓库的提交署名", ""

    def op_fetch(self) -> dict:
        def go():
            if self.check_remote():
                return True, "已与 GitHub 同步", ""
            return False, SYNC_TEXT[self.sync["status"]], self.sync["lastError"] or ""
        return self.run_op("fetch", "获取", go)

    def op_pull(self) -> dict:
        def go():
            if not self.check_remote():
                return False, SYNC_TEXT[self.sync["status"]], self.sync["lastError"] or ""
            with self.op_lock:
                st = parse_status(self.git.run(["status", "--porcelain=v2", "--branch", "-z"]).out)
                if not st["upstream"]:
                    return False, "当前分支没有上游分支，无法拉取", ""
                if st["behind"] == 0:
                    return True, "已是最新", ""
                r = self.git.run(["merge", "--ff-only", "@{u}"], timeout=120)
                if r.ok:
                    return True, f"已快进 {st['behind']} 个提交", r.text
                if "not possible to fast-forward" in r.text.lower() or "diverg" in r.text.lower():
                    return False, "本地与远端已分叉，需要手动合并或变基后再推送", r.text
                if "would be overwritten" in r.text:
                    return False, "本地未提交的修改会被覆盖，请先提交或暂存", r.text
                return False, first_line(r.err or r.out), r.text
        return self.run_op("pull", "拉取", go)

    def _paths(self, paths) -> list[str]:
        if not isinstance(paths, list) or not paths:
            raise ValueError("paths 不能为空")
        out = []
        for p in paths:
            sp = safe_repo_path(self.repo, str(p))
            if sp is None:
                raise ValueError(f"非法路径：{p}")
            out.append(sp)
        return out

    def op_stage(self, paths, stage: bool) -> dict:
        def go():
            ps = self._paths(paths)
            with self.op_lock:
                if stage:
                    r = self.git.run(["--literal-pathspecs", "add", "-A", "--", *ps])
                else:
                    has_head = self.git.run(["rev-parse", "-q", "--verify", "HEAD"]).ok
                    args = ["restore", "--staged", "--", *ps] if has_head else ["rm", "--cached", "-r", "-q", "--", *ps]
                    r = self.git.run(["--literal-pathspecs", *args])
            return r.ok, (f"已{'暂存' if stage else '取消暂存'} {len(ps)} 个文件" if r.ok else first_line(r.err)), r.text
        return self.run_op("stage" if stage else "unstage", "暂存" if stage else "取消暂存", go)

    def op_commit(self, message: str, agent: str | None) -> dict:
        def go():
            msg = (message or "").strip()
            if not msg:
                return False, "提交信息不能为空", ""
            with self.op_lock:
                staged = self.git.run(["diff", "--cached", "--name-only"]).out.split("\n")
                if not any(s.strip() for s in staged):
                    return False, "没有暂存的更改", ""
                args = ["commit", "-F", "-"]
                if agent:
                    key = self.people.label(agent, "agent")
                    args += ["--trailer", f"Agent: {key}"]
                r = self.git.run(args, input_text=msg + "\n", timeout=120)
            if r.ok:
                return True, "已提交：" + msg.splitlines()[0], r.text
            return False, first_line(r.err or r.out), r.text
        return self.run_op("commit", "提交", go)

    def push_preview(self, refresh_remote: bool = True) -> dict:
        st = parse_status(self.git.run(["status", "--porcelain=v2", "--branch", "-z"]).out)
        res = {"branch": st["branch"], "upstream": st["upstream"], "head": st["head"],
               "ahead": st["ahead"], "behind": st["behind"], "commits": [], "canPush": False, "reason": None,
               "remote": self.remote, "target": f"{self.remote}/{st['branch']}" if st["branch"] else None}
        if not st["branch"]:
            res["reason"] = "当前处于分离 HEAD 状态，请先切换到分支"
            return res
        if st["conflicts"]:
            res["reason"] = "有未解决的冲突"
            return res
        base = st["upstream"] or f"{self.remote}/{self.default_branch}"
        if st["upstream"] and not self.git.run(["rev-parse", "--verify", "-q", "@{upstream}"]).ok:
            res["upstream"] = None
            base = f"{self.remote}/{self.default_branch}"
            res["note"] = f"上游分支 {st['upstream']} 已不存在，按无上游分支计算"
        head = st["head"]
        if not head:
            res["reason"] = "没有需要推送的提交"
            return res
        revision = f"{base}..{head}"
        if not res["upstream"] and not self.git.run(["rev-parse", "--verify", "-q", base]).ok:
            revision = head
        commits = self._log([revision, "-n", "200"])
        with self.state_lock:
            if self.remote_model is not None and self.state is not None:
                roadmap = self.load_roadmap()
                _, commit_mods = self._matchers(roadmap)
                res["commits"] = [self._pub_commit(c, commit_mods(c)) for c in commits]
            else:
                res["commits"] = [self._pub_commit(c, []) for c in commits]
        if not res["upstream"]:
            res["ahead"] = int(self.git.run(["rev-list", "--count", revision]).out.strip() or 0)
        if refresh_remote:
            r = self.git.run(["ls-remote", self.remote, f"refs/heads/{st['branch']}"], timeout=30)
            if not r.ok:
                kind = classify_remote_error(r.err)
                res["reason"] = SYNC_TEXT[kind] + f"（{first_line(r.err)}）"
                return res
            remote_sha = r.out.split("\t")[0].strip() or None
            tracking = self.git.run(["rev-parse", "-q", "--verify",
                                     f"refs/remotes/{self.remote}/{st['branch']}"]).out.strip() or None
            if remote_sha and remote_sha != tracking:
                res["reason"] = f"GitHub 上的 {st['branch']} 有新的提交，请先获取并拉取"
                return res
            if remote_sha and not self.git.run(["merge-base", "--is-ancestor", remote_sha, head]).ok:
                res["reason"] = "本地落后于 GitHub 或已分叉，请先拉取（控制台不会强制推送）"
                return res
        if st["behind"]:
            res["reason"] = f"落后远端 {st['behind']} 个提交，请先拉取"
            return res
        if res["ahead"] == 0:
            res["reason"] = "没有需要推送的提交"
            return res
        res["canPush"] = True
        return res

    def op_push(self, expect_head: str, expect_branch: str | None = None) -> dict:
        def go():
            with self.op_lock:
                if not isinstance(expect_head, str) or not re.fullmatch("[0-9a-f]{40}", expect_head):
                    return False, "无效的确认提交 SHA", ""
                pv = self.push_preview()
                branch = pv["branch"]
                if expect_branch is not None and expect_branch != branch:
                    return False, "本地分支已变化，请重新打开推送预览确认", ""
                if pv["head"] != expect_head:
                    return False, "本地 HEAD 已变化，请重新打开推送预览确认", ""
                if not pv["canPush"]:
                    return False, pv["reason"] or "无法推送", ""
                args = ["push", "--porcelain", self.remote, f"{expect_head}:refs/heads/{branch}"]
                r = self.git.run(args, timeout=300)
                count = pv["ahead"]
                if r.ok:
                    # Porcelain gives the actual old tip, even if the remote moved after preview.
                    for line in r.out.splitlines():
                        if line.startswith("=\t"):
                            count = 0
                        elif line.startswith(" \t"):
                            old = line.split("\t")[2].split("..")[0]
                            count = int(self.git.run(["rev-list", "--count", f"{old}..{expect_head}"]).out)
                    if not pv["upstream"]:
                        upstream = self.git.run(["branch", f"--set-upstream-to={self.remote}/{branch}", "--", branch])
                        if not upstream.ok:
                            self.log("warn", "git", f"已推送，但设置上游失败：{upstream.text}")
            if r.ok:
                self.remote_wake.set()
                return True, f"已推送 {count} 个提交到 {self.remote}/{pv['branch']}", r.text
            kind = classify_remote_error(r.text)
            msg = SYNC_TEXT[kind] if kind != "error" else first_line(r.err or r.out)
            if "rejected" in r.text:
                msg = "GitHub 拒绝了推送（远端有新提交或分支受保护），请先拉取"
            return False, msg, r.text
        return self.run_op("push", "推送", go)

    def task_context(self, body):
        mid, tid = body.get("moduleId"), body.get("taskId")
        module = next((m for m in self.state["modules"] if m["id"] == mid), None)
        if not module:
            raise ValueError("找不到模块")
        task = next((t for t in module["tasks"] if t["id"] == tid), None)
        if not task:
            raise ValueError("找不到任务")
        return module, task

    def task_comments(self, body):
        _, task = self.task_context(body)
        number = task["number"]
        if not number:
            issue = self.api.find_issue(body["moduleId"], task["id"])
            if not issue:
                return []
            number = issue["number"]
        rows, facts = [], {}
        for c in self.api.comments(number):
            raw = c.get("body") or ""
            mark = KIND.search(raw)
            kind = mark[1] if mark else "comment"
            approved = APPROVAL.search(raw)
            if approved and (not mark or kind == "approve"):
                facts["approval"] = approved
                kind = "approve"
            link = re.search(rf"https://github\.com/{re.escape(self.owner)}/{re.escape(self.name)}/pull/(\d+)\b", raw, re.I)
            if link:
                facts["pr"] = int(link[1])
            with self.state_lock:
                author = self.people.by_login(c["user"]["login"])
            rows.append(dict(id=c["id"], author=author, body=APPROVAL.sub("", KIND.sub("", raw)).strip(),
                             createdAt=c["created_at"], kind=kind))
        with self.state_lock:
            facts["comments"] = len(rows)
            if self.comment_facts.get(number) != facts:
                self.comment_facts[number] = facts
                self._api_version += 1
        self.compose()
        return rows

    def task_actor(self):
        return self.git.credentials[0] or self.token_info["login"] or self.api.get("/user")["login"]

    def task_brief(self, body):
        module, task = self.task_context(body)
        login = self.task_actor() if self.api else self.git.credentials[0]
        if not login:
            me = self.state["local"]["identity"]["person"]
            login = self.state["people"].get(me, {}).get("github") or "<你的登录名>"
        issue = task["issue"] if self.api else None
        comments = []
        if issue:
            for row in self.api.comments(issue["number"]):
                raw = (row.get("body") or "").strip()
                mark = KIND.search(raw)
                if raw and (not mark or mark[1] == "comment") and not APPROVAL.search(raw):
                    message = KIND.sub("", raw).strip()
                    comments.append(f"{row['user']['login']}：{message[:300]}" + ("…" if len(message) > 300 else ""))
        return build_brief(module, task, login, issue, comments, (self.repo / "AGENTS.md").is_file())

    def workflow(self, action, body):
        api = self.api
        mid = body.get("moduleId")
        meta = {k: body[k] for k in TASK_META if k in body}
        for key, value in meta.items():
            if value is not None and value not in TASK_META[key]:
                raise ValueError(f"无效的 {key}")
        def text_field(key, required=False):
            value = body.get(key, "")
            if not isinstance(value, str) or (required and not value.strip()) or "<!-- devconsole:" in value:
                raise ValueError(f"无效的 {key}")
            return value.strip()
        if action == "new":
            if not any(m["id"] == mid for m in self.state["modules"]):
                raise ValueError("找不到模块")
            api.create_issue(text_field("title", True), text_field("description"),
                             [f"module:{mid}"] + [f"{k}:{v}" for k, v in meta.items() if v])
            return
        _, task = self.task_context(body)
        tid = task["id"]
        issue = None
        if api:
            issue = (api.get(f"{api.repo}/issues/{task['number']}") if task["number"]
                     else api.find_issue(mid, tid))
        labels = [l["name"] for l in issue["labels"]] if issue else []
        status = task["status"]
        if issue:
            if "devconsole:deleted" in labels:
                raise ValueError("需求已删除")
            approved = issue_approval(issue, self.comment_facts.get(issue["number"], {}))
            status = issue_status(issue, labels, approved)
        allowed = {"claim": ("todo", "doing"), "unclaim": ("doing",), "submit": ("doing",),
                   "reject": ("review",), "approve": ("review",), "decline": ("todo", "doing"),
                   "restore": ("rejected",), "delete": tuple(s for s in TASK_STATUSES if s != "review")}
        if action in allowed and status not in allowed[action]:
            raise ValueError("当前状态不允许此操作")
        if action in REQUIREMENT_ACTIONS:
            updates = dict(meta)
            if action == "edit":
                for key in ("title", "description"):
                    if key in body:
                        updates[key] = text_field(key, key == "title")
            elif action == "decline":
                updates = dict(status="rejected", declineReason=text_field("reason", True))
            elif action == "restore":
                updates = dict(status="todo", declineReason=None)
            plan = (self.roadmap_task_edit(mid, tid, None if action == "delete" else updates)
                    if task["source"] == "roadmap" else nullcontext())
            with plan:
                if issue:
                    with self.api_poll_lock:
                        updated = self.update_requirement_issue(action, issue, updates, labels)
                        with self.state_lock:
                            issues = self.api_data["issues"]
                            self.api_data["issues"] = [updated] + [i for i in issues if i["number"] != updated["number"]]
                            self._api_version += 1
            return
        actor = self.task_actor()
        assignees = [a["login"] for a in (issue or {}).get("assignees", [])]
        assigned = actor.lower() in (login.lower() for login in assignees)
        if action == "claim" and assignees and not assigned:
            raise ValueError(f"任务已被 {assignees[0]} 认领")
        if action == "claim" and assigned and issue and issue["state"] != "closed" and status == "doing":
            if "status:doing" in labels:
                return "你已认领该任务"
            api.ensure_labels(["status:doing"])
            api.patch(f"{api.repo}/issues/{issue['number']}",
                      {"labels": [l for l in labels if not l.startswith("status:")] + ["status:doing"]})
            return "你已认领该任务"
        if action == "submit" and not assigned:
            raise ValueError("只有认领人可以提交任务")
        if action == "unclaim" and not assigned:
            raise ValueError("只有认领人可以放弃任务")
        message = {"approve": "确认完成", "claim": "认领", "submit": "提交"}.get(action, "")
        if action == "comment":
            message = text_field("body", True)
        elif action == "reject":
            message = "驳回：" + text_field("reason", True)
        elif action == "submit":
            pr = body.get("pr")
            if pr is not None:
                if type(pr) is not int or pr < 1:
                    raise ValueError("无效的 PR 编号")
                message += f" https://github.com/{self.owner}/{self.name}/pull/{pr}"
            message += "\n" + text_field("note")
        if not issue:
            if action == "meta":
                with self.roadmap_task_edit(mid, tid, meta):
                    pass
            plan = task | (meta if action == "meta" else {})
            labels = [f"module:{mid}", f"task:{mid}/{tid}"]
            labels.extend(f"{k}:{plan[k]}" for k in TASK_META if plan.get(k))
            issue = api.create_issue(task["title"], task["description"], labels)
            if action == "meta":
                return
        number = issue["number"]
        updates = {}
        if action == "meta":
            updates = meta
        elif action in ("claim", "unclaim", "reject", "submit"):
            updates["status"] = {"claim": "doing", "unclaim": None, "reject": "doing", "submit": "review"}[action]
        # Change assignees, status and labels together, so a rejected PATCH cannot half-transition a task.
        changes = {}
        if updates:
            names = [f"{k}:{v}" for k, v in updates.items() if v]
            api.ensure_labels(names)
            changes["labels"] = [l for l in labels if l.partition(":")[0] not in updates] + names
        if action == "unclaim" or (action == "claim" and not assignees):
            changes["assignees"] = [actor] if action == "claim" else []
        if action == "claim" and issue["state"] == "closed":
            changes["state"] = "open"
        if action == "submit" and body.get("pr"):
            changes["body"] = (PR_MARK.sub("", issue.get("body") or "").rstrip()
                               + f"\n\n<!-- devconsole:pr={body['pr']} -->").strip()
        if action == "approve":
            marker = f"<!-- devconsole:approved by={actor} at={now_iso()} -->"
            message += "\n" + marker
            changes.update(state="closed", body=(APPROVAL.sub("", issue.get("body") or "").rstrip() + "\n\n" + marker).strip())
        if message:
            api.comment(number, message.strip() + f"\n\n<!-- devconsole:{action} -->")
        if changes:
            api.patch(f"{api.repo}/issues/{number}", changes)
        if action in ("submit", "approve"):
            with self.state_lock:
                self.comment_facts.pop(number, None)

    def update_requirement_issue(self, action, issue, updates, labels):
        api, number = self.api, issue["number"]
        changes, new_labels = {}, []
        if action == "edit":
            if "title" in updates:
                changes["title"] = updates["title"]
            if "description" in updates:
                markers = [m[0] for pattern in (PR_MARK, APPROVAL) for m in pattern.finditer(issue.get("body") or "")]
                changes["body"] = "\n\n".join(filter(None, [updates["description"], *markers]))
            new_labels = [f"{k}:{updates[k]}" for k in TASK_META if updates.get(k)]
            changed_keys = TASK_META.keys() & updates.keys()
            retained = [l for l in labels if l.partition(":")[0] not in changed_keys]
        else:
            retained = [l for l in labels if not l.startswith("status:")]
            if action == "restore":
                changes.update(state="open", state_reason="reopened", assignees=[])
            else:
                changes.update(state="closed", state_reason="not_planned")
                new_labels = ["status:rejected" if action == "decline" else "devconsole:deleted"]
        if new_labels or retained != labels:
            api.ensure_labels(new_labels)
            changes["labels"] = retained + new_labels
        if action == "decline":
            message = "驳回需求：" + updates["declineReason"]
            history = api.comments(number) if issue.get("comments") else []
            if not history or history[-1]["body"] != message:
                api.comment(number, message)
        if changes:
            return api.patch(f"{api.repo}/issues/{number}", changes)
        return issue

    def workflow_op(self, action, body):
        def go():
            try:
                note = self.workflow(action, body)
                return True, note or "任务已更新", ""
            except (APIError, ValueError) as exc:
                return False, str(exc), ""
            finally:
                self.api_wake.set()
        return self.run_op("task", "更新任务", go)

    @contextmanager
    def roadmap_task_edit(self, mid, tid, updates):
        with self.state_lock:
            roadmap = self.load_roadmap()
            path = self.repo / roadmap["path"]
            data = json.loads(path.read_text("utf-8")) if path.exists() else json.loads(json.dumps(roadmap["data"]))
            mod = next((m for m in data["modules"] if m["id"] == mid), None)
            if not mod:
                raise ValueError(f"找不到模块 {mid}")
            task = next((t for t in mod.get("tasks", []) if str(t.get("id")) == str(tid)), None)
            if not task:
                raise ValueError(f"找不到任务 {mid}/{tid}（Issue 任务请在 GitHub 上修改）")
            if updates is None:
                mod["tasks"].remove(task)
            else:
                for field, value in updates.items():
                    if value:
                        task[field] = value
                    else:
                        task.pop(field, None)
            text = dump_roadmap(data)
        with staged_write(path, text):
            yield f"{mod.get('name', mid)} / {task.get('title', tid)}"

    def op_task(self, body: dict) -> dict:
        def go():
            if "status" in body and body["status"] not in TASK_STATUSES:
                return False, f"未知状态 {body['status']}", ""
            with self.op_lock:
                updates = {k: body[k] for k in ("status", "owner", "agent") if k in body}
                try:
                    with self.roadmap_task_edit(body.get("moduleId"), body.get("taskId"), updates) as title:
                        pass
                except ValueError as exc:
                    return False, str(exc), ""
            return True, f"已更新 {title}（提交并推送 roadmap.json 后队友可见）", ""
        return self.run_op("task", "更新任务", go)

    # ------------------------------------------------------------------ read-only views
    def project_graph(self, limit):
        import graph
        with self.state_lock:
            key = self._graph_version
            version, cached = self._graph_cache
            if key != version:
                cached = {}
                self._graph_cache = key, cached
            if limit not in cached:
                state = self.state
                mods_for, _ = self._matchers(self._graph_roadmap)
                modules = state["modules"]
                result = graph.build_graph(
                    git=self.git, remote=self.remote, default_branch=self.default_branch, limit=limit,
                    attribute=self.people.attribute, mods_for=mods_for, is_agent=self.people.is_agent,
                    module_group={m["id"]: m["group"] for m in modules}, groups=state["groups"],
                    branches=state["branches"], pulls=state["pulls"], runs=[],
                    tasks={f"{m['id']}/{t['id']}": t["status"] for m in modules for t in m["tasks"]})
                if len(cached) >= 4:
                    del cached[next(iter(cached))]
                cached[limit] = result
            return cached[limit]

    def diff(self, path: str, staged: bool) -> dict:
        sp = safe_repo_path(self.repo, path)
        if sp is None:
            raise ValueError("非法路径")
        limit = 400_000
        if not staged:
            tracked = self.git.run(["--literal-pathspecs", "ls-files", "--error-unmatch", "--", sp]).ok
            if not tracked:
                full = self.repo / sp
                raw = full.read_bytes() if full.is_file() else b""
                if b"\0" in raw[:8000]:
                    return {"path": sp, "staged": False, "diff": "", "binary": True, "truncated": False}
                text = raw[:limit].decode("utf-8", "replace")
                lines = text.splitlines()
                body = "\n".join("+" + ln for ln in lines)
                diff = f"--- /dev/null\n+++ b/{sp}\n@@ -0,0 +1,{len(lines)} @@\n{body}\n"
                return {"path": sp, "staged": False, "diff": diff, "binary": False, "truncated": len(raw) > limit}
        args = ["--literal-pathspecs", "diff", "--no-ext-diff", "-M"] + (["--cached"] if staged else []) + ["--", sp]
        r = self.git.run(args)
        binary = "Binary files" in r.out[:2000] and "@@" not in r.out[:2000]
        return {"path": sp, "staged": staged, "diff": r.out[:limit], "binary": binary, "truncated": len(r.out) > limit}

    def commit_detail(self, sha: str) -> dict:
        if not re.fullmatch(r"[0-9a-fA-F]{4,40}", sha or ""):
            raise ValueError("非法 sha")
        meta = self._log(["-1", sha])
        if not meta:
            raise LookupError("找不到提交")
        c = meta[0]
        body = self.git.run(["log", "-1", "--format=%b", sha]).out.strip()
        numstat = {}
        for line in self.git.run(["show", "--format=", "--numstat", "-M", sha]).out.splitlines():
            parts = line.split("\t")
            if len(parts) >= 3:
                numstat[parts[-1]] = (parts[0], parts[1])
        files = []
        for line in self.git.run(["show", "--format=", "--name-status", "-M", sha]).out.splitlines():
            parts = line.split("\t")
            if len(parts) >= 2:
                p = parts[-1]
                a, d = numstat.get(p, ("0", "0"))
                files.append({"path": p, "status": parts[0][:1], "additions": int(a) if a.isdigit() else 0,
                              "deletions": int(d) if d.isdigit() else 0, "binary": a == "-"})
        diff = self.git.run(["show", "--format=", "--patch", "-M", "--no-ext-diff", sha]).out
        with self.state_lock:
            _, commit_mods = self._matchers(self.load_roadmap())
            pub = self._pub_commit(c, commit_mods(c))
        return {**pub, "body": body, "parents": c["parents"], "files": files,
                "diff": diff[:400_000], "truncated": len(diff) > 400_000}


def iso_ts(ts: float) -> str:
    import datetime as dt
    return dt.datetime.fromtimestamp(ts, dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")

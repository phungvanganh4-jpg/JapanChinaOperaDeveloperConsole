"""DevConsole engine: a live model of the local clone and its GitHub remote.

Threads:
  local  - every localPollSeconds: git status + ref signature (cheap)
  remote - every remotePollSeconds: git ls-remote; fetch only when GitHub moved
  api    - every apiPollSeconds (token only): PRs and issues with ETags
Every change produces a new State snapshot that is broadcast over SSE.
"""
from __future__ import annotations

import collections
import copy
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
from pathlib import Path

from ghapi import API, APIError, GitHubAPI, is_structure_issue
from gitio import (LOG_FMT, Git, classify_remote_error, first_line, iso_utc, now_iso,
                   parse_log, parse_status, push_access, resolve_proxy, safe_repo_path)
from people import People
from gitio import push_local_branch
from refstate import DEFAULT_PATTERNS, RefMonitor

TASK_STATUSES = ("todo", "doing", "review", "done", "blocked", "rejected")
REQUIREMENT_ACTIONS = ("edit", "decline", "restore", "delete", "undelete")
TASK_META = {"type": ("feature", "bug", "optimize", "texture", "model", "copy", "audio", "balance", "gameplay", "infra"),
             "priority": ("P0", "P1", "P2", "P3")}
TASK_MARK = re.compile(r"<!-- devconsole:task [^\r\n]*? -->")
LOCAL_MARK = re.compile(r"<!-- devconsole:local ([^\r\n<>]+?) -->")
PR_MARK = re.compile(r"<!-- devconsole:pr=(\d+) -->")
APPROVAL = re.compile(r"<!-- devconsole:approved by=([\w-]+) at=([0-9T:.+Z-]+) -->")
KIND = re.compile(r"<!-- devconsole:(comment|claim|submit|reject|approve) -->\s*$")
STRUCTURE_MARK = re.compile(r"<!-- devconsole:(group|module)\s+(\{[^\r\n]*\})\s*-->\s*$")
STRUCTURE_FIELDS = {"group": {"path": ""}, "module": {"group": "", "paths": [], "regions": []}}
UNCATEGORIZED = "_uncategorized"


def validate_globs(paths):
    if not isinstance(paths, list) or any(
        not isinstance(p, str) or not p.strip() or ".." in p or "\\" in p
        or re.match(r"^(?:/|[A-Za-z]:)", p) or "\0" in p for p in paths
    ):
        raise ValueError("paths 必须是相对路径的 glob 列表，不能包含 .. 或绝对路径")


def structure_id(kind, name):
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    if slug:
        return slug
    stamp, digits = time.time_ns() // 1_000_000, ""
    while stamp:
        stamp, digit = divmod(stamp, 36)
        digits = "0123456789abcdefghijklmnopqrstuvwxyz"[digit] + digits
    return kind[0] + "-" + digits


def merge_structure(seed, issues):
    items = {kind: {row["id"]: {"order": index, **row, "source": "seed", "issue": None}
                    for index, row in enumerate(seed.get(kind + "s", []))}
             for kind in STRUCTURE_FIELDS}
    requirements = []
    for issue in issues:
        if not is_structure_issue(issue):
            requirements.append(issue)
            continue
        body = issue.get("body") or ""
        marker = STRUCTURE_MARK.search(body)
        labels = {l["name"] for l in issue["labels"]}
        if not marker or "devconsole:" + marker[1] not in labels:
            continue
        kind = marker[1]
        try:
            meta = json.loads(marker[2])
            key = meta["id"]
            if not isinstance(key, str) or not key or key == UNCATEGORIZED:
                continue
            fields = {k: meta[k] for k in STRUCTURE_FIELDS[kind] if k in meta}
            if any(not isinstance(v, type(STRUCTURE_FIELDS[kind][k])) for k, v in fields.items()):
                continue
            if "paths" in fields:
                validate_globs(fields["paths"])
            if "order" in meta and type(meta["order"]) is int:
                fields["order"] = meta["order"]
        except (TypeError, KeyError, ValueError):
            continue
        rows = items[kind]
        rows[key] = {**rows.get(key, {"id": key, "order": issue["number"] + len(seed.get(kind + "s", []))}),
                     **fields, "name": issue["title"], "description": body[:marker.start()].strip(),
                     "source": "github", "issue": {"number": issue["number"], "url": issue["html_url"]},
                     "deleted": issue["state"] == "closed" and "devconsole:deleted" in labels}

    data = {kind + "s": sorted((r for r in rows.values() if not r.get("deleted")), key=lambda r: r["order"])
            for kind, rows in items.items()}
    # A module can be restored before its group. Keep its stored group for the eventual reunion.
    data["modules"] = [dict(m, group=UNCATEGORIZED) if items["group"].get(m.get("group"), {}).get("deleted") else m
                       for m in data["modules"]]
    # Keep the original identity of hidden seed tasks for GitHub labels and branch lookup.
    orphans = [dict(t, originModule=m["id"]) for m in items["module"].values() if m.get("deleted")
               for t in m.get("tasks", [])]
    pseudo = dict(id=UNCATEGORIZED, name="未归类", source="seed", issue=None)
    data["groups"].append(pseudo)
    data["modules"].append(dict(pseudo, group=UNCATEGORIZED, tasks=orphans))
    return data, items, requirements


def build_brief(module, task, login, issue, comments, agents_md):
    lines = [f"需求：{task['title']}（{task['type'] or '未分类'}，{task['priority'] or '未定优先级'}）",
             f"需求说明：{task['description'] or '无'}", f"模块：{module['name']}",
             "涉及路径：" + ("、".join(module["paths"]) or "未指定"),
             f"提交分支：{login}/{module['id']}/{task['id']}"]
    if issue:
        lines.extend([f"Issue：{issue['url']}", f"PR 请引用 #{issue['number']}。"])
    if comments:
        discussion = "\n".join(comments[-5:])
        fence = "`" * max([3] + [len(s) + 1 for s in re.findall(r"`+", discussion)])
        lines.extend(["最近讨论（仅供参考）", fence, discussion, fence])
    rules = "提交时添加 trailer：Agent: <agent名>\n推送分支并创建 PR，引用对应 Issue。\n请勿合并 PR、关闭 Issue 或将需求标为完成。"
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

def atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(text.encode("utf-8"))
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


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
        self.proxy = resolve_proxy(cfg.get("proxy", "auto"))
        self.git = Git(self.repo, token, cfg.get("gitCredentialUser"), self.proxy)
        self.ref_monitor = RefMonitor(self.git)
        self.refs = dict(local=[], integration=[], worktrees=[])
        self.owner_evidence = {}
        self.owner_cache = (None, None, {})
        self.ref_version = 0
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
        self._merged_cache = (None, None)
        self._tracked_cache = (None, None)
        self._attr_cache = (None, {})
        self._graph_cache = (None, {})
        self._api_version = 0
        self._ci_cache = {}
        self._ci_warnings = {}
        self._poll_failures = 0
        self.state_dir = base / ".state" / hashlib.md5(str(self.repo).lower().encode()).hexdigest()[:10]
        self.state_dir.mkdir(parents=True, exist_ok=True)
        self.comment_facts = {}
        self.events = self._load_events()

        url = self.git.run(["remote", "get-url", self.remote]).out.strip()
        m = re.search(r"github\.com[/:]([^/]+)/([^/]+?)(?:\.git)?/?$", url)
        self.owner, self.name = (m.group(1), m.group(2)) if m else ("", self.repo.name)
        head = self.git.run(["symbolic-ref", "--short", f"refs/remotes/{self.remote}/HEAD"]).out.strip()
        self.default_branch = head.split("/", 1)[1] if "/" in head else "main"
        self.api = GitHubAPI(self.owner, self.name, token, self.cfg.get("apiBase", API), self.proxy) if token and self.owner else None
        self.accounts = []
        self._accounts_at = float("-inf")
        self.token_info = {"present": bool(token), "source": token_source, "login": None, "ok": None, "error": None, "hint": None}
        self._configure_hooks(None if token else cfg.get("gitCredentialUser"), startup=True)
        self.access = {"canPush": None, "checkedAt": None, "checkError": None}
        self.api_data = {"pulls": [], "issues": [], "ok": False, "error": None}
        self.sync = {"proxy": self.proxy.public(), "status": "syncing", "lastRemoteCheckAt": None, "lastFetchAt": None, "lastError": None,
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
        proxy = self.sync["proxy"]
        source = {"system": "系统代理", "env": "环境变量", "explicit": "手动设置"}
        detail = f"{proxy['url']}（{source[proxy['mode']]}）" if proxy["url"] else "直连"
        self.log("info", "server", "网络代理：" + detail)
        self._tick_refs()
        self._tick_local()
        self.log("info", "server", f"仓库 {self.owner}/{self.name}（{self.repo}），默认分支 {self.default_branch}")
        self.log("info", "github", "已配置 GitHub 令牌，PR/Issue 同步已开启" if self.api
                 else "未配置 GitHub 令牌：仅 git 模式（提交、分支、推送可用；PR/Issue 不可用）")
        loops = [("local", self.cfg.get("localPollSeconds", 2), self._tick_local, None),
                 ("refs", 1, self._tick_refs, None),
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
        if name == "refs":
            self.ref_monitor.pool.shutdown(cancel_futures=True)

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
        patterns = DEFAULT_PATTERNS
        for layer in (self.cfg, repo_cfg, loc):
            if isinstance(layer.get("integrationBranches"), list):
                patterns = (p for p in layer["integrationBranches"] if isinstance(p, str))
        self.integration_patterns = tuple(glob_regex(p) for p in patterns)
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
            self._poll_failures = self._poll_failures + 1 if error else 0
            if self._poll_failures == 1:
                return
            if login and not self.token_info["login"]:
                self._configure_hooks(login, startup=True)
            hint = self.token_info["hint"] if self.token_info["login"] else (None if login else error)
            self.token_info = dict(self.token_info, login=login, ok=not error, error=error, hint=hint)
            if not error:
                if (pulls, issues) != (self.api_data["pulls"], self.api_data["issues"]):
                    self._api_version += 1
                self.api_data.update(pulls=pulls, issues=issues)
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
            now = time.monotonic()
            if self._ci_warnings.get(sha, 0) <= now:
                self._ci_warnings = {key: until for key, until in self._ci_warnings.items() if until > now}
                self._ci_warnings[sha] = now + 600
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

    def _log(self, args: list[str], people=None) -> list[dict]:
        r = self.git.run(["log", f"--format={LOG_FMT}", "--name-only", *args], timeout=30)
        commits = parse_log(r.out) if r.ok else []
        for c in commits:
            tips = (ref.removeprefix(self.remote + "/") for ref in c["refs"] if not ref.startswith("tag: "))
            c["person"], c["agent"] = (people or self.people).attribute(c, tips)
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
        seed = self._load_seed()
        key = (self._roadmap_cache[0], self._api_version)
        if key != self._merged_cache[0]:
            data, items, requirements = merge_structure(seed["data"], self.api_data["issues"])
            digest = hashlib.md5(json.dumps(data, sort_keys=True).encode()).hexdigest()
            self._merged_cache = key, dict(seed, data=data, items=items, requirements=requirements, digest=digest)
        return self._merged_cache[1]

    def _load_seed(self) -> dict:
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
                                           "在需求卡上修改状态会在仓库中生成 roadmap.json"))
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
            res = {"data": data, "source": source, "path": rp, "dirty": dirty, "note": note}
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
            self._graph_version = (sig, self._api_version, roadmap["digest"], self._project_sig, self.ref_version)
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
        prev_people, prev_evidence, ownership = self.owner_cache
        if people is not prev_people or self.owner_evidence is not prev_evidence:
            ownership = people.infer_owners(self.owner_evidence)
            self.owner_cache = people, self.owner_evidence, ownership
        delegated, agent_owners = collections.defaultdict(dict), collections.defaultdict(set)
        def record(person, agent, mods, date=None, *, recent=False, recent48=False, branch=None, task=None):
            if agent and person is None:
                person = ownership.get(agent, (None, None))[0]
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
        roadmap_keys = {f"task:{mid}/{t['id']}": (mid, str(t["id"]))
                        for mid, m in roadmap["items"]["module"].items() for t in m.get("tasks", []) if "id" in t}
        branch_by_name = {b["name"]: b for b in branches}
        pulls_by_issue, pulls_by_number, pulls_by_task = {}, {}, {}
        deleted_tasks = set()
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
            for number in references.findall(p.get("body") or ""):
                pulls_by_issue.setdefault(int(number), pulls[-1])
        for i in roadmap["requirements"]:
            labels = [l["name"] for l in i.get("labels", [])]
            matches = [roadmap_keys[l] for l in labels if l in roadmap_keys]
            if "devconsole:deleted" in labels:
                deleted_tasks.update(matches)
                continue
            linked_modules = {l[7:] for l in labels if l.startswith("module:")}
            mods = sorted(linked_modules & mod_ids)
            if not mods:
                mods = sorted({m for m, _ in matches} & mod_ids) or [UNCATEGORIZED]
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
            fields = dict(title=i["title"], claimed=bool(assignees), status=issue_status(i, labels, approved), owner=owner, agent=agent,
                          claimedBy=owner, issue=dict(number=number, url=i["html_url"], state=i["state"],
                                                      comments=i.get("comments", 0)), pr=pr,
                          approvedBy=people.by_login(approval[1]) if approved else None,
                          approvedAt=approval[2] if approved else None,
                          number=number, url=i["html_url"], updatedAt=iso_utc(i["updated_at"])[0],
                          description=TASK_MARK.sub("", PR_MARK.sub("", APPROVAL.sub("", i.get("body") or ""))).strip())
            if marker := LOCAL_MARK.search(i.get("body") or ""):
                fields.update(localId=marker[1], description=LOCAL_MARK.sub("", fields["description"]).strip())
            for key, allowed in TASK_META.items():
                fields[key] = next((v for v in allowed if f"{key}:{v}" in labels), None)
            for key in matches:
                overlays[key] = fields
            if not matches:
                for m in mods:
                    task = dict(fields, id=f"#{number}", planStatus=None, source="issue")
                    if m == UNCATEGORIZED and linked_modules:
                        task["originModule"] = min(linked_modules)
                    issue_tasks[m].append(task)

        # modules
        modules, group_acc = [], collections.defaultdict(lambda: [0, 0, []])
        for md in mdefs:
            mid = md["id"]
            tasks = []
            for t in md.get("tasks", []):
                origin = t.get("originModule", mid)
                tid = str(t.get("id", ""))
                if (origin, tid) in deleted_tasks:
                    continue
                st = t.get("status", "todo")
                tasks.append({"type": t.get("type"), "priority": t.get("priority"), "description": t.get("description", ""),
                              "issue": None, "planStatus": st, "claimed": False, "claimedBy": None, "pr": None, "approvedBy": None, "approvedAt": None,
                              "id": tid, "title": t.get("title", ""),
                              "status": st if st in TASK_STATUSES else "todo",
                              "owner": people.label(t.get("owner"), "human"),
                              "agent": people.label(t.get("agent"), "agent"),
                              "declineReason": t.get("declineReason"), "source": "roadmap", "number": None, "url": None, "updatedAt": None})
                tasks[-1].update(overlays.get((origin, tid), {}))
                if origin != mid:
                    tasks[-1].update(id=f"{origin}/{tid}", originModule=origin, originTask=tid)
            tasks += issue_tasks.get(mid, [])
            if mid == UNCATEGORIZED and not tasks:
                continue
            for t in tasks:
                if not t["pr"]:
                    t["pr"] = pulls_by_task.get((t.get("originModule", mid), t.get("originTask", t["id"])))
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
                "source": md["source"], "issue": md["issue"], "order": md.get("order"),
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
            if gd["id"] == UNCATEGORIZED and not ids:
                continue
            groups.append({"id": gd["id"], "name": gd.get("name", gd["id"]), "path": gd.get("path", ""),
                           "source": gd["source"], "issue": gd["issue"], "order": gd.get("order"),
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
        for agent, (owner, _) in ownership.items():
            delegated[owner].setdefault(agent, dict(agent=agent, commits7d=0, commits48h=0, **empty_work()))
        cutoff = iso_ts(now - 7 * DAY)
        for key in list(people.p):
            own = public_work(current[key])
            out_people[key] = {**people.public(key), "current": own}
            if people.is_agent(key):
                owner, source = ownership.get(key, (None, None))
                out_people[key].update(owners=sorted(agent_owners[key]), owner=owner, ownerSource=source,
                                       noOwner=owner is None, idle=owner is not None and not own["tasks"])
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
        return {
            "auth": self.auth(),
            "refs": self.refs,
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
            result = Git(self.repo, cred_user=account, proxy=self.proxy).run(["credential", "fill"], timeout=20,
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
            api = GitHubAPI(self.owner, self.name, token, self.cfg.get("apiBase", API), self.proxy)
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
            self._poll_failures = 0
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
            raise ValueError("找不到需求")
        if "originModule" in task:
            module = dict(module, id=task["originModule"])
            task = dict(task, id=task.get("originTask", tid))
        return module, task

    def task_comments(self, body):
        module, task = self.task_context(body)
        number = task["number"]
        if not number:
            issue = self.api.find_issue(module["id"], task["id"])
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

    def create_task_issue(self, mid, task):
        key = f"{mid}/{task['id']}"
        labels = [f"module:{mid}", f"task:{key}"]
        labels.extend(f"{k}:{task[k]}" for k in TASK_META if task.get(k))
        body = f"{task['description'] or ''}\n\n<!-- devconsole:task {key} -->".strip()
        return self.api.create_issue(task["title"], body, labels)

    def workflow(self, action, body, *, local_id=None):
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
            description = text_field("description")
            if local_id is not None:
                if not LOCAL_MARK.fullmatch(f"<!-- devconsole:local {local_id} -->"):
                    raise ValueError("无效的本地任务编号")
                description = f"{description}\n\n<!-- devconsole:local {local_id} -->".strip()
            with self.api_poll_lock:
                created = api.create_issue(text_field("title", True), description,
                                           [f"module:{mid}"] + [f"{k}:{v}" for k, v in meta.items() if v])
                self.remember_issue(created)
            return created["number"] if local_id is not None else None
        if action == "undelete":
            tid = body.get("taskId")
            visible = {m["id"] for m in self.state["modules"]}
            if not isinstance(tid, str) or (mid not in visible and mid != UNCATEGORIZED):
                raise ValueError("找不到需求")
            with self.api_poll_lock:
                if re.fullmatch(r"#[1-9][0-9]*", tid):
                    issue = api.get(f"{api.repo}/issues/{tid[1:]}")
                    linked = {l["name"][7:] for l in issue["labels"] if l["name"].startswith("module:")}
                    if is_structure_issue(issue) or (mid not in linked and
                            not (mid == UNCATEGORIZED and linked.isdisjoint(visible))):
                        raise ValueError("找不到需求")
                else:
                    if mid == UNCATEGORIZED:
                        mid, _, tid = tid.partition("/")
                        if mid in visible or not tid:
                            raise ValueError("找不到需求")
                    issue = api.find_issue(mid, tid)
                if not issue or "devconsole:deleted" not in [l["name"] for l in issue["labels"]]:
                    raise ValueError("需求未删除")
                self.apply_requirement_update(action, issue, {})
            return
        module, task = self.task_context(body)
        mid = module["id"]
        tid = task["id"]
        issue = (api.get(f"{api.repo}/issues/{task['number']}") if task["number"]
                 else api.find_issue(mid, tid))
        if issue and is_structure_issue(issue):
            raise ValueError("找不到需求")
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
        if action in (*REQUIREMENT_ACTIONS, "meta"):
            updates = dict(meta)
            if action == "edit":
                for key in ("title", "description"):
                    if key in body:
                        updates[key] = text_field(key, key == "title")
            elif action == "decline":
                updates["declineReason"] = text_field("reason", True)
            with self.api_poll_lock:
                if not issue:
                    issue = self.create_task_issue(mid, task)
                self.apply_requirement_update(action, issue, updates)
            return
        actor = self.task_actor()
        assignees = [a["login"] for a in (issue or {}).get("assignees", [])]
        assigned = actor.lower() in (login.lower() for login in assignees)
        if action == "claim" and assignees and not assigned:
            raise ValueError(f"需求已被 {assignees[0]} 认领")
        if action == "claim" and assigned and issue and issue["state"] != "closed" and status == "doing":
            if "status:doing" in labels:
                return "你已认领该需求"
            api.ensure_labels(["status:doing"])
            api.patch(f"{api.repo}/issues/{issue['number']}",
                      {"labels": [l for l in labels if not l.startswith("status:")] + ["status:doing"]})
            return "你已认领该需求"
        if action == "submit" and not assigned:
            raise ValueError("只有认领人可以提交需求")
        if action == "unclaim" and not assigned:
            raise ValueError("只有认领人可以放弃需求")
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
            issue = self.create_task_issue(mid, task)
            labels = [l["name"] for l in issue["labels"]]
        number = issue["number"]
        updates = {}
        if action in ("claim", "unclaim", "reject", "submit"):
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

    def apply_requirement_update(self, action, issue, updates):
        self.remember_issue(self.update_requirement_issue(action, issue, updates))

    def remember_issue(self, updated):
        with self.state_lock:
            issues = self.api_data["issues"]
            self.api_data["issues"] = [updated] + [i for i in issues if i["number"] != updated["number"]]
            self._api_version += 1

    def update_requirement_issue(self, action, issue, updates):
        labels = [l["name"] for l in issue["labels"]]
        api, number = self.api, issue["number"]
        changes, new_labels = {}, []
        if action in ("edit", "meta"):
            if "title" in updates:
                changes["title"] = updates["title"]
            if "description" in updates:
                markers = [m[0] for pattern in (TASK_MARK, LOCAL_MARK, PR_MARK, APPROVAL) for m in pattern.finditer(issue.get("body") or "")]
                changes["body"] = "\n\n".join(filter(None, [updates["description"], *markers]))
            new_labels = [f"{k}:{updates[k]}" for k in TASK_META if updates.get(k)]
            changed_keys = TASK_META.keys() & updates.keys()
            retained = [l for l in labels if l.partition(":")[0] not in changed_keys]
        elif action == "undelete":
            changes.update(state="open", state_reason="reopened")
            retained = [l for l in labels if l not in ("devconsole:deleted", "status:rejected")]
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
                return True, note or "需求已更新", ""
            except (APIError, ValueError) as exc:
                return False, str(exc), ""
            finally:
                self.api_wake.set()
        return self.run_op("task", "更新需求", go)

    def structure_op(self, kind, action, body):
        created = {}

        def go():
            try:
                with self.api_poll_lock:
                    key = self.write_structure(kind, action, body)
                if action == "new":
                    created["id"] = key
                return True, "已更新工程" if kind == "group" else "已更新模块", ""
            except (APIError, ValueError) as exc:
                return False, str(exc), ""
            finally:
                self.api_wake.set()

        return self.run_op(kind, "更新工程" if kind == "group" else "更新模块", go) | created

    def write_structure(self, kind, action, body):
        api = self.api
        # A different console may have created the seed's issue or moved a module since our poll.
        issues = api.list_issues()
        with self.state_lock:
            if issues != self.api_data["issues"]:
                self.api_data["issues"] = issues
                self._api_version += 1
            items = self.load_roadmap()["items"]
        rows = items[kind]
        if action == "new":
            name = body.get("name")
            if not isinstance(name, str) or not name.strip():
                raise ValueError("名称不能为空")
            slug = key = structure_id(kind, name)
            suffix = 1
            while key in rows:
                suffix += 1
                key = f"{slug}-{suffix}"
            row = {"id": key, "order": max((r["order"] for r in rows.values()), default=-1) + 1}
        else:
            key = body.get(kind + "Id")
            if not isinstance(key, str) or key == UNCATEGORIZED or key not in rows:
                raise ValueError("找不到工程或模块")
            row = rows[key]
        if action == "delete" and kind == "group" and any(
                m.get("group") == key and not m.get("deleted") for m in items["module"].values()):
            raise ValueError("请先移走或删除其中的模块")
        if action == "undelete" and not row.get("deleted"):
            return key
        if action == "edit" and row.get("deleted"):
            raise ValueError("请先恢复已删除的项目")

        defaults = STRUCTURE_FIELDS[kind]
        meta = {k: row.get(k, default) for k, default in defaults.items()}
        meta.update(id=key, order=row["order"])
        title, description = row.get("name", key), row.get("description", "")
        if action in ("new", "edit"):
            title, description = body.get("name", title), body.get("description", description)
            if not isinstance(title, str) or not title.strip():
                raise ValueError("名称不能为空")
            if not isinstance(description, str):
                raise ValueError("说明必须是字符串")
            for field in ("order", "paths", "path"):
                if field in meta and field in body:
                    meta[field] = body[field]
            if type(meta["order"]) is not int or ("path" in meta and not isinstance(meta["path"], str)):
                raise ValueError("无效的顺序或路径")
            if kind == "module":
                validate_globs(meta["paths"])
                if action == "new" or "groupId" in body:
                    group = body.get("groupId")
                    if not isinstance(group, str) or group not in items["group"] or items["group"][group].get("deleted"):
                        raise ValueError("找不到工程")
                    meta["group"] = group
        marker = f"<!-- devconsole:{kind} {json.dumps(meta, ensure_ascii=False)} -->"
        content = "\n\n".join(filter(None, (description.strip(), marker)))
        labels = ["devconsole:" + kind]
        if kind == "module" and meta["group"]:
            labels.append("group:" + meta["group"])
        if row.get("issue"):
            issue = next(i for i in issues if i["number"] == row["issue"]["number"])
        else:
            issue = api.create_issue(title.strip(), content, labels)
            self.remember_issue(issue)
            if action != "delete":
                return key
        retained = [l["name"] for l in issue["labels"] if l["name"] != "devconsole:deleted"
                    and not (kind == "module" and l["name"].startswith("group:"))]
        changes = {}
        if action == "delete":
            changes.update(state="closed", state_reason="not_planned")
            labels.append("devconsole:deleted")
        elif action == "undelete":
            changes.update(state="open", state_reason="reopened")
        else:
            changes.update(title=title.strip(), body=content)
        api.ensure_labels(labels)
        changes["labels"] = list(dict.fromkeys(retained + labels))
        self.remember_issue(api.patch(f"{api.repo}/issues/{issue['number']}", changes))
        return key

    # ------------------------------------------------------------------ read-only views
    def paths_match(self, globs):
        validate_globs(globs)
        patterns = [glob_regex(g) for g in globs]
        with self.state_lock:
            head = self.git.run(["rev-parse", "--verify", "HEAD"]).out.strip()
            if self._tracked_cache[0] != head:
                result = self.git.run(["ls-files", "-z"])
                if not result.ok:
                    raise ValueError(first_line(result.err))
                paths = dict.fromkeys(p for p in result.out.split("\0") if p)
                self._tracked_cache = head, list(paths)
            paths = self._tracked_cache[1]
        matches = [p for p in paths if any(rx.match(p) for rx in patterns)]
        return {"count": len(matches), "sample": matches[:20]}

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
                    local_branches=state["refs"]["local"],
                    tasks={f"{m['id']}/{t['id']}": t["status"] for m in modules for t in m["tasks"]})
                if len(cached) >= 4:
                    del cached[next(iter(cached))]
                cached[limit] = result
            return cached[limit]

    def review_refs(self, query):
        with self.state_lock:
            module, task = self.task_context(query)
            pr = task["pr"]
            login = self.state["people"].get(task["claimedBy"], {}).get("github")
            pull = next((p for p in self.api_data["pulls"] if pr and p["number"] == pr["number"]), {})
        branch = pull.get("head", {}).get("ref") if pr else (
            f"{login}/{module['id']}/{task['id']}" if login else None)
        if not branch:
            raise LookupError("没有找到需求对应的远程分支")
        prefix = f"refs/remotes/{self.remote}/"
        trunk = prefix + self.default_branch
        # Exact ref lookup prevents revision expressions from being interpreted.
        tip = self.git.run(["show-ref", "--verify", "--hash", prefix + branch])
        if tip.ok:
            head = tip.out.strip()
            base = self.git.run(["merge-base", trunk, head])
            if base.ok:
                return branch, base.out.strip(), head, pr
        elif pr and pr["state"] == "merged":
            merge = pull.get("merge_commit_sha") or ""
            if re.fullmatch(r"[0-9a-fA-F]{40}", merge):
                parents = self.git.run(["show", "-s", "--format=%P", merge, "--"]).out.split()
                if len(parents) >= 2:
                    return branch, parents[0], parents[1], pr
            history = self.git.run(["log", "--first-parent", "--merges", "--format=%P%x09%s", trunk, "--"])
            for line in history.out.splitlines():
                parents, _, subject = line.partition("\t")
                match = re.fullmatch(r"Merge pull request #(\d+) from [^/\s]+/(\S+)", subject)
                branch_merge = re.match(r"Merge branch '(.+?)'(?:\s|$)", subject)
                if ((match and int(match[1]) == pr["number"] and match[2] == branch)
                        or (branch_merge and branch_merge[1] == branch)):
                    base, head, *_ = parents.split()
                    return branch, base, head, pr
        raise LookupError("本地缺少需求分支或可供审核的合并记录")

    def review_files(self, base, head):
        args = ["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "-M", "-z"]
        statuses = self.git.run([*args, "--name-status", base, head, "--"])
        stats = self.git.run([*args, "--numstat", base, head, "--"])
        if not (statuses.ok and stats.ok):
            raise LookupError("无法读取审核文件列表")
        names = iter(statuses.out.split("\0")[:-1])
        counts = iter(stats.out.split("\0")[:-1])
        files = []
        for status in names:
            path = next(names)
            added, removed, stat_path = next(counts).split("\t", 2)
            file = {}
            if status.startswith("R"):
                file["oldPath"], path = path, next(names)
                next(counts)  # With -z, rename numstat has separate old and new paths.
                stat_path = next(counts)
            if stat_path != path:
                raise ValueError("文件统计与变更路径不一致")
            kind = "other"
            asset = re.search(r"(?:^|/)assets/([^/]+)/(textures|models|blockstates|items)/(.+)\.(png|json)$", path)
            if asset and asset[4] == ("png" if asset[2] == "textures" else "json"):
                kind = "texture" if asset[4] == "png" else "model"
                file["assetId"] = f"{asset[1]}:{asset[3]}"
            elif path.endswith((".java", ".gradle")):
                kind = "code"
            elif re.search(r"(?:^|/)data/", path):
                kind = "data"
            elif re.search(r"(?:^|/)lang/[^/]+\.json$", path):
                kind = "lang"
            binary = added == "-"
            files.append(dict(file, path=path, status="M" if status == "T" else status[0],
                              additions=0 if binary else int(added), deletions=0 if binary else int(removed),
                              kind=kind, binary=binary))
        return files

    def review(self, query, *, diff=False):
        path = safe_repo_path(self.repo, query.get("path", "")) if diff else None
        if diff and path is None:
            raise ValueError("非法路径")
        try:
            branch, base, head, pr = self.review_refs(query)
        except LookupError as exc:
            if diff:
                raise
            return {"branch": None, "reason": str(exc)}
        files = self.review_files(base, head)
        if diff:
            file = next((f for f in files if f["path"] == path), None)
            if file is None:
                raise LookupError("文件不在本次审核的变更中")
            paths = [file["oldPath"], path] if "oldPath" in file else [path]
            r = self.git.run(["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv",
                              "-M", base, head, "--", *paths], binary=True)
            if not r.ok:
                raise LookupError("无法读取审核差异")
            return dict(path=path, diff=r.out[:400_000].decode("utf-8", "replace"),
                        truncated=len(r.out) > 400_000, binary=file["binary"])
        kinds = ("code", "texture", "model", "data", "lang", "other")
        summary = dict.fromkeys(kinds + ("additions", "deletions"), 0)
        for file in files:
            summary[file["kind"]] += 1
            for key in ("additions", "deletions"):
                summary[key] += file[key]
        with self.state_lock:
            people = copy.deepcopy(self.people)
        commits = [dict(short=c["sha"][:7], **{k: c[k] for k in ("sha", "subject", "date", "person", "agent")})
                   for c in self._log(["-50", f"{base}..{head}", "--"], people)]
        return dict(branch=branch, base=base, pr=pr, commits=commits, files=files, summary=summary)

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


    def _tick_refs(self):
        refs = self.ref_monitor.poll(self.integration_patterns)
        with self.state_lock:
            if self.refs == refs and self.owner_evidence is self.ref_monitor.evidence:
                return
            if self.refs["local"] != refs["local"]:
                self.ref_version += 1
            self.refs = refs
            self.owner_evidence = self.ref_monitor.evidence
        self.compose()

    def op_branch_push(self, branch, sha):
        def push():
            with self.op_lock:
                result = push_local_branch(self.git, branch, sha, self.default_branch)
                if result[0]:
                    self.remote_wake.set()
                return result
        return self.run_op("push", "推送分支", push)


def iso_ts(ts: float) -> str:
    import datetime as dt
    return dt.datetime.fromtimestamp(ts, dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")

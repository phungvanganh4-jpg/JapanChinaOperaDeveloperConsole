"""Thin git wrapper plus parsers for the formats DevConsole asks git for."""
from __future__ import annotations

import base64
import datetime as dt
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import unquote, urlsplit

UTC = dt.timezone.utc
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)

# One record per commit: \x1e starts it, \x1f separates fields, file list follows.
LOG_FIELDS = ["%H", "%P", "%an", "%ae", "%aI", "%S", "%D", "%s",
              "%(trailers:key=Agent,valueonly,separator=%x1d)",
              "%(trailers:key=Co-authored-by,valueonly,separator=%x1d)", "%cn", "%ce",
              "%(trailers:key=Owner,valueonly,separator=%x1d)"]
LOG_FMT = "%x1e" + "%x1f".join(LOG_FIELDS) + "%x1f"


def read_system_proxy():
    if os.name == "nt":
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                                r"Software\Microsoft\Windows\CurrentVersion\Internet Settings") as key:
                if winreg.QueryValueEx(key, "ProxyEnable")[0]:
                    return winreg.QueryValueEx(key, "ProxyServer")[0]
        except OSError:
            pass
    return ""


def system_proxy_url(value):
    if re.match(r"\s*[a-zA-Z]+\s*=", value):
        entries = {}
        for item in value.split(";"):
            protocol, sep, address = item.partition("=")
            if sep:
                entries[protocol.strip().lower()] = address.strip()
        value = entries.get("https") or entries.get("http", "")
    value = value.strip()
    return "http://" + value if value and "://" not in value else value


@dataclass(frozen=True)
class Proxy:
    mode: str
    url: str = ""

    def public(self):
        address = urlsplit(self.url)
        host = address.netloc.rsplit("@", 1)[-1]
        return {"mode": self.mode, "url": f"{address.scheme}://{host}" if host else None}


def resolve_proxy(setting="auto"):
    if setting == "auto":
        for key in ("HTTPS_PROXY", "HTTP_PROXY"):
            value = os.environ.get(key.lower()) or os.environ.get(key)
            if value:
                address = urlsplit(value if "://" in value else "//" + value)
                if (address.hostname, address.port) != ("127.0.0.1", 17891):
                    return Proxy("env", value if "://" in value else "http://" + value)
        value = system_proxy_url(read_system_proxy())
        if value:
            return Proxy("system", value)
    elif setting != "none":
        return Proxy("explicit", setting)
    return Proxy("direct")


def now_iso() -> str:
    return dt.datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def iso_utc(value: str) -> tuple[str, float]:
    try:
        d = dt.datetime.fromisoformat(value.strip())
    except ValueError:
        return value, 0.0
    if d.tzinfo is None:
        d = d.replace(tzinfo=UTC)
    d = d.astimezone(UTC)
    return d.isoformat(timespec="seconds").replace("+00:00", "Z"), d.timestamp()


@dataclass
class GitResult:
    code: int
    out: str
    err: str

    @property
    def ok(self) -> bool:
        return self.code == 0

    @property
    def text(self) -> str:
        return (self.out + ("\n" if self.out and self.err else "") + self.err).strip()


class Git:
    def __init__(self, repo: Path, token: str | None = None, cred_user: str | None = None, proxy: Proxy | None = None):
        self.repo = repo
        self.proxy = proxy or resolve_proxy()
        self.credentials = (cred_user, token)

    @staticmethod
    def _extra(user, token) -> list[str]:
        # Clear inherited helpers so Git cannot fall back to another stored credential.
        args = ["-c", "credential.helper=", "-c", "credential.https://github.com.helper=", "-c", "core.askPass="]
        if user:
            args += ["-c", f"credential.https://github.com.username={user}"]
            if not token:
                args += ["-c", "credential.https://github.com.helper=manager"]
        return args

    @staticmethod
    def _env(interactive: bool, token: str | None, proxy_auth: bool = False) -> dict:
        env = dict(os.environ)
        for key in ("GIT_ASKPASS", "SSH_ASKPASS", "REGIONMEMES_GITHUB_TOKEN", "GITHUB_TOKEN"):
            env.pop(key, None)
        env["LC_ALL"] = "C"                     # English messages, easier to classify
        env["LANGUAGE"] = "C"
        if interactive:
            env.pop("GCM_INTERACTIVE", None)
            env.pop("GIT_TERMINAL_PROMPT", None)
        else:
            env.update(GCM_INTERACTIVE="never", GIT_TERMINAL_PROMPT="0")
        if token or proxy_auth:
            for key in list(env):
                if key.startswith(("GIT_TRACE", "GCM_TRACE")) or key == "GIT_CURL_VERBOSE":
                    env.pop(key)
        if token:
            basic = base64.b64encode(f"x-access-token:{token}".encode()).decode()
            i = int(env.get("GIT_CONFIG_COUNT") or 0)
            env["GIT_CONFIG_COUNT"] = str(i + 1)
            env[f"GIT_CONFIG_KEY_{i}"] = "http.https://github.com/.extraheader"
            env[f"GIT_CONFIG_VALUE_{i}"] = f"AUTHORIZATION: basic {basic}"
        return env

    def run(self, args: list[str], *, interactive: bool = False, timeout: float = 30,
            input_text: str | None = None, binary: bool = False):
        user, token = self.credentials
        cmd = ["git", "--no-optional-locks", "-c", "core.quotepath=false", "-c", "color.ui=never",
               "-c", "i18n.logOutputEncoding=utf-8", "-c", "http.proxy=" + self.proxy.url,
               *self._extra(user, token), "-C", str(self.repo), *args]
        address = urlsplit(self.proxy.url)
        remote_token = token if args[0] in ("fetch", "push", "ls-remote", "clone") else None
        env = self._env(interactive, remote_token, address.username is not None)
        try:
            p = subprocess.Popen(cmd, stdin=subprocess.PIPE if input_text is not None else None,
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, creationflags=NO_WINDOW)
            try:
                stdout, stderr = p.communicate(input_text.encode("utf-8") if input_text is not None else None,
                                               timeout=timeout)
            except subprocess.TimeoutExpired:
                if os.name == "nt":
                    try:
                        subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], timeout=2,
                                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=NO_WINDOW)
                    except (OSError, subprocess.TimeoutExpired):
                        pass
                p.kill()
                try:
                    p.communicate(timeout=1)
                except subprocess.TimeoutExpired:
                    pass  # A surviving descendant can still hold a pipe open.
                return GitResult(124, b"" if binary else "", f"git {' '.join(args[:2])} timed out after {timeout:.0f}s")
        except FileNotFoundError:
            return GitResult(127, b"" if binary else "", "git executable not found")
        if token:
            secret = token.encode()
            basic = base64.b64encode(b"x-access-token:" + secret)
            for value in (secret, basic):
                stderr = stderr.replace(value, b"[redacted]")
                if not binary:
                    stdout = stdout.replace(value, b"[redacted]")
        if address.username is not None:
            if not binary:
                stdout = stdout.replace(self.proxy.url.encode(), self.proxy.public()["url"].encode())
            for secret in (address.netloc.rsplit("@", 1)[0], address.password, address.username):
                if secret:
                    for value in (secret, unquote(secret)):
                        stderr = stderr.replace(value.encode(), b"[redacted]")
        err = stderr.decode("utf-8", "replace")
        if binary:
            return GitResult(p.returncode, stdout, err)
        return GitResult(p.returncode, stdout.decode("utf-8", "replace"), err)


AUTH_HINTS = ("could not read username", "authentication failed", "terminal prompts disabled",
              "cannot prompt", "returned error: 403", "returned error: 401", "repository not found",
              "permission denied", "invalid username or password", "denied to")
NET_HINTS = ("could not resolve host", "failed to connect", "timed out", "connection reset",
             "connection was reset", "schannel", "10054", "network is unreachable", "couldn't connect", "ssl", "proxy")


def classify_remote_error(text: str) -> str:
    t = text.lower()
    if any(h in t for h in AUTH_HINTS):
        return "auth_required"
    if any(h in t for h in NET_HINTS):
        return "offline"
    return "error"


def first_line(text: str) -> str:
    for line in text.splitlines():
        line = line.strip()
        if line:
            return re.sub(r"^(fatal|error): ", "", line)
    return text.strip()


def push_access(result: GitResult) -> tuple[bool | None, str | None]:
    text = result.text
    if result.ok or re.search(r"^\s*!\s+\[rejected\].*\((non-fast-forward|fetch first)\)", text, re.M):
        return True, None
    if classify_remote_error(text) == "auth_required" or re.search(r"\b403\b|denied|permission", text, re.I):
        return False, None
    return None, first_line(result.err or result.out) or f"git 退出码 {result.code}"


def parse_log(out: str) -> list[dict]:
    commits = []
    for rec in out.split("\x1e"):
        if not rec.strip():
            continue
        parts = rec.split("\x1f", len(LOG_FIELDS))
        if len(parts) <= len(LOG_FIELDS):
            continue
        sha, parents, an, ae, ad, src, deco, subject, agents, coauthors, cn, ce, owners = (p.strip() for p in parts[:-1])
        date, ts = iso_utc(ad)
        refs = []
        for r in deco.split(","):
            r = r.strip()
            if r.startswith("HEAD -> "):
                r = r[8:]
            if r and r != "HEAD":
                refs.append(r)
        commits.append({
            "sha": sha, "parents": parents.split() if parents else [],
            "authorName": an, "authorEmail": ae, "date": date, "ts": ts,
            "committerName": cn, "committerEmail": ce, "owners": owners.split("\x1d") if owners else [],
            "source": re.sub(r"^refs/(remotes/[^/]+/|heads/)", "", src),
            "refs": refs, "subject": subject,
            "agents": [a.strip() for a in agents.split("\x1d") if a.strip()],
            "coauthors": [c.strip() for c in coauthors.split("\x1d") if c.strip()],
            "files": [ln.rstrip("\r") for ln in parts[-1].split("\n") if ln.strip()],
        })
    return commits


def parse_status(out: str) -> dict:
    """Parse `git status --porcelain=v2 --branch -z`."""
    info = {"head": "", "branch": None, "upstream": None, "ahead": 0, "behind": 0,
            "detached": False, "changes": [], "conflicts": False}
    toks = out.split("\0")
    i = 0
    while i < len(toks):
        t = toks[i]
        i += 1
        if not t:
            continue
        if t.startswith("# "):
            key, _, val = t[2:].partition(" ")
            if key == "branch.oid":
                info["head"] = "" if val == "(initial)" else val
            elif key == "branch.head":
                info["detached"] = val == "(detached)"
                info["branch"] = None if info["detached"] else val
            elif key == "branch.upstream":
                info["upstream"] = val
            elif key == "branch.ab":
                m = re.match(r"\+(\d+) -(\d+)", val)
                if m:
                    info["ahead"], info["behind"] = int(m.group(1)), int(m.group(2))
            continue
        kind = t[0]
        orig = None
        if kind == "1":
            p = t.split(" ", 8)
            xy, path = p[1], p[8]
        elif kind == "2":
            p = t.split(" ", 9)
            xy, path = p[1], p[9]
            orig = toks[i] if i < len(toks) else None
            i += 1
        elif kind == "u":
            p = t.split(" ", 10)
            xy, path = p[1], p[10]
            info["conflicts"] = True
        elif kind == "?":
            xy, path = "??", t[2:]
        else:
            continue
        x, y = xy[0], xy[1]
        if kind == "u":
            k = "conflicted"
        elif kind == "?":
            k = "untracked"
        elif kind == "2":
            k = "renamed"
        else:
            k = next(({"A": "added", "D": "deleted", "T": "typechange"}[c] for c in (x, y) if c in "ADT"), "modified")
        info["changes"].append({
            "path": path, "origPath": orig, "x": x, "y": y, "kind": k,
            "staged": kind not in "?u" and x != ".",
            "unstaged": kind in "?u" or y != ".",
        })
    return info


def safe_repo_path(repo: Path, rel: str) -> str | None:
    """Return a normalized repo-relative path, or None if it escapes the repo."""
    rel = (rel or "").replace("\\", "/").strip()
    if not rel or rel.startswith("/") or re.match(r"^[A-Za-z]:", rel):
        return None
    parts = [p for p in rel.split("/") if p not in ("", ".")]
    if not parts or any(p == ".." or p.rstrip(". ").casefold() == ".git" or ":" in p for p in parts):
        return None
    full = (repo / "/".join(parts)).resolve()
    if (Path(__file__).resolve().parent / ".secrets").resolve() in full.parents:
        return None
    try:
        resolved = full.relative_to(repo.resolve())
        if any(p.rstrip(". ").casefold() == ".git" for p in resolved.parts):
            return None
    except ValueError:
        return None
    return "/".join(parts)


def push_local_branch(git, branch, sha, default_branch):
    if not isinstance(branch, str) or not branch or "\0" in branch:
        return False, "无效的分支名", ""
    if branch == default_branch:
        return False, "不能推送默认分支", ""
    ref = "refs/heads/" + branch
    if not git.run(["check-ref-format", ref]).ok:
        return False, "无效的分支名", ""
    tip = git.run(["show-ref", "--verify", "--hash", ref])
    if not tip.ok or tip.out.strip() != sha:
        return False, "分支已变化，请刷新后再推送", ""
    head = git.run(["ls-remote", "--symref", "origin", "HEAD"])
    if not head.ok:
        return False, head.text, head.text
    if f"ref: {ref}\tHEAD" in head.out.splitlines():
        return False, "不能推送默认分支", ""
    result = git.run(["push", "origin", f"{sha}:{ref}"], timeout=300)
    return result.ok, "已推送" if result.ok else result.text, result.text

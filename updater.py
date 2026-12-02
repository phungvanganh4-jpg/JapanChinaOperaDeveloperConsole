"""Check and install releases of the console itself."""
import json
import ntpath
import os
import re
import shutil
import tempfile
import threading
import zipfile
from pathlib import Path, PureWindowsPath
from urllib.parse import quote
from urllib.request import Request

from engine import atomic_write
from ghapi import API, proxy_opener
from gitio import Git, now_iso


CODELOAD = "https://codeload.github.com"
PRESERVE = {"local.json", ".secrets", ".state", ".cache", "tests", ".git"}
STARTUP_KEYS = ("repoPath", "port", "statusDir", "proxy", "apiBase", "vanillaJar")


def read_sha(path):
    try:
        record = json.loads(path.read_text("utf-8"))
        return record.get("sha") if isinstance(record, dict) else None
    except (FileNotFoundError, ValueError):
        return None


def invalid_component(name):
    if not name or name in (".", "..") or name.endswith((".", " ")) or re.search(r'[\\:*?"<>|~]', name):
        return True
    if hasattr(ntpath, "isreserved"):
        return ntpath.isreserved(name)
    return PureWindowsPath(name).is_reserved()


class Updater:
    def __init__(self, base, engine):
        self.base = base
        self.engine = engine
        cfg = engine.cfg.get("update", {})
        self.repo = cfg.get("repo")
        self.branch = cfg.get("branch", "main")
        self.hours = cfg.get("checkHours", 6)
        self.opener = proxy_opener(engine.proxy.url)
        self.git = Git(base, proxy=engine.proxy)
        self.kind = "git" if (base / ".git").exists() else "zip"
        self.lock = threading.Lock()
        self.installed = base / ".state" / "installed.json"
        self.skip_file = base / ".state" / "update.json"
        self.skipped = read_sha(self.skip_file)
        self.state = dict(kind=self.kind, status="idle", current=None, latest=None,
                          behind=0, changes=[], checkedAt=None, skipped=False)

    def publish(self, **changes):
        with self.engine.state_lock:
            self.state = dict(self.state, **changes)
            self.engine.broadcast("update", json.dumps(self.state, ensure_ascii=False))

    def start(self):
        def loop():
            delay = 20
            while not self.engine.stop.wait(delay):
                self.operate("check")
                delay = max(1, self.hours * 3600)
        threading.Thread(target=loop, daemon=True, name="update-check").start()

    def run_git(self, *args):
        result = self.git.run(list(args))
        if not result.ok:
            raise ValueError(result.err.strip() or "Git 操作失败")
        return result.out.strip()

    def get_json(self, path):
        prefix = self.engine.cfg.get("apiBase", API).rstrip("/")
        request = Request(f"{prefix}/repos/{self.repo}/{path}", headers={"User-Agent": "DevConsole"})
        token = self.engine.git.credentials[1]
        if token:
            request.add_unredirected_header("Authorization", f"Bearer {token}")
        with self.opener.open(request, timeout=30) as response:
            return json.load(response)

    def inspect(self):
        if self.kind == "git":
            self.git.credentials = self.engine.git.credentials
            current = self.run_git("rev-parse", "HEAD")
            self.run_git("check-ref-format", "--branch", self.branch)
            ref = f"refs/remotes/origin/{self.branch}"
            self.run_git("fetch", "origin", f"+refs/heads/{self.branch}:{ref}")
            latest = self.run_git("rev-parse", ref)
            if current == latest:
                return dict(status="uptodate", current=current, latest=latest, behind=0, changes=[],
                            skipped=latest == self.skipped)
            span = f"{current}..{latest}"
            behind = int(self.run_git("rev-list", "--count", span))
            if behind == 0:
                return dict(status="uptodate", current=current, latest=latest, behind=0, changes=[],
                            skipped=latest == self.skipped)
            if self.run_git("status", "--porcelain", "--untracked-files=no"):
                return dict(status="blocked", current=current, latest=latest, behind=behind,
                            blockedReason=f"有 {behind} 个新版本，但本地有未提交的改动，无法自动升级")
            ancestor = self.git.run(["merge-base", "--is-ancestor", current, latest])
            if ancestor.code == 1:
                return dict(status="blocked", current=current, latest=latest, behind=behind,
                            blockedReason="本地版本与发布版本分叉，无法自动升级")
            if not ancestor.ok:
                raise ValueError(ancestor.err.strip())
            changes = self.run_git("log", "-20", "--format=%s", span).splitlines()
        else:
            current = read_sha(self.installed)
            latest = self.get_json("commits/" + quote(self.branch, safe=""))["sha"]
            behind, changes = int(current != latest), []
            if current and current != latest:
                comparison = self.get_json(f"compare/{current}...{latest}?per_page=20")
                behind = comparison["ahead_by"]
                changes = [c["commit"]["message"].partition("\n")[0] for c in comparison["commits"][:20]]
        return dict(status="uptodate" if current == latest else "available", current=current or "版本未知",
                    latest=latest, behind=behind, changes=changes, skipped=latest == self.skipped)

    def operate(self, action, sha=None):
        with self.lock:
            if self.state["status"] == "applying":
                return False, "正在升级", ""
            try:
                if action == "skip":
                    if not sha or sha != self.state["latest"]:
                        return False, "版本号不匹配", ""
                    atomic_write(self.skip_file, json.dumps({"sha": sha}))
                    self.skipped = sha
                    self.publish(skipped=True)
                    return True, "已跳过此版本", ""
                self.publish(status="checking", error=None, blockedReason=None, changes=[], behind=0,
                             skipped=False, latest=None)
                details = self.inspect()
                self.publish(**details, checkedAt=now_iso())
                if action == "check":
                    return True, details.get("blockedReason", "检查完成"), ""
                if details["status"] != "available":
                    return False, details.get("blockedReason", "当前已是最新版本"), ""
                self.publish(status="applying")
                if self.kind == "git":
                    if self.run_git("status", "--porcelain", "--untracked-files=no"):
                        reason = "本地有未提交的改动，无法自动升级"
                        self.publish(status="blocked", blockedReason=reason)
                        return False, reason, ""
                    anc = self.git.run(["merge-base", "--is-ancestor", "HEAD", details["latest"]])
                    if not anc.ok:
                        reason = "本地版本与发布版本分叉，无法自动升级"
                        self.publish(status="blocked", blockedReason=reason)
                        return False, reason, ""
                    output =self.run_git("merge", "--ff-only", details["latest"])
                else:
                    self.install_zip(details["latest"])
                    output = ""
                return True, "升级完成", output
            except Exception as exc:
                self.publish(status="error", error=str(exc), checkedAt=now_iso())
                return False, "升级检查或安装失败", str(exc)

    def install_zip(self, sha):
        url = f"{CODELOAD}/{self.repo}/zip/refs/heads/{quote(self.branch)}"
        self.installed.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=self.installed.parent) as tmp:
            staging = Path(tmp)
            archive = staging / "release.zip"
            with self.opener.open(url, timeout=60) as src, archive.open("wb") as dest:
                shutil.copyfileobj(src, dest)
            replacements = []
            with zipfile.ZipFile(archive) as z:
                if z.comment and z.comment.decode("ascii") != sha:
                    raise ValueError("下载期间发布版本已改变，请重新检查")
                for index, item in enumerate(z.infolist()):
                    parts = item.filename.rstrip("/").split("/")
                    if any(invalid_component(p) for p in parts):
                        raise ValueError("压缩包路径无效")
                    if item.is_dir() or len(parts) < 2 or parts[1].casefold() in PRESERVE:
                        continue
                    target = self.base.joinpath(*parts[1:])
                    if target.resolve() != target:
                        raise ValueError("安装路径包含链接")
                    if target.is_dir():
                        raise ValueError("安装文件与已有目录冲突")
                    staged = staging / str(index)
                    with z.open(item) as src, staged.open("wb") as dest:
                        shutil.copyfileobj(src, dest)
                    replacements.append((staged, target))
            if not replacements:
                raise ValueError("压缩包没有安装文件")
            applied = []
            try:
                for staged, target in replacements:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    backup = staged.with_suffix(".bak") if target.exists() else None
                    if backup:
                        os.replace(target, backup)
                    applied.append((target, backup))
                    os.replace(staged, target)
                atomic_write(self.installed, json.dumps({"sha": sha}))
            except Exception:
                for target, backup in reversed(applied):
                    if backup:
                        os.replace(backup, target)
                    else:
                        target.unlink(missing_ok=True)
                raise


def watch_config(config_path, base, startup, engine, restart):
    paths = (config_path, base / "local.json")

    def loop():
        previous = None
        while not engine.stop.wait(5):
            try:
                stamp = tuple(p.stat().st_mtime_ns if p.exists() else None for p in paths)
                if stamp == previous:
                    continue
                config = json.loads(config_path.read_text("utf-8"))
                if stamp[1] is not None:
                    config.update(json.loads(paths[1].read_text("utf-8")))
                if any(config.get(k) != startup.get(k) for k in STARTUP_KEYS):
                    with engine.op_lock:
                        engine.log("info", "config", "配置已修改，正在重启使其生效")
                        restart("config")
                    return
                previous = stamp
            except (OSError, TypeError, ValueError):
                continue
    threading.Thread(target=loop, daemon=True, name="config-watch").start()

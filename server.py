"""DevConsole HTTP server (stdlib only).

    python server.py [--port 8765] [--repo ../RegionMemes] [--no-browser]

Binds to 127.0.0.1 only. Serves static/ and the JSON/SSE API in CONTRACT.md.
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import mimetypes
import os
import queue
import secrets
import select
import socket
import stat
import subprocess
import sys
import threading
import time
import traceback
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE))
if __name__ == "__main__":
    sys.modules["server"] = sys.modules[__name__]

from assets import Assets, AssetSources, PREVIEW_ROUTES  # noqa: E402
from localtasks import LocalTasks  # noqa: E402
from engine import REQUIREMENT_ACTIONS, Engine, local_settings  # noqa: E402
from gitio import Git, resolve_proxy, safe_repo_path  # noqa: E402
from updater import Updater, watch_config

STATIC = BASE / "static"
SESSION_SECRET = secrets.token_urlsafe(32)
INSTANCE = secrets.token_hex(16)
RESTARTING = threading.Event()
_restart_lock = threading.Lock()
_restart_server = None
MAX_BODY = 1 << 20
TYPES = {".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html",
         ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon",
         ".woff2": "font/woff2", ".ogg": "audio/ogg", ".txt": "text/plain", ".md": "text/markdown"}


def client_disconnected(error):
    return (isinstance(error, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError))
            or getattr(error, "winerror", None) == 10054)


AUTO_EXIT_SECONDS = 45


class _SseState:
    """Open event-stream connections; drives the exit-when-browser-closes watcher."""

    def __init__(self):
        self.lock = threading.Lock()
        self.count = 0
        self.seen = False
        self.zero_since = 0.0


SSE_STATE = _SseState()


def peer_closed(sock) -> bool:
    """True once the client has closed its end (the SSE client never sends data)."""
    try:
        r, _, _ = select.select([sock], [], [], 0)
        return bool(r) and sock.recv(1, socket.MSG_PEEK) == b""
    except (OSError, ValueError):
        return True


def watch_browser(httpd, engine, delay=AUTO_EXIT_SECONDS):
    def loop():
        while not engine.stop.is_set():
            time.sleep(1)
            with SSE_STATE.lock:
                idle = SSE_STATE.seen and SSE_STATE.count == 0 and time.monotonic() - SSE_STATE.zero_since >= delay
            if idle and not RESTARTING.is_set():
                print("浏览器已关闭，控制台退出", flush=True)
                httpd.shutdown()
                return
    threading.Thread(target=loop, daemon=True, name="browser-watch").start()


class ConsoleHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"

    def handle_error(self, request, client_address):
        if client_disconnected(sys.exc_info()[1]):
            return
        super().handle_error(request, client_address)

    def server_bind(self):
        if os.name == "nt":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def load_token(base: Path, cfg: dict) -> tuple[str | None, str | None]:
    if cfg.get("useLoginToken") and cfg.get("gitCredentialUser"):
        return None, None
    path = base / ".secrets" / "github_token"
    if path.is_file():
        lines = path.read_text("utf-8").strip().splitlines()
        if lines:
            return lines[0].strip(), "file"
    for var in ("REGIONMEMES_GITHUB_TOKEN", "GITHUB_TOKEN"):
        if cfg.get("useEnvToken", True) and (token := os.environ.get(var, "").strip()):
            return token, "env"
    return None, None


def load_config(path, base):
    shared, local = json.loads(path.read_text("utf-8")), local_settings(base)
    return shared | local


def mc_version(repo: Path) -> str:
    for p in sorted(repo.glob("*/gradle.properties")):
        for line in p.read_text("utf-8", "replace").splitlines():
            if line.startswith("minecraft_version="):
                return line.split("=", 1)[1].strip()
    return "unknown"


def source_mtime(directory, inside=False):
    """Newest directory or file mtime in a src/main tree, skipping build outputs."""
    newest = 0
    try:
        with os.scandir(directory) as entries:
            for entry in entries:
                source = inside or (entry.name == "main" and directory.name == "src")
                if entry.is_dir(follow_symlinks=False):
                    if os.name == "nt" and entry.stat(follow_symlinks=False).st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                        continue
                    if inside or not (entry.name.startswith(".") or entry.name in ("build", "out", "target", "node_modules")):
                        newest = max(newest, source_mtime(Path(entry.path), source))
                if source:
                    newest = max(newest, entry.stat(follow_symlinks=False).st_mtime_ns)
    except FileNotFoundError:
        pass
    return newest


class App:
    def __init__(self, engine: Engine, assets: Assets, host: str, port: int):
        self.engine, self.assets = engine, assets
        self.sources = AssetSources(assets, engine.cfg, engine.broadcast)
        self.local_tasks = LocalTasks(engine)
        self.local_tasks.start()
        self.updater = Updater(engine.base, engine)
        self.mechanics_lock = threading.Lock()
        self.mechanics_checked = float("-inf")
        self.mechanics_cache = (None, None)
        self.hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        self.origins = {f"http://{h}" for h in self.hosts}

    def mechanics(self, assets=None):
        import mechanics
        import mcdata
        eng = self.engine
        assets = assets or self.sources.active
        if assets is None:
            raise ValueError("资源预览不可用")
        with self.mechanics_lock:
            if getattr(self, "mechanics_root", None) != assets.repo or time.monotonic() - self.mechanics_checked >= 2:
                self.mechanics_root = assets.repo
                self.mechanics_mtime = 0 if getattr(assets, "immutable", False) else source_mtime(assets.repo)
                self.mechanics_checked = time.monotonic()
            with eng.state_lock:
                roadmap = eng.load_roadmap()
                key = assets.repo, self.mechanics_mtime, roadmap["digest"]
                if key == self.mechanics_cache[0]:
                    return self.mechanics_cache[1]
                mods_for, _ = eng._matchers(roadmap)
            data = mechanics.extract(assets.repo, assets, mcdata.load_lang(assets.repo, assets))
            for kind, rows in data.items():
                if kind != "warnings":
                    for row in rows:
                        row["modules"] = mods_for([row.get("source", {}).get("path") or row.get("path")])
            self.mechanics_cache = key, data
            return data


def make_handler(app: App):
    eng, ast = app.engine, app.assets
    auth_ops = {
        "/api/auth/select": ("选择账号", eng.select_account, ("account",)),
        "/api/auth/login": ("登录 GitHub", eng.login, ()),
        "/api/auth/use-login": ("使用已登录账号", eng.use_login, ()),
        "/api/auth/check": ("检查仓库权限", eng.check_access, ()),
        "/api/auth/token": ("设置令牌", eng.set_token, ("token",)),
        "/api/identity": ("提交署名", eng.set_identity, ("name", "email")),
    }

    class Handler(BaseHTTPRequestHandler):
        server_version = "DevConsole/1"
        protocol_version = "HTTP/1.1"

        def log_message(self, *args):  # quiet
            pass

        # ---------------------------------------------------------------- helpers
        def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None, cache_control="no-store"):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            if code != 304:
                self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache_control)
            self.send_header("X-Content-Type-Options", "nosniff")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _json(self, obj, code: int = 200):
            self._send(code, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

        def _err(self, code: int, msg: str):
            self._json({"ok": False, "error": msg, "message": msg}, code)

        def _host_ok(self) -> bool:
            return self.headers.get("Host", "") in app.hosts

        def _body(self) -> dict:
            n = int(self.headers.get("Content-Length") or 0)
            if not 0 <= n <= MAX_BODY:
                raise ValueError("请求体过大")
            raw = self.rfile.read(n) if n else b"{}"
            data = json.loads(raw.decode("utf-8") or "{}")
            if not isinstance(data, dict):
                raise ValueError("请求体必须是 JSON 对象")
            return data

        # ---------------------------------------------------------------- GET
        def do_GET(self):
            if not self._host_ok():
                return self._err(403, "bad host")
            url = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(url.query).items()}
            try:
                if url.path == "/api/paths/match":
                    globs = parse_qs(url.query, keep_blank_values=True).get("glob", [])
                    return self._json(eng.paths_match(globs))
                if url.path.startswith("/api/"):
                    if url.path in PREVIEW_ROUTES:
                        if app.assets is None:
                            if url.path in ("/api/skins", "/api/paintings", "/api/entity-textures", "/api/models3d"):
                                return self._json([])
                            needs = {"/api/entities": "entitymodels", "/api/entity-model": "entitymodels",
                                     "/api/mechanics": "mechanics"}.get(url.path, "mcdata")
                            try:
                                __import__(needs)
                            except ModuleNotFoundError as exc:
                                if exc.name != needs:
                                    raise
                                return self._json({"ok": False, "error": "模块尚未就绪"}, 503)
                            return self._json({"ok": False, "error": "资源预览不可用"}, 412)
                        with app.sources.read() as view:
                            return self._api_get(url.path, q, view)
                    return self._api_get(url.path, q)
                return self._static(url.path)
            except (ValueError, LookupError) as e:
                return self._err(400 if isinstance(e, ValueError) else 404, str(e))
            except Exception as e:
                if client_disconnected(e):
                    return
                traceback.print_exc()
                return self._err(500, f"内部错误：{e}")

        do_HEAD = do_GET

        def _api_get(self, path: str, q: dict, ast=None):
            if path == "/api/local":
                return self._send(200, app.local_tasks.payload.encode(), "application/json; charset=utf-8")
            if path == "/api/local/preview":
                data, mime = app.local_tasks.preview(q)
                return self._image(data, mime, q.get("v"))
            if path in ("/api/review", "/api/review/diff"):
                return self._json(eng.review(q, diff=path.endswith("/diff")))
            if path == "/api/task/brief":
                with eng.op_lock:
                    return self._json(eng.task_brief(q))
            if path == "/api/task/comments":
                with eng.op_lock:
                    if eng.api is None:
                        return self._json({"ok": False, "error": "需要 GitHub 令牌"}, 412)
                    return self._json(eng.task_comments(q))
            if path == "/api/state":
                body = eng.state_json.encode("utf-8")
                return self._send(200, body, "application/json; charset=utf-8")
            if path == "/api/events":
                return self._sse()
            if path == "/api/health":
                return self._json({"ok": True, "version": eng.version, "instance": INSTANCE})
            if path == "/api/update":
                return self._json(app.updater.state)
            if path == "/api/auth":
                return self._json(eng.state["auth"] if eng.state else eng.auth())
            if path == "/api/diff":
                return self._json(eng.diff(q.get("path", ""), q.get("staged") == "1"))
            if path == "/api/commit":
                return self._json(eng.commit_detail(q.get("sha", "")))
            if path == "/api/push/preview":
                return self._json(eng.push_preview())
            if path == "/api/sources":
                return self._json(app.sources.list())
            if path == "/api/sources/texture":
                import skins
                data = skins.texture_bytes(ast, q.get("path", ""))
                return self._image(data, "image/png", q.get("v"))
            if path in ("/api/skins", "/api/paintings", "/api/entity-textures"):
                import skins
                loader = {"/api/skins": skins.skins, "/api/paintings": skins.paintings,
                          "/api/entity-textures": skins.entity_textures}[path]
                return self._json(ast.cached(path, loader, ast))
            if path in ("/api/models3d", "/api/models3d/model"):
                import bedrock
                if path.endswith("/model"):
                    key = q.get("path", "")
                    return self._json(ast.cached(("model3d", key), bedrock.model, ast, key))
                return self._json(ast.cached(path, bedrock.models, ast))
            if path == "/api/assets":
                return self._json(ast.index(*self._asset_context(ast)))
            if path in ("/api/graph", "/api/mechanics"):
                try:
                    data = eng.project_graph(max(0, int(q.get("limit", 80)))) if path == "/api/graph" else app.mechanics(ast)
                except ModuleNotFoundError as exc:
                    if exc.name not in ("graph", "mechanics", "mcdata"):
                        raise
                    return self._json({"ok": False, "error": "模块尚未就绪"}, 503)
                return self._json(data)
            if path in ("/api/lang", "/api/items", "/api/recipes", "/api/tabs", "/api/entities", "/api/entity-model"):
                return self._data(path[5:], q, ast)
            if path == "/api/model":
                return self._json(ast.resolve_model(q.get("id", "")))
            if path == "/api/blockstate":
                return self._json(ast.blockstate(q.get("id", "")))
            if path == "/api/texture":
                data, _ = ast.texture(q.get("id", ""))
                if data is None:
                    return self._err(404, "找不到材质")
                return self._image(data, "image/png", q.get("v"))
            if path == "/api/raw":
                return self._raw(q)
            return self._err(404, "未知接口")

        def _asset_context(self, ast):
            with eng.state_lock:
                changed = {c["path"] for c in (eng.local or {}).get("changes", [])}
                mods_for, _ = eng._matchers(eng.load_roadmap())
            return ast.changed_paths(changed), mods_for

        def _data(self, kind, q, ast):
            try:
                if kind in ("entities", "entity-model"):
                    import entitymodels
                    rows = entitymodels.list_entities(ast.repo, lambda tid: ast.texture(tid)[0] is not None)
                    if kind == "entity-model":
                        entity = next((e for e in rows if e["id"] == q.get("id")), None)
                        if entity is None:
                            raise LookupError("找不到实体")
                        return self._json(entitymodels.entity_model(ast.repo, entity))
                else:
                    import mcdata
                    lang = mcdata.load_lang(ast.repo, ast)
                    if kind == "lang":
                        return self._json(lang)
                    if kind == "tabs":
                        return self._json(mcdata.list_tabs(ast.repo, ast, lang))
                    loader = mcdata.list_items if kind == "items" else mcdata.list_recipes
                    rows = loader(ast.repo, ast, lang)
            except ModuleNotFoundError as exc:
                if exc.name not in ("entitymodels", "mcdata"):
                    raise
                return self._json({"ok": False, "error": "模块尚未就绪"}, 503)

            changed, mods_for = self._asset_context(ast)
            if kind == "recipes":
                for row in rows:
                    row.update(modules=mods_for([row["path"]]), changed=row["path"] in changed)
            else:
                group, key, ext = ("items", "id", ".json") if kind == "items" else ("textures", "texture", ".png")
                modules = {a["path"]: a["modules"] for a in ast.index(changed, mods_for)[group]}
                # A deleted asset can still be referenced by a recipe, tab or entity.
                for path in changed - modules.keys():
                    if f"/{group}/" in path and path.endswith(ext):
                        modules[path] = mods_for([path])
                roots = [r.relative_to(ast.repo).as_posix() for r in ast.roots()]
                for row in rows:
                    ns, _, name = (row.get(key) or "").partition(":")
                    paths = [f"{root}/{ns}/{group}/{name}{ext}" for root in roots]
                    row.update(modules=list(dict.fromkeys(m for p in paths for m in modules.get(p, ()))),
                               changed=not changed.isdisjoint(paths))
            return self._json(rows)

        def _image(self, data, ctype, version):
            digest = hashlib.blake2s(data, digest_size=8).hexdigest()
            etag = f'"{digest}"'
            cache = "private, max-age=31536000, immutable" if version == digest else "no-store"
            tags = self.headers.get("If-None-Match", "").split(",")
            if any(tag.strip().removeprefix("W/") in (etag, "*") for tag in tags):
                return self._send(304, b"", ctype, {"ETag": etag}, cache)
            return self._send(200, data, ctype, {"ETag": etag}, cache)

        def _raw(self, q):
            ref, version = q.get("ref", "work"), q.get("v")
            sp = safe_repo_path(eng.repo, q.get("path", ""))
            if sp is None:
                raise ValueError("非法路径")
            ctype = TYPES.get(Path(sp).suffix.lower(), "application/octet-stream")
            if ref == "work":
                f = eng.repo / sp
                if not f.is_file():
                    raise LookupError("文件不存在")
                data = f.read_bytes()
            else:
                rev = {"head": "HEAD", "index": "", "remote": f"{eng.remote}/{eng.default_branch}"}.get(ref)
                if ref in ("review-base", "review-head"):
                    _, base, head, _ = eng.review_refs(q)
                    rev = base if ref == "review-base" else head
                elif rev is None:
                    raise ValueError("未知的文件版本")
                r = eng.git.run(["--literal-pathspecs", "cat-file", "blob", f"{rev}:{sp}"], binary=True)
                if not r.ok:
                    raise LookupError(f"{ref} 中没有这个文件")
                data = r.out
            if ctype.startswith("image/"):
                return self._image(data, ctype, version)
            if ctype.startswith("text/") or ctype == "application/json":
                ctype += "; charset=utf-8"
            return self._send(200, data, ctype)

        def _static(self, path: str):
            rel = path.lstrip("/") or "index.html"
            target = (STATIC / rel).resolve()
            try:
                target.relative_to(STATIC.resolve())
            except ValueError:
                return self._err(403, "forbidden")
            if target.is_dir():
                target = target / "index.html"
            if not target.is_file():
                if rel == "index.html":
                    msg = "<meta charset=utf-8><body style='font:14px sans-serif;background:#1e1e1e;color:#ccc'>" \
                          "<h3>DevConsole 后端已启动</h3><p>前端文件（static/）还没有生成。</p>" \
                          "<p><a style='color:#4fc1ff' href='/api/state'>/api/state</a></p>"
                    return self._send(200, msg.encode("utf-8"), "text/html; charset=utf-8")
                return self._err(404, "not found")
            ctype = TYPES.get(target.suffix.lower()) or mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype in ("application/json", "image/svg+xml"):
                ctype += "; charset=utf-8"
            data = target.read_bytes()
            if target == STATIC / "index.html":
                meta = f'<meta name="devconsole-session" content="{SESSION_SECRET}">'.encode()
                data = data.replace(b"<head>", b"<head>\n" + meta, 1)
            return self._send(200, data, ctype)

        def _sse(self):
            with app.local_tasks.lock, eng.state_lock:
                q = eng.subscribe()
                initial = eng.state_json
                initial_local = app.local_tasks.payload
                initial_update = json.dumps(app.updater.state, ensure_ascii=False)
            with SSE_STATE.lock:
                SSE_STATE.count += 1
                SSE_STATE.seen = True
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "keep-alive")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers()
            self.close_connection = True

            def write(event: str, data: str):
                self.wfile.write(f"event: {event}\ndata: {data}\n\n".encode("utf-8"))
                self.wfile.flush()
            try:
                self.wfile.write(b"retry: 2000\n\n")
                # Both extension events precede logs. Slice U requires update in the second slot.
                for event, data in (("snapshot", initial), ("update", initial_update), ("local", initial_local)):
                    write(event, data)
                for entry in list(eng.logs)[-50:]:
                    write("log", json.dumps(entry, ensure_ascii=False))
                idle = 0
                while not eng.stop.is_set():
                    try:
                        item = q.get(timeout=1)
                        if item is None:
                            return
                        event, data = item
                        idle = 0
                    except queue.Empty:
                        if peer_closed(self.connection):
                            return
                        idle += 1
                        if idle >= 15:
                            idle = 0
                            self.wfile.write(b": ping\n\n")
                            self.wfile.flush()
                        continue
                    write(event, data)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                pass
            finally:
                eng.unsubscribe(q)
                with SSE_STATE.lock:
                    SSE_STATE.count -= 1
                    SSE_STATE.zero_since = time.monotonic()

        # ---------------------------------------------------------------- POST
        def do_POST(self):
            if not self._host_ok():
                return self._err(403, "bad host")
            path = urlparse(self.path).path
            if path.startswith("/api/") and not hmac.compare_digest(
                    self.headers.get("X-DevConsole-Session", "").encode(), SESSION_SECRET.encode()):
                return self._err(403, "需要从控制台界面操作")
            origin = self.headers.get("Origin")
            if origin and origin not in app.origins:
                return self._err(403, "跨站请求被拒绝")
            if self.headers.get_content_type() != "application/json":
                return self._err(415, "需要 application/json")
            try:
                body = self._body()
                if path == "/api/sources/select":
                    return self._json(app.sources.select(body.get("id")))
                action = path.rsplit("/", 1)[-1]
                if path in ("/api/update/check", "/api/update/apply", "/api/update/skip"):
                    with eng.op_lock:
                        result = eng.run_op("update", "控制台更新", lambda: app.updater.operate(action, body.get("sha")))
                        try:
                            return self._json(result)
                        finally:
                            if action == "apply" and result["ok"]:
                                request_restart("update")
                kind = path.split("/")[-2] if "/" in path else ""
                hierarchy = kind in ("group", "module") and action in ("new", "edit", "delete", "undelete")
                task = kind == "task" and action in (
                    "new", "comment", "claim", "unclaim", "submit", "reject", "approve", "meta", *REQUIREMENT_ACTIONS)
                if path == f"/api/{kind}/{action}" and (hierarchy or task):
                    with eng.op_lock:
                        if eng.api is None:
                            return self._json({"ok": False, "error": "需要 GitHub 令牌"}, 412)
                        if hierarchy:
                            return self._json(eng.structure_op(kind, action, body))
                        return self._json(eng.workflow_op(action, body))
                if path in ("/api/local/approve", "/api/local/reject", "/api/local/publish"):
                    result, code = app.local_tasks.action(action, body)
                    return self._json(result, code)
                if path in auth_ops:
                    title, handler, fields = auth_ops[path]
                    try:
                        args = [body[field] for field in fields]
                    except KeyError as e:
                        return self._err(400, f"缺少 {e.args[0]}")
                    with eng.op_lock:
                        result = eng.run_op(path.rsplit("/", 1)[1], title, lambda: handler(*args))
                    return self._json(result)
                if path == "/api/fetch":
                    return self._json(eng.op_fetch())
                if path == "/api/pull":
                    return self._json(eng.op_pull())
                if path in ("/api/stage", "/api/unstage"):
                    return self._json(eng.op_stage(body.get("paths"), path == "/api/stage"))
                if path == "/api/commit":
                    return self._json(eng.op_commit(body.get("message", ""), body.get("agent")))
                if path == "/api/push":
                    return self._json(eng.op_push(body.get("expectHead"), body.get("expectBranch")))
                if path == "/api/branch/push":
                    return self._json(eng.op_branch_push(body.get("branch"), body.get("sha")))
                if path == "/api/vanilla/download":
                    if ast is None:
                        return self._json({"ok": False, "error": "资源预览不可用"}, 412)
                    return self._json(eng.run_op("vanilla", "下载原版资源", ast.download_vanilla))
                return self._err(404, "未知接口")
            except ValueError as e:
                return self._err(400, str(e))
            except Exception as e:
                if client_disconnected(e):
                    return
                traceback.print_exc()
                return self._err(500, f"内部错误：{e}")

    return Handler


def bootstrap(repo, url, user, token, proxy_setting="auto"):
    if (repo / ".git").exists():
        return
    if url and not repo.exists() and sys.stdin and sys.stdin.isatty():
        try:
            answer = input(f"找不到仓库 {repo}，是否从 {url} 克隆到这里？[Y/n]").strip().lower()
        except EOFError:  # Windows NUL can report isatty() even when there is no input.
            answer = "n"
        if answer in ("", "y", "yes"):
            result = Git(Path.cwd(), token, user, resolve_proxy(proxy_setting)).run(
                ["clone", "--", url, str(repo)], timeout=600)
            if not result.ok:
                print(result.err, file=sys.stderr)
                raise SystemExit(result.code)
            return
    print(f'找不到仓库 {repo}，请设置 local.json 的 repoPath，或运行 git clone "{url or "<repoUrl>"}" "{repo}"。', file=sys.stderr)
    raise SystemExit(2)


def main() -> None:
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding="utf-8", errors="replace")
        except AttributeError:
            pass
    ap = argparse.ArgumentParser(description="RegionMemes DevConsole")
    ap.add_argument("--config", default=str(BASE / "config.json"))
    ap.add_argument("--repo")
    ap.add_argument("--port", type=int)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--stay", action="store_true", help="关闭浏览器后继续运行")
    args = ap.parse_args()
    cfg = load_config(Path(args.config), BASE)
    startup = cfg.copy()
    if args.repo:
        cfg["repoPath"] = str(Path(args.repo).resolve())
    port = args.port or cfg.get("port", 8765)
    host = "127.0.0.1"
    token, source = load_token(BASE, cfg)
    bootstrap((BASE / cfg.get("repoPath", "../RegionMemes")).resolve(), cfg.get("repoUrl"),
              cfg.get("gitCredentialUser"), token, cfg.get("proxy", "auto"))
    engine = Engine(BASE, cfg, token, source)
    assets = Assets(engine.repo, BASE, engine.git, mc_version(engine.repo), engine.log, cfg.get("vanillaJar"))
    engine.start()
    try:
        app = App(engine, assets, host, port)
        httpd = ConsoleHTTPServer((host, port), make_handler(app))
    except OSError as e:
        sys.exit(f"端口 {port} 无法监听（{e}）。是不是已经开了一个控制台？可以用 --port 换一个端口。")
    httpd.daemon_threads = True
    global _restart_server
    _restart_server = httpd, engine
    app.updater.start()
    watch_config(Path(args.config), BASE, startup, engine, request_restart)
    url = f"http://{host}:{port}/"
    print(f"DevConsole 已启动：{url}  （Ctrl+C 退出）", flush=True)
    if not args.stay:
        print(f"关闭浏览器页面约 {AUTO_EXIT_SECONDS} 秒后控制台自动退出（加 --stay 可保持运行）", flush=True)
        watch_browser(httpd, engine)
    if not args.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        engine.stop.set()
        httpd.server_close()
    if RESTARTING.is_set():
        argv = sys.argv.copy()
        if "--no-browser" not in argv:
            argv.append("--no-browser")
        subprocess.Popen([sys.executable, *argv])


def request_restart(reason):
    """Notify clients and let the serving thread close the socket and relaunch."""
    with _restart_lock:
        if RESTARTING.is_set():
            return
        httpd, engine = _restart_server
        RESTARTING.set()
        engine.broadcast("restart", json.dumps({"reason": reason}, ensure_ascii=False))
        threading.Thread(target=httpd.shutdown, daemon=True, name="restart").start()


if __name__ == "__main__":
    main()

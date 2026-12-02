"""Incremental local work journal and its read-only projection onto the module tree."""
import collections
import getpass
import json
import os
import re
import threading
from pathlib import Path

from ghapi import APIError
from gitio import now_iso


EVENTS = dict(started="doing", finished="review", reviewed="review", merged="done", pushed="done", failed="failed")
STATUSES = {"todo", "doing", "review", "done", "failed"}
FIELDS = "title lane agent owner requestedBy source branch worktree summary parent module roadmapTask priority type".split()
IMAGES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp"}


def status_dir(engine):
    if configured := engine.cfg.get("statusDir"):
        return (engine.base / configured).resolve()
    for start in (engine.repo, engine.base):
        for base in (start, *start.parents[:3]):
            candidate = base / "_pm" / "status"
            if candidate.is_dir():
                return candidate


def signature(stat):
    return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns


def file_signature(path):
    try:
        return signature(path.stat())
    except FileNotFoundError:
        return None


def pending_decisions(markdown):
    decisions = []
    question = None
    for line in markdown.expandtabs().splitlines():
        if not line.strip():
            continue
        indent = len(line) - len(line.lstrip())
        content = line.strip().replace("**", "")
        checkbox = re.match(r"[-*+]\s+\[([ xX])\]\s*(.+)", content)
        if question and indent > level:
            if bullet := re.match(r"[-*+]\s+(?:\[[ xX]\]\s*)?(.+)", content):
                question["options"].append(bullet[1])
        elif checkbox:
            question = None
            if checkbox[1] == " ":
                level = indent
                question = dict(id=f"pending-{len(decisions) + 1}", question=checkbox[2], options=[])
                decisions.append(question)
        else:
            question = None
    return decisions


class Journal:
    def __init__(self):
        self.rows = {}
        self.bad = 0
        self.sig = None
        self.partial = b""
        self.head = b""
        self.tail = b""

    def refresh(self, path):
        sig = file_signature(path)
        if sig == self.sig:
            return False
        if sig is None:
            self.__init__()
            return True
        with path.open("rb") as stream:
            sig = signature(os.fstat(stream.fileno()))
            offset = self.sig[2] if self.sig else 0
            append = self.sig and self.sig[:2] == sig[:2] and sig[2] > offset
            if append:
                prefix = stream.read(len(self.head))
                stream.seek(offset - len(self.tail))
                append = stream.read(len(self.tail)) == self.tail and prefix == self.head
            if not append:
                self.__init__()
                offset = 0
                stream.seek(0)
            data = stream.read(sig[2] - offset)
        self.head += data[:128 - len(self.head)]
        self.tail = (self.tail + data[-128:])[-128:]
        complete = (self.partial + data).split(b"\n")
        self.partial = complete.pop()
        for line in complete:
            self.merge(line)
        self.sig = sig
        return True

    def merge(self, line):
        try:
            entry = json.loads(line.decode("utf-8-sig"))
        except (ValueError, RecursionError):
            entry = None
        key = (entry.get("id") or entry.get("task")) if isinstance(entry, dict) else None
        if not isinstance(key, str) or not key.strip():
            self.bad += 1
            return
        row = self.rows.get(key)
        if row is None:
            row = dict.fromkeys(FIELDS)
            row.update(id=key, title=key, status="todo", issue=None, updatedAt=None, history=[], previews=[], links=[])
            self.rows[key] = row
        for field in FIELDS:
            if isinstance(entry.get(field), str):
                row[field] = entry[field]
        status = entry.get("status") or EVENTS.get(str(entry.get("event")))
        if isinstance(status, str) and status in STATUSES:
            row["status"] = status
        if isinstance(entry.get("ts"), str):
            row["updatedAt"] = entry["ts"]
        if isinstance(entry.get("issue"), int):
            row["issue"] = entry["issue"]
        previews = entry.get("previews") or [entry.get("preview")]
        for field, values in (("previews", previews), ("links", entry.get("links"))):
            if isinstance(values, list) and (strings := [v for v in values if isinstance(v, str) and v]):
                row[field] = strings
        history = {k: entry[k] if isinstance(entry.get(k), str) else None for k in ("ts", "summary", "agent", "by")}
        row["history"].append(dict(history, status=row["status"]))


def module_index(modules):
    module_ids = {m["id"] for m in modules}
    requirements = set()
    markers = {}
    for module in modules:
        for task in module.get("tasks", []):
            key = f"{module['id']}/{task['id']}"
            requirements.add(key)
            if task.get("localId"):
                markers[task["localId"]] = key
    return module_ids, requirements, markers


def project(rows, mapping, index):
    module_ids, requirements, markers = index
    children = collections.defaultdict(list)
    resolved = {}
    attachments = {}
    for key, row in rows.items():
        children[row["parent"]].append(key)
        mapped = mapping.get(key)
        refs = [r for r in (row["roadmapTask"], mapped) if isinstance(r, str)]
        attachments[key] = next((r for r in refs if r in requirements), markers.get(key))
        candidates = [row["module"], *(r.partition("/")[0] for r in refs)]
        if mid := next((m for m in candidates if m in module_ids), None):
            resolved[key] = mid

    items = []
    for key, row in rows.items():
        parent, chain = key, set()
        while parent in rows and parent not in resolved and parent not in chain:
            chain.add(parent)
            parent = rows[parent]["parent"]
        for child in chain:
            resolved[child] = resolved.get(parent, "_ai")
        item = dict(row, previews=len(row["previews"]), module=resolved[key], children=children[key],
                    attachTo=attachments[key])
        del item["roadmapTask"]
        items.append(item)
    return items


class LocalTasks:
    def __init__(self, engine):
        self.engine = engine
        self.directory = status_dir(engine)
        self.lock = threading.RLock()
        self.journal = Journal()
        self.files = {}
        self.version = None
        self.index = None
        self.payload = ""
        self.refresh()

    def start(self):
        if self.directory:
            threading.Thread(target=self.engine._loop, args=("localtasks", 1, self.refresh, None),
                             daemon=True, name="localtasks").start()

    def auxiliary(self, name, default):
        path = self.directory / name
        sig = file_signature(path)
        cached = self.files.get(name)
        if cached and cached[0] == sig:
            return cached[1], False
        value = default
        if sig:
            try:
                raw = path.read_text("utf-8-sig")
                parsed = pending_decisions(raw) if name.endswith(".md") else json.loads(raw)
                if isinstance(parsed, type(default)) or name == "lanes.json":
                    value = parsed
            except (ValueError, RecursionError):
                pass
        self.files[name] = sig, value
        return value, True

    def refresh(self):
        with self.lock:
            changed = False
            mapping, decisions, lanes = {}, [], {}
            if self.directory:
                changed = self.journal.refresh(self.directory / "tasks.jsonl")
                mapping, a = self.auxiliary("roadmap_map.json", {})
                decisions, b = self.auxiliary("decisions.json", [])
                lanes, c = self.auxiliary("lanes.json", {})
                if self.files["decisions.json"][0] is None:
                    decisions, d = self.auxiliary("../USER_PENDING.md", [])
                    b |= d
                changed |= a or b or c
            with self.engine.state_lock:
                version = self.engine.version
                modules = (self.engine.state or {}).get("modules", [])
            if changed or self.version != version or not self.payload:
                index = module_index(modules)
                self.version = version
                if not changed and index == self.index:
                    return
                self.index = index
                items = project(self.journal.rows, mapping, index)
                data = dict(enabled=bool(self.directory), statusDir=str(self.directory) if self.directory else None,
                            badLines=self.journal.bad, updatedAt=now_iso(), items=items, decisions=decisions, lanes=lanes)
                self.payload = json.dumps(data, separators=(",", ":"))
                self.engine.broadcast("local", self.payload)

    def preview(self, query):
        with self.lock:
            index = int(query.get("i", 0))
            row = self.journal.rows.get(query.get("id"))
            if not row or not 0 <= index < len(row["previews"]):
                raise LookupError("找不到预览")
            path = (self.directory.parent.parent / row["previews"][index]).resolve()
            mime = IMAGES.get(path.suffix.lower())
            if not mime or not path.is_file():
                raise LookupError("找不到预览")
        return path.read_bytes(), mime

    def action(self, action, body):
        eng = self.engine
        with eng.op_lock, self.lock:
            self.refresh()
            key = body.get("id")
            row = self.journal.rows.get(key) if isinstance(key, str) else None
            if row is None:
                raise ValueError("找不到本地任务")
            if self.journal.partial:
                return {"ok": False, "error": "任务文件末行尚未写完"}, 409
            if action == "publish" and not eng.api:
                return {"ok": False, "error": "需要 GitHub 令牌"}, 412
            actor = eng.task_actor() if eng.api else eng.git.credentials[0] or eng.token_info.get("login") or getpass.getuser()
            update = dict(id=key, by=actor, ts=now_iso())
            if action == "publish":
                mid = body.get("moduleId")
                if mid in (None, "_ai", "_uncategorized") or not any(
                        m["id"] == mid for m in (eng.state or {}).get("modules", [])):
                    raise ValueError("请选择模块")
                if row["issue"]:
                    return {"ok": True, "issue": row["issue"]}, 200
                fields = dict(moduleId=mid, title=row["title"], description=row["summary"] or "")
                # Recover a previous create if the journal append failed.
                marker = f"<!-- devconsole:local {key} -->"
                with eng.state_lock:
                    number = next((i["number"] for i in eng.api_data["issues"]
                                   if marker in (i.get("body") or "")), None)
                try:
                    update["issue"] = number or eng.workflow("new", fields, local_id=key)
                except APIError as exc:
                    return {"ok": False, "error": str(exc)}, exc.status or 502
                eng.api_wake.set()
            else:
                if row["status"] != "review":
                    raise ValueError("任务未处于待确认状态")
                update["status"] = "done" if action == "approve" else "doing"
                if action == "reject":
                    reason = body.get("reason")
                    if not isinstance(reason, str) or not reason.strip():
                        raise ValueError("请填写退回原因")
                    update["summary"] = "退回：" + reason.strip()
            with (self.directory / "tasks.jsonl").open("ab", buffering=0) as stream:
                stream.write((json.dumps(update, ensure_ascii=False) + "\n").encode("utf-8"))
            if action == "publish":
                eng.compose()
            self.refresh()
            return {"ok": True, **update}, 200

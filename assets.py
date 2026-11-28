"""Minecraft asset index + model resolver for the preview tabs.

Looks up assets in every `src/main/{resources,generated}/assets` root of the repo,
then in a vanilla client jar (if one is available), then in a small set of
built-in fallbacks for the most common vanilla parent models.
"""
from __future__ import annotations

import copy
import hashlib
import json
import os
import stat
import struct
import threading
import time
import urllib.request
import zipfile
from pathlib import Path
from urllib.parse import quote

SKIP_DIRS = {".git", "build", ".gradle", ".gradle-user-home", "run", "run-server", "node_modules",
             "out", "bin", ".idea", ".vscode", "logs"}
MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"

_BLOCK_DISPLAY = {
    "gui": {"rotation": [30, 225, 0], "translation": [0, 0, 0], "scale": [0.625, 0.625, 0.625]},
    "ground": {"rotation": [0, 0, 0], "translation": [0, 3, 0], "scale": [0.25, 0.25, 0.25]},
    "fixed": {"rotation": [0, 0, 0], "translation": [0, 0, 0], "scale": [0.5, 0.5, 0.5]},
    "thirdperson_righthand": {"rotation": [75, 45, 0], "translation": [0, 2.5, 0], "scale": [0.375, 0.375, 0.375]},
    "firstperson_righthand": {"rotation": [0, 45, 0], "translation": [0, 0, 0], "scale": [0.40, 0.40, 0.40]},
}
_ITEM_DISPLAY = {
    "ground": {"rotation": [0, 0, 0], "translation": [0, 2, 0], "scale": [0.5, 0.5, 0.5]},
    "head": {"rotation": [0, 180, 0], "translation": [0, 13, 7], "scale": [1, 1, 1]},
    "thirdperson_righthand": {"rotation": [0, 0, 0], "translation": [0, 3, 1], "scale": [0.55, 0.55, 0.55]},
    "firstperson_righthand": {"rotation": [0, -90, 25], "translation": [1.13, 3.2, 1.13], "scale": [0.68, 0.68, 0.68]},
    "fixed": {"rotation": [0, 180, 0], "translation": [0, 0, 0], "scale": [1, 1, 1]},
}


def _cube(tex: dict[str, str]) -> dict:
    faces = {f: {"texture": tex[f], "cullface": f} for f in ("down", "up", "north", "south", "west", "east")}
    return {"from": [0, 0, 0], "to": [16, 16, 16], "faces": faces}


BUILTIN = {
    "minecraft:block/block": {"gui_light": "side", "display": _BLOCK_DISPLAY},
    "minecraft:block/cube": {"parent": "block/block",
                             "elements": [_cube({f: f"#{f}" for f in ("down", "up", "north", "south", "west", "east")})]},
    "minecraft:block/cube_all": {"parent": "block/cube", "textures": {
        "particle": "#all", **{f: "#all" for f in ("down", "up", "north", "south", "west", "east")}}},
    "minecraft:block/cube_column": {"parent": "block/cube", "textures": {
        "particle": "#side", "down": "#end", "up": "#end", "north": "#side", "south": "#side",
        "west": "#side", "east": "#side"}},
    "minecraft:block/cube_bottom_top": {"parent": "block/cube", "textures": {
        "particle": "#side", "down": "#bottom", "up": "#top", "north": "#side", "south": "#side",
        "west": "#side", "east": "#side"}},
    "minecraft:block/orientable": {"parent": "block/cube", "textures": {
        "particle": "#front", "down": "#top", "up": "#top", "north": "#front", "south": "#side",
        "west": "#side", "east": "#side"}},
    "minecraft:block/cross": {"parent": "block/block", "ambientocclusion": False, "textures": {"particle": "#cross"},
                              "elements": [
        {"from": [0.8, 0, 8], "to": [15.2, 16, 8], "shade": False,
         "rotation": {"origin": [8, 8, 8], "axis": "y", "angle": 45, "rescale": True},
         "faces": {"north": {"uv": [0, 0, 16, 16], "texture": "#cross"},
                   "south": {"uv": [0, 0, 16, 16], "texture": "#cross"}}},
        {"from": [8, 0, 0.8], "to": [8, 16, 15.2], "shade": False,
         "rotation": {"origin": [8, 8, 8], "axis": "y", "angle": 45, "rescale": True},
         "faces": {"west": {"uv": [0, 0, 16, 16], "texture": "#cross"},
                   "east": {"uv": [0, 0, 16, 16], "texture": "#cross"}}}]},
    "minecraft:item/generated": {"parent": "builtin/generated", "gui_light": "front", "display": _ITEM_DISPLAY},
    "minecraft:item/handheld": {"parent": "item/generated", "display": {
        "thirdperson_righthand": {"rotation": [0, -90, 55], "translation": [0, 4, 0.5], "scale": [0.85, 0.85, 0.85]},
        "firstperson_righthand": {"rotation": [0, -90, 25], "translation": [1.13, 3.2, 1.13], "scale": [0.68, 0.68, 0.68]}}},
    "minecraft:item/template_spawn_egg": {"parent": "item/generated", "textures": {
        "layer0": "item/spawn_egg", "layer1": "item/spawn_egg_overlay"}},
}
TERMINAL = {"minecraft:builtin/generated", "minecraft:builtin/entity"}


def norm_id(ref: str, default_ns: str = "minecraft") -> str:
    ref = (ref or "").strip()
    ns, _, path = ref.rpartition(":")
    ns = ns or default_ns
    if (not ns.strip(". ") or any(c in ns for c in "/\\:") or ".." in path
            or "\\" in path or ":" in path or path.startswith("/")):
        raise ValueError("非法资源 ID")
    return f"{ns}:{path}"


def png_size(data: bytes) -> tuple[int, int]:
    if len(data) >= 24 and data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    return 0, 0


class Assets:
    def __init__(self, repo: Path, base: Path, git, mc_version: str, log, vanilla_jar: str | None = None):
        self.repo, self.base, self.git, self.version, self.log = repo, base, git, mc_version, log
        self._repo_path = repo.resolve()
        self._zip: zipfile.ZipFile | None = None
        self._zip_lock = threading.Lock()
        self._lock = threading.RLock()
        self._refresh_at = 0
        self._signature = None
        self._cache = {}
        self._members = {}
        self.vanilla_source: str | None = None
        candidates = [vanilla_jar] if vanilla_jar else []
        candidates += [str(base / ".cache" / f"vanilla-{mc_version}.jar")]
        if os.environ.get("APPDATA"):
            candidates.append(os.path.join(os.environ["APPDATA"], ".minecraft", "versions", mc_version, f"{mc_version}.jar"))
        self._candidates = candidates
        self._jar_stamps = self._jar_versions()
        for c in candidates:
            if c and os.path.isfile(c) and self._open_jar(c):
                break

    # ------------------------------------------------------------------ vanilla jar
    def _open_jar(self, path: str) -> bool:
        try:
            z = zipfile.ZipFile(path)
        except (OSError, zipfile.BadZipFile):
            return False
        if "assets/minecraft/models/block/cube.json" not in z.NameToInfo:
            z.close()
            return False
        with self._lock, self._zip_lock:
            if self._zip:
                self._zip.close()
            self._zip, self.vanilla_source = z, path
            self._members.clear()
            self._cache.clear()
            self._load_index(Path(path).absolute())
        return True

    def _load_index(self, jar: Path) -> None:
        # launcher layout: <mc>/versions/<ver>/<ver>.jar -> <mc>/assets/{indexes,objects}
        assets_dir = jar.parent.parent.parent / "assets"
        self._objs, self._index = assets_dir / "objects", {}
        try:
            idx_dir = assets_dir / "indexes"
            try:
                idx = json.loads(jar.with_suffix(".json").read_text("utf-8"))["assetIndex"]["id"]
                f = idx_dir / f"{idx}.json"
            except (OSError, KeyError, ValueError, TypeError):
                f = max(idx_dir.glob("*.json"), key=lambda p: p.stat().st_mtime)
            self._index = json.loads(f.read_text("utf-8")).get("objects", {})
        except (OSError, ValueError, IndexError):
            pass

    def _vanilla(self, member: str) -> bytes | None:
        try:
            return self._members[member]
        except KeyError:
            pass
        with self._zip_lock:
            if not self._zip:
                return None
            if member not in self._members:
                try:
                    data = self._zip.read(member)
                except KeyError:
                    h = self._index.get(member[7:], {}).get("hash") if member.startswith("assets/") else None
                    try:
                        data = (self._objs / h[:2] / h).read_bytes() if h else None
                    except OSError:
                        data = None
                self._members[member] = data
            return self._members[member]

    def download_vanilla(self) -> tuple[bool, str, str]:
        """Fetch the official client jar from Mojang (explicit user action only)."""
        def get_json(url):
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "devconsole"}), timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        manifest = get_json(MANIFEST)
        entry = next((v for v in manifest.get("versions", []) if v.get("id") == self.version), None)
        if not entry:
            return False, f"Mojang 版本清单里没有 {self.version}", ""
        client = get_json(entry["url"])["downloads"]["client"]
        dest = self.base / ".cache" / f"vanilla-{self.version}.jar"
        dest.parent.mkdir(exist_ok=True)
        part = dest.with_suffix(".part")
        h = hashlib.sha1()
        with urllib.request.urlopen(urllib.request.Request(client["url"], headers={"User-Agent": "devconsole"}),
                                    timeout=60) as r, open(part, "wb") as f:
            while chunk := r.read(1 << 20):
                h.update(chunk)
                f.write(chunk)
        if h.hexdigest() != client["sha1"]:
            part.unlink(missing_ok=True)
            return False, "下载的客户端 jar 校验失败（sha1 不一致）", ""
        os.replace(part, dest)
        if not self._open_jar(str(dest)):
            return False, "下载完成，但 jar 中没有找到原版资源", ""
        return True, f"已下载 Minecraft {self.version} 客户端（{client['size'] // (1 << 20)} MB），原版材质可用", str(dest)

    # ------------------------------------------------------------------ repo roots
    @staticmethod
    def _stamp(path):
        try:
            stat = path.stat()
            return stat.st_mtime_ns, stat.st_size
        except OSError:
            return None

    def _jar_versions(self):
        return {p: self._stamp(Path(p)) for p in self._candidates if p}

    def _refresh_jar(self):
        stamps = self._jar_versions()
        if stamps == self._jar_stamps:
            return
        self._jar_stamps = stamps
        for path, stamp in stamps.items():
            if stamp and self._open_jar(path):
                return
        with self._zip_lock:
            if self._zip:
                self._zip.close()
            self._zip = self.vanilla_source = None
            self._members.clear()
        self._cache.clear()

    def _refresh(self):
        if time.monotonic() < self._refresh_at:
            return
        with self._lock:
            if time.monotonic() < self._refresh_at:
                return
            roots, files, signature = [], {}, {}

            def scan(directory, root=None):
                if directory.parts[-1:] == ("assets",) and directory.parts[-3:-1] in (
                        ("main", "resources"), ("main", "generated")):
                    root = directory
                    roots.append(root)
                try:
                    entries = os.scandir(directory)
                except (FileNotFoundError, NotADirectoryError, PermissionError):
                    return
                with entries:
                    for entry in entries:
                        if entry.is_dir(follow_symlinks=False):
                            junction = os.name == "nt" and (
                                entry.stat(follow_symlinks=False).st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT)
                            if (root or entry.name not in SKIP_DIRS) and not junction:
                                scan(Path(entry.path), root)
                        elif root or entry.name.endswith((".json", ".java")) or entry.name == "README.md":
                            path = Path(entry.path)
                            if entry.is_symlink() and not path.resolve().is_relative_to((root or self.repo).resolve()):
                                continue
                            try:
                                info = entry.stat()
                            except FileNotFoundError:
                                continue
                            if not stat.S_ISREG(info.st_mode):
                                continue
                            signature[path] = info.st_mtime_ns, info.st_size
                            if root:
                                files[root, path.relative_to(root).as_posix()] = path
            scan(self.repo)
            roots.sort()
            if (roots, signature) != self._signature:
                self._roots = roots
                self._signature = roots, signature
                self._files = dict(sorted(files.items(), key=lambda item: (item[0][0], item[1])))
                self._paths = {}
                for (root, rel), path in self._files.items():
                    self._paths.setdefault(rel, (root, path))
                self._cache = {}
            self._refresh_jar()
            self._refresh_at = time.monotonic() + 1.8

    def cached(self, key, build, *args):
        with self._lock:
            self._refresh()
            cache = self._cache
            if key not in cache:
                cache[key] = build(*args)
            return cache[key]

    def roots(self) -> list[Path]:
        self._refresh()
        return list(self._roots)

    def _within_root(self, path, root):
        resolved = path.resolve()
        resolved.relative_to(root.resolve())
        resolved.relative_to(self._repo_path)
        return resolved

    def _find(self, rid: str, folder: str, ext: str) -> tuple[bytes | None, str, str | None]:
        """(bytes, source, repo-relative path) for an asset id."""
        ns, _, path = norm_id(rid).partition(":")
        rel = f"{ns}/{folder}/{path}{ext}"
        self._refresh()
        if match := self._paths.get(rel):
            root, f = match
            # Recheck containment before opening a path that may have been replaced.
            resolved = self._within_root(f, root)
            try:
                return resolved.read_bytes(), "repo", f.relative_to(self.repo).as_posix()
            except FileNotFoundError:
                pass
        data = self._vanilla(f"assets/{rel}")
        return (data, "vanilla", None) if data is not None else (None, "missing", None)

    def texture(self, tid: str) -> tuple[bytes | None, str]:
        data, source, _ = self.cached(("png", tid), self._find, tid, "textures", ".png")
        return data, source

    # ------------------------------------------------------------------ models
    def _model_json(self, mid: str) -> tuple[dict | None, str]:
        return self.cached(("model-json", mid), self._read_model, mid)

    def _read_model(self, mid):
        data, source, _ = self._find(mid, "models", ".json")
        if data is not None:
            try:
                return json.loads(data.decode("utf-8")), source
            except ValueError:
                return None, "invalid"
        if mid in BUILTIN:
            return copy.deepcopy(BUILTIN[mid]), "builtin"
        return None, "missing"

    def resolve_model(self, model_id: str) -> dict:
        mid = norm_id(model_id)
        return self.cached(("model", mid), self._resolve, mid)

    def _resolve(self, model_id):
        cur = norm_id(model_id)
        chain, sources, textures, display, missing = [], {}, {}, {}, []
        elements, gui_light, ao, kind = None, None, None, "empty"
        for _ in range(24):
            if cur in TERMINAL:
                chain.append(cur)
                if cur.endswith("generated"):
                    kind = "generated"
                break
            data, source = self._model_json(cur)
            if data is None:
                missing.append(cur)
                break
            chain.append(cur)
            sources[cur] = source
            for k, v in (data.get("textures") or {}).items():
                textures.setdefault(k, v)
            if elements is None and isinstance(data.get("elements"), list):
                elements = data["elements"]
            for k, v in (data.get("display") or {}).items():
                display.setdefault(k, v)
            gui_light = gui_light or data.get("gui_light")
            if ao is None and "ambientocclusion" in data:
                ao = bool(data["ambientocclusion"])
            if not data.get("parent"):
                break
            cur = norm_id(data["parent"])
        if elements:
            kind = "elements"

        def res(ref, depth=0):
            if not isinstance(ref, str) or depth > 16:
                return None
            if ref.startswith("#"):
                return res(textures.get(ref[1:]), depth + 1)
            return norm_id(ref)

        out_elements = []
        used = set()
        for el in elements or []:
            e = copy.deepcopy(el)
            for face in (e.get("faces") or {}).values():
                face["texture"] = res(face.get("texture"))
                if face["texture"]:
                    used.add(face["texture"])
            out_elements.append(e)
        layers = []
        if kind == "generated":
            i = 0
            while f"layer{i}" in textures:
                t = res(textures[f"layer{i}"])
                if t:
                    layers.append(t)
                    used.add(t)
                i += 1
        particle = res(textures.get("particle"))
        if particle:
            used.add(particle)
        tex_refs = {t: self.texture_ref(t) for t in sorted(used)}
        missing += [t for t, r in tex_refs.items() if r["source"] == "missing"]
        return {"id": norm_id(model_id), "chain": chain, "sources": sources, "kind": kind,
                "elements": out_elements, "layers": layers, "particle": particle, "textures": tex_refs,
                "display": display, "guiLight": gui_light or ("front" if kind == "generated" else "side"),
                "ambientOcclusion": True if ao is None else ao, "missing": missing}

    def texture_ref(self, tid: str) -> dict:
        return self.cached(("texture-ref", tid), self._texture_ref, tid)

    def _texture_ref(self, tid):
        data, source = self.texture(tid)
        w, h = png_size(data) if data else (0, 0)
        anim = None
        meta, _, _ = self._find(tid, "textures", ".png.mcmeta")
        if meta:
            try:
                a = json.loads(meta.decode("utf-8")).get("animation")
                if isinstance(a, dict):
                    frames = a.get("frames")
                    anim = {"frametime": a.get("frametime", 1), "interpolate": bool(a.get("interpolate")),
                            "frames": [f["index"] if isinstance(f, dict) else f for f in frames] if frames else None}
            except ValueError:
                pass
        url = None
        if data:
            url = f"/api/texture?id={quote(tid, safe=':/')}&v={hashlib.blake2s(data, digest_size=8).hexdigest()}"
        return {"id": tid, "url": url, "width": w, "height": h,
                "source": source, "animation": anim}

    def blockstate(self, bid: str) -> dict:
        data, source, path = self._find(bid, "blockstates", ".json")
        if data is None:
            raise LookupError(f"找不到方块状态 {bid}")
        return {"id": norm_id(bid), "path": path, "source": source,
                "variants": self._variants(json.loads(data.decode("utf-8")))}

    @staticmethod
    def _variants(bs: dict) -> list[dict]:
        def first_model(v):
            v = v[0] if isinstance(v, list) and v else v
            return norm_id(v["model"]) if isinstance(v, dict) and v.get("model") else None
        out = []
        if isinstance(bs.get("variants"), dict):
            for name, v in bs["variants"].items():
                m = first_model(v)
                out.append({"name": name or "默认", "models": [m] if m else []})
        elif isinstance(bs.get("multipart"), list):
            always = [first_model(p.get("apply")) for p in bs["multipart"] if not p.get("when")]
            always = [m for m in always if m]
            out.append({"name": "默认", "models": always})
            for p in bs["multipart"]:
                if p.get("when"):
                    m = first_model(p.get("apply"))
                    name = json.dumps(p["when"], ensure_ascii=False, separators=(",", "=")).strip("{}").replace('"', "")
                    if m:
                        out.append({"name": name, "models": always + [m]})
        return out

    # ------------------------------------------------------------------ index
    def index(self, changed: set[str], mods_for) -> dict:
        base = self.cached("asset-index", self._build_index)
        return {kind: [dict(row, changed=row["path"] in changed, modules=mods_for([row["path"]]))
                       for row in base[kind]] for kind in ("textures", "models", "items", "blockstates")} | {
            "vanilla": base["vanilla"]}

    def _build_index(self):
        textures, models, items, blockstates = [], [], [], []
        for (root, rel), f in self._files.items():
            parts = rel.split("/")
            if len(parts) < 3:
                continue
            ns, folder, *tail = parts
            sub = "/".join(tail)
            base = {"path": f.relative_to(self.repo).as_posix(), "namespace": ns}
            resolved = self._within_root(f, root)
            if folder == "textures" and f.suffix == ".png":
                tid = f"{ns}:{sub[:-4]}"
                try:
                    with resolved.open("rb") as stream:
                        w, h = png_size(stream.read(24))
                except FileNotFoundError:
                    continue
                cat = tail[0] if len(tail) > 1 and tail[0] in ("item", "block", "entity", "particle", "gui") else "other"
                textures.append({"id": tid, "category": cat, "width": w, "height": h,
                                 "animated": (root, rel + ".mcmeta") in self._files, **base})
            elif folder == "models" and f.suffix == ".json":
                data = _load(resolved)
                cat = "block" if tail[0] == "block" else "item"
                models.append({"id": f"{ns}:{sub[:-5]}", "category": cat,
                               "parent": norm_id(data["parent"]) if isinstance(data, dict) and data.get("parent") else None,
                               **base})
            elif folder == "items" and f.suffix == ".json":
                items.append({"id": f"{ns}:{sub[:-5]}", "model": _item_model(_load(resolved)), **base})
            elif folder == "blockstates" and f.suffix == ".json":
                data = _load(resolved)
                blockstates.append({"id": f"{ns}:{sub[:-5]}",
                                    "variants": self._variants(data) if isinstance(data, dict) else [], **base})
        used_by = {}
        for m in models:
            for tid in self.resolve_model(m["id"])["textures"]:
                used_by.setdefault(tid, []).append(m["id"])
        for t in textures:
            t["usedBy"] = sorted(set(used_by.get(t["id"], ())))
        return {"textures": textures, "models": models, "items": items, "blockstates": blockstates,
                "vanilla": {"available": self._zip is not None, "source": self.vanilla_source,
                            "version": self.version, "downloadable": self._zip is None}}


def _load(f: Path):
    try:
        return json.loads(f.read_text("utf-8"))
    except (OSError, ValueError):
        return None


def _item_model(data) -> str | None:
    """First plain model reference inside a 1.21.4+ item definition."""
    stack = [data]
    while stack:
        cur = stack.pop(0)
        if isinstance(cur, dict):
            if str(cur.get("type", "")).endswith("model") and isinstance(cur.get("model"), str):
                return norm_id(cur["model"])
            stack.extend(cur.values())
        elif isinstance(cur, list):
            stack.extend(cur)
    return None

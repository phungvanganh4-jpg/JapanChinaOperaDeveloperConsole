"""Index and normalize Bedrock geometry and Blockbench cube projects."""
import json
import math
from collections import defaultdict
from pathlib import PurePosixPath

from skins import textures

FACES = ("north", "south", "east", "west", "up", "down")


def model_paths(assets):
    return {p.relative_to(assets.repo).as_posix(): p for p in sorted(assets._signature[1])
            if p.name.endswith((".bbmodel", ".geo.json"))}


def models(assets):
    by_stem, by_namespace = defaultdict(list), defaultdict(list)
    for ns, name, file, root in textures(assets):
        rel = file.relative_to(assets.repo).as_posix()
        module = root.parent.parent.parent.parent
        record = (ns, PurePosixPath(name).parent.parts, rel, module)
        by_stem[file.stem].append(record)
        by_namespace[ns].append(record)
    rows = []
    for path, file in assets.cached("model-paths", model_paths, assets).items():
        kind = "geo" if path.endswith(".geo.json") else "bbmodel"
        name = file.name.removesuffix(".geo.json").removesuffix(".bbmodel")
        parts = file.relative_to(assets.repo).parts
        ns = parts[parts.index("assets")+1] if "assets" in parts[:-1] else None
        sub = parts[parts.index("geo")+1:-1] if "geo" in parts else parts[:-1]
        matches = [t for t in by_stem[name] if ns is None or t[0] == ns]
        def rank(record):
            _, parent, rel, module = record
            common = 0
            for a, b in zip(reversed(parent), reversed(sub)):
                if a != b:
                    break
                common += 1
            return -int(file.is_relative_to(module)), -common, rel
        matches.sort(key=rank)
        alternatives = matches or sorted(by_namespace.get(ns, ()), key=rank)
        rows.append(dict(path=path, name=name, kind=kind, texture=matches[0][2] if matches else None,
                         candidates=[t[2] for t in alternatives]))
    return rows


def _num(value):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError("Invalid geometry coordinate")
    return value


def _vec(value, length=3):
    if not isinstance(value, (list, tuple)) or len(value) != length:
        raise ValueError("Invalid geometry vector")
    return [_num(n) for n in value]


def _bone(name, parent=None, pivot=(0,0,0), rotation=(0,0,0), mirror=False):
    return dict(name=name, parent=parent, pivot=_vec(pivot), rotation=_vec(rotation), mirror=bool(mirror), cubes=[])


def _model(w, h, bones):
    if min(_num(w), _num(h)) <= 0:
        raise ValueError("Invalid texture dimensions")
    return dict(texW=w, texH=h, bones=bones)


def _geo(data):
    geometries = data.get("minecraft:geometry")
    if isinstance(geometries, list) and geometries:
        body = geometries[0]
        desc = body.get("description", {})
        w, h = desc.get("texture_width", 64), desc.get("texture_height", 64)
    else:
        body = next((v for k, v in data.items() if k.startswith("geometry.") and isinstance(v, dict)), None)
        if body is None:
            raise ValueError("No Bedrock geometry found")
        w, h = body.get("texturewidth", 64), body.get("textureheight", 64)
    bones = []
    for b in body.get("bones", []):
        bone = _bone(b["name"], b.get("parent"), b.get("pivot", [0]*3),
                     b.get("rotation", b.get("bind_pose_rotation", [0]*3)), b.get("mirror", False))
        for c in b.get("cubes", []):
            size = _vec(c["size"])
            uv = c.get("uv", [0,0])
            if isinstance(uv, dict):
                faces = {}
                for side, face in uv.items():
                    if side not in FACES:
                        continue
                    axis = size[2] if side in ("east", "west") else size[0]
                    height = size[2] if side in ("up", "down") else size[1]
                    faces[side] = dict(uv=_vec(face["uv"], 2), uv_size=_vec(face.get("uv_size", [axis,height]), 2))
                    if "uv_rotation" in face:
                        faces[side]["rotation"] = _num(face["uv_rotation"])
                uv = faces
            else:
                uv = _vec(uv, 2)
            bone["cubes"].append(dict(origin=_vec(c["origin"]), size=size, inflate=_num(c.get("inflate", b.get("inflate", 0))),
                                      pivot=_vec(c.get("pivot", [0]*3)), rotation=_vec(c.get("rotation", [0]*3)),
                                      mirror=bool(c.get("mirror", bone["mirror"])), uv=uv))
        bones.append(bone)
    return _model(w, h, bones)


def _blockbench(data):
    elements = {e["uuid"]: e for e in data.get("elements", []) if e.get("type", "cube") == "cube"}
    groups = {g["uuid"]: g for g in data.get("groups", [])}
    bones, names, seen = [], set(), set()

    def pivot(obj):
        x, y, z = _vec(obj.get("origin", [0]*3))
        return [-x, y, z]

    def rotation(obj):
        x, y, z = _vec(obj.get("rotation", [0]*3))
        return [-x, -y, z]

    def group(label, parent=None, obj=None):
        obj = obj or {}
        name = label
        serial = 1
        while name in names:
            serial += 1
            name = f"{label}_{serial}"
        names.add(name)
        bone = _bone(name, parent, pivot(obj), rotation(obj))
        bones.append(bone)
        return bone

    root = None
    def visit(node, parent=None):
        nonlocal root
        if isinstance(node, dict):
            obj = groups.get(node.get("uuid"), {}) | node
            if obj.get("export") is False:
                return
            bone = group(obj.get("name", "group"), parent and parent["name"], obj)
            for child in obj.get("children", []):
                visit(child, bone)
            return
        e = elements.get(node)
        if e is None or node in seen:
            return
        seen.add(node)
        if e.get("export") is False:
            return
        if parent is None:
            if root is None:
                root = group("root")
            parent = root
        origin = _vec(e["from"])
        size = [b-a for a, b in zip(origin, _vec(e["to"]))]
        origin[0] = -e["to"][0]
        if e.get("box_uv", data.get("meta", {}).get("box_uv", False)):
            uv = _vec(e.get("uv_offset", [0,0]), 2)
        else:
            uv = {}
            for side, face in e.get("faces", {}).items():
                if side not in FACES or ("texture" in face and face["texture"] is None):
                    continue
                u, v, u1, v1 = _vec(face["uv"], 4)
                if side in ("up", "down"):
                    u, v, u1, v1 = u1, v1, u, v
                uv[side] = dict(uv=[u,v], uv_size=[u1-u,v1-v])
                if "rotation" in face:
                    uv[side]["rotation"] = _num(face["rotation"])
                if isinstance(face.get("texture"), int):
                    uv[side]["texture"] = face["texture"]
        parent["cubes"].append(dict(origin=origin, size=size, uv=uv, mirror=bool(e.get("mirror_uv", False)),
                                    inflate=_num(e.get("inflate", 0)), pivot=pivot(e), rotation=rotation(e)))
    for node in data.get("outliner", []):
        visit(node)
    if not data.get("outliner"):
        for key in elements:
            visit(key)
    dimensions = data.get("resolution", {})
    model = _model(dimensions.get("width", 16), dimensions.get("height", 16), bones)
    embedded = []
    indices = {}
    for i, texture in enumerate(data.get("textures", [])):
        source = texture.get("source", "")
        if isinstance(source, str) and source.startswith(("data:image/png;base64,", "data:image/jpeg;base64,")):
            indices[i] = len(embedded)
            embedded.append(source)
    if embedded:
        model["textures"] = embedded
    for bone in bones:
        for cube in bone["cubes"]:
            if isinstance(cube["uv"], dict):
                for face in cube["uv"].values():
                    if "texture" in face:
                        idx = indices.get(face.pop("texture"))
                        if idx is not None:
                            face["texture"] = idx
    return model


def model(assets, path):
    file = assets.cached("model-paths", model_paths, assets).get(path)
    if file is None:
        raise LookupError("Unknown model path")
    try:
        data = json.loads(assets._within_root(file, assets.repo).read_bytes())
        return _blockbench(data) if path.endswith(".bbmodel") else _geo(data)
    except (KeyError, TypeError, AttributeError, RecursionError) as exc:
        raise ValueError("Invalid model structure") from exc


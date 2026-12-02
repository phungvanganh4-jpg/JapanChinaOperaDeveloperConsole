"""Player layouts, equipment, entity textures and painting variants."""
import json
import struct
import zlib
from collections import defaultdict
from pathlib import PurePosixPath

from assets import png_size


def textures(assets):
    rows = []
    for (root, relative), path in assets._files.items():
        ns, _, member = relative.partition("/")
        if member.startswith("textures/") and member.endswith(".png"):
            rows.append((ns, member[9:-4], path, root))
    return rows


def _header(assets, path, root):
    with assets._within_root(path, root).open("rb") as stream:
        return png_size(stream.read(24))


def entity_textures(assets):
    rows = []
    for _, name, path, root in textures(assets):
        if name.startswith("entity/"):
            w, h = _header(assets, path, root)
            rows.append(dict(path=path.relative_to(assets.repo).as_posix(), w=w, h=h))
    return rows


def _alpha(data):
    """Read alpha only, including palette transparency, sub-byte pixels and Adam7."""
    w, h, depth, color, comp, filtering, interlace = struct.unpack_from(">IIBBBBB", data, 16)
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[color]
    if (w, h) not in ((64, 32), (64, 64)) or comp or filtering or interlace > 1 or depth not in (1, 2, 4, 8, 16):
        raise ValueError("Unsupported PNG")
    compressed, transparency = bytearray(), b""
    pos = 8
    while pos + 12 <= len(data):
        length = int.from_bytes(data[pos:pos+4], "big")
        kind = data[pos+4:pos+8]
        chunk = data[pos+8:pos+8+length]
        if len(chunk) != length:
            raise ValueError("Truncated PNG")
        if kind == b"IDAT":
            compressed.extend(chunk)
        elif kind == b"tRNS":
            transparency = chunk
        pos += 12 + length
    samples = zlib.decompressobj().decompress(compressed, 1 + h*(w*8+8))
    transparent = tuple(x[0] for x in struct.iter_unpack(">H", transparency)) if color in (0, 2) else ()
    pixels = [bytearray(w) for _ in range(h)]
    passes = ((0,0,8,8),(4,0,8,8),(0,4,4,8),(2,0,4,4),(0,2,2,4),(1,0,2,2),(0,1,1,2))
    pos = 0
    stride = max(1, (channels * depth + 7)//8)
    for x0, y0, dx, dy in passes if interlace else ((0,0,1,1),):
        xs = range(x0, w, dx)
        count = (len(xs)*channels*depth + 7)//8
        prior = bytearray(count)
        for y in range(y0, h, dy):
            mode = samples[pos]
            row = bytearray(samples[pos+1:pos+1+count])
            pos += count + 1
            if len(row) != count or mode > 4:
                raise ValueError("Invalid PNG scanline")
            if mode:
                for i in range(count):
                    a = row[i-stride] if i >= stride else 0
                    b = prior[i]
                    if mode == 1:
                        pred = a
                    elif mode == 2:
                        pred = b
                    elif mode == 3:
                        pred = (a+b)//2
                    else:
                        c = prior[i-stride] if i >= stride else 0
                        p = a+b-c
                        da, db, dc = abs(p-a), abs(p-b), abs(p-c)
                        pred = a if da <= db and da <= dc else b if db <= dc else c
                    row[i] = (row[i] + pred) & 255
            for j, x in enumerate(xs):
                i = j*stride
                if color in (4, 6):
                    alpha = row[i + stride - depth//8]
                    if depth == 16 and not alpha and row[i + stride - 1]:
                        alpha = 1
                elif color == 3 or transparent:
                    if depth < 8:
                        value = ((row[j*depth//8] >> (8-depth-j*depth%8)) & ((1 << depth)-1),)
                    else:
                        value = tuple(int.from_bytes(row[k:k+depth//8], "big") for k in range(i,i+stride,depth//8))
                    if color == 3:
                        alpha = transparency[value[0]] if value[0] < len(transparency) else 255
                    else:
                        alpha = 0 if value == transparent else 255
                else:
                    alpha = 255
                pixels[y][x] = alpha
            prior = row
    return pixels


def _data(assets):
    for path in sorted(assets._signature[1]):
        parts = path.relative_to(assets.repo).parts
        if "data" in parts and path.suffix == ".json":
            try:
                data = json.loads(assets._within_root(path, assets.repo).read_bytes())
            except (OSError, ValueError, RecursionError):
                continue
            yield path, data


def _strings(node):
    pending = [node]
    while pending:
        value = pending.pop()
        if isinstance(value, dict):
            pending.extend(value.values())
        elif isinstance(value, list):
            pending.extend(value)
        elif isinstance(value, str):
            yield value


def _references(assets):
    result = defaultdict(list)
    for path, data in _data(assets):
        ids = set()
        for value in _strings(data):
            ns, sep, name = value.partition(":")
            name = name.removeprefix("textures/").removesuffix(".png")
            if sep and name.startswith("entity/"):
                ids.add(f"{ns}:{name}")
        if ids:
            fields = {k: v for k, v in data.items() if not isinstance(v, (list, dict))} if isinstance(data, dict) else {}
            ref = dict(file=path.relative_to(assets.repo).as_posix(), name=path.stem, fields=fields)
            for rid in ids:
                result[rid].append(ref)
    return result


def _has_overlay(alpha, slim):
    def box(u, v, w, h, d):
        return (any(any(row[u+d:u+d+2*w]) for row in alpha[v:v+d]) or
                any(any(row[u:u+2*(d+w)]) for row in alpha[v+d:v+d+h]))
    if box(32, 0, 8, 8, 8):
        return True
    if len(alpha) == 32:
        return False
    arm = 3 if slim else 4
    return any(box(*rect) for rect in ((16,32,8,12,4), (0,32,4,12,4), (0,48,4,12,4),
                                       (40,32,arm,12,4), (48,48,arm,12,4)))


def skins(assets):
    refs = _references(assets)
    groups = {}
    for ns, name, path, root in textures(assets):
        if not name.startswith("entity/"):
            continue
        w, h = _header(assets, path, root)
        equipment = name.startswith("entity/equipment/")
        rid = f"{ns}:{name}"
        links = refs.get(rid, [])
        slim = overlay = False
        if not equipment:
            if (w, h) not in ((64, 64), (64, 32)):
                continue
            try:
                alpha = _alpha(assets._within_root(path, root).read_bytes())
            except (ValueError, IndexError, KeyError, zlib.error, struct.error):
                continue
            def opaque(x, y, width, height):
                return sum(a >= 128 for row in alpha[y:y+height] for a in row[x:x+width]) > width*height/2
            if not (opaque(8, 8, 8, 8) and opaque(20, 20, 8, 12)):
                continue
            slim = h == 64 and all(not any(row[54:56]) for row in alpha[20:32])
            for link in links:
                fields = link["fields"]
                if isinstance(fields.get("slim"), bool):
                    slim = fields["slim"]
                    break
                if fields.get("model") == "slim":
                    slim = True
                    break
            overlay = _has_overlay(alpha, slim)
        parent = "entity/equipment" if equipment else str(PurePosixPath(name).parent)
        group_id = f"{ns}:{parent}"
        group = groups.setdefault(group_id, dict(id=group_id, label=parent.removeprefix("entity/"), skins=[]))
        group["skins"].append(dict(id=rid, name=links[0]["name"] if links else path.stem, refs=links,
                                   path=path.relative_to(assets.repo).as_posix(), w=w, h=h, slim=slim, overlay=overlay))
    return {"groups": list(groups.values())}


def paintings(assets):
    rows = []
    for path, data in _data(assets):
        rel = path.relative_to(assets.repo).as_posix()
        parts = rel.split("/")
        i = parts.index("data")
        if parts[i+2:i+3] != ["painting_variant"] or not isinstance(data, dict):
            continue
        ns, name = parts[i+1], "/".join(parts[i+3:])[:-5]
        rid = f"{ns}:{name}"
        asset = data.get("asset_id", rid)
        if not isinstance(asset, str):
            continue
        texture_ns, _, texture = asset.rpartition(":")
        match = assets._paths.get(f"{texture_ns or 'minecraft'}/textures/painting/{texture}.png")
        rows.append(dict(id=rid, name=name, path=rel, width=data.get("width", 1), height=data.get("height", 1),
                         texture=match[1].relative_to(assets.repo).as_posix() if match else None))
    return rows



def texture_bytes(assets, relative):
    def paths():
        return {p.relative_to(assets.repo).as_posix(): (p, root) for _, _, p, root in textures(assets)}
    match = assets.cached("texture-paths", paths).get(relative)
    if match is None:
        raise LookupError("Unknown texture path")
    return assets._within_root(*match).read_bytes()


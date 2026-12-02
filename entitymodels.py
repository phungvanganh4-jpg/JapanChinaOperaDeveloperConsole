"""Static previews of registered entity renderers and Minecraft 26.3 adult model layers."""

import ast
import json
import math
import operator
import os
import re
from functools import lru_cache
from pathlib import Path


ZERO = (0, 0, 0)
BUILTINS = "player zombie skeleton creeper pig cow sheep chicken spider villager".split()


ALIASES = {alias: base for base, aliases in (
    ("zombie", "husk drowned"), ("skeleton", "stray wither_skeleton bogged"),
    ("spider", "cave_spider"), ("pig", "cold_pig warm_pig"), ("cow", "mooshroom cold_cow warm_cow"),
    ("villager", "wandering_trader zombie_villager")) for alias in aliases.split()}


def _cube(origin, size, uv, inflate=0, mirror=False):
    return dict(origin=list(origin), size=list(size), uv=list(uv), inflate=inflate, mirror=mirror)


def _part(name, pivot=ZERO, *cubes, rotation=ZERO, children=()):
    return dict(name=name, pivot=list(pivot), rotation=list(rotation), cubes=list(cubes), children=list(children))


def _tree(parts=(), height=64, width=64):
    return dict(texWidth=width, texHeight=height, parts=list(parts))


def _humanoid(name, slim):
    player, skeleton = name == "player", name == "skeleton"
    parts = []

    def limb(label, pivot, origin, size, uv, overlay, overlay_uv, mirror=False):
        part = _part(label, pivot, _cube(origin, size, uv, mirror=mirror))
        if player or overlay == "hat":
            outer = _cube(origin, size, overlay_uv, 0.5 if overlay == "hat" else 0.25)
            part["children"].append(_part(overlay, ZERO, outer))
        parts.append(part)

    limb("head", ZERO, (-4,-8,-4), (8,8,8), (0,0), "hat", (32,0))
    limb("body", ZERO, (-4,0,-2), (8,12,4), (16,16), "jacket", (16,32))
    width, depth = (2, 2) if skeleton else (3 if slim else 4, 4)
    for side, sign in (("right", -1), ("left", 1)):
        left = sign == 1
        arm_x = -1 if left or skeleton else 1 - width
        limb(side+"_arm", (sign*5,2,0), (arm_x,-2,-depth/2), (width,12,depth),
             (32,48) if player and left else (40,16), side+"_sleeve", (48,48) if left else (40,32), left and not player)
        limb(side+"_leg", (sign*(2 if skeleton else 1.9),12,0), (-depth/2,0,-depth/2), (depth,12,depth),
             (16,48) if player and left else (0,16), side+"_pants", (0,48) if left else (0,32), left and not player)
    return _tree(parts, 32 if skeleton else 64)


def _quadruped(name):
    c, p = _cube, _part
    rot = (math.pi/2, 0, 0)
    if name == "creeper":
        head = p("head", (0,6,0), c((-4,-8,-4), (8,8,8), (0,0)))
        body = p("body", (0,6,0), c((-4,0,-2), (8,12,4), (16,16)))
        x, front, hind, length = 2, -4, 4, 6
    elif name == "cow":
        head = p("head", (0,4,-8), c((-4,-4,-6), (8,8,6), (0,0)), c((-3,1,-7), (6,3,1), (1,33)),
                 c((-5,-5,-5), (1,3,1), (22,0)), c((4,-5,-5), (1,3,1), (22,0)))
        body = p("body", (0,5,2), c((-6,-10,-7), (12,18,10), (18,4)),
                 c((-2,2,-8), (4,6,1), (52,0)), rotation=rot)
        x, front, hind, length = 4, -5, 7, 12
    elif name == "pig":
        head = p("head", (0,12,-6), c((-4,-4,-8), (8,8,8), (0,0)), c((-2,0,-9), (4,3,1), (16,16)))
        body = p("body", (0,11,2), c((-5,-10,-7), (10,16,8), (28,8)), rotation=rot)
        x, front, hind, length = 3, -5, 7, 6
    else:  # shorn sheep
        head = p("head", (0,6,-8), c((-3,-4,-6), (6,6,8), (0,0)))
        body = p("body", (0,5,2), c((-4,-10,-7), (8,16,6), (28,8)), rotation=rot)
        x, front, hind, length = 3, -5, 7, 12
    parts = [head, body]
    for end, z in (("hind", hind), ("front", front)):
        for side, dx in (("right", -x), ("left", x)):
            mirror = side == ("right" if name == "sheep" else "left") and name != "creeper"
            leg = c((-2,0,-2), (4,length,4), (0,16), mirror=mirror)
            parts.append(p(f"{side}_{end}_leg", (dx,24-length,z), leg))
    return _tree(parts, 64 if name in ("cow", "pig") else 32)


def _builtin(name, slim=False):
    c, p = _cube, _part
    if name in ("player", "zombie", "skeleton"):
        return _humanoid(name, slim and name == "player")
    if name in ("creeper", "pig", "cow", "sheep"):
        return _quadruped(name)
    if name == "chicken":
        head = p("head", (0,15,-4), c((-2,-6,-2), (4,6,3), (0,0)), children=[
            p("beak", ZERO, c((-2,-4,-4), (4,2,2), (14,0))), p("red_thing", ZERO, c((-1,-2,-3), (2,2,2), (14,4)))])
        parts = [head, p("body", (0,16,0), c((-3,-4,-3), (6,8,6), (0,9)), rotation=(math.pi/2,0,0))]
        for side, x, leg_x, wing_x in (("right",-4,-2,0), ("left",4,1,-1)):
            parts.append(p(side+"_leg", (leg_x,19,1), c((-1,0,-3), (3,5,3), (26,0))))
            parts.append(p(side+"_wing", (x,13,0), c((wing_x,0,-3), (1,4,6), (24,13))))
        return _tree(parts, 32)
    if name == "spider":
        parts = [p("head", (0,15,-3), c((-4,-4,-8), (8,8,8), (32,4))),
                 p("body0", (0,15,0), c((-3,-3,-3), (6,6,6), (0,0))),
                 p("body1", (0,15,9), c((-5,-4,-6), (10,8,12), (0,12)))]
        for i, leg in enumerate(("hind", "middle_hind", "middle_front", "front")):
            yaw = (2, 1, -1, -2)[i] * math.pi/8
            roll = math.pi/4 if i in (0,3) else 0.58119464
            for side, s in (("right",-1), ("left",1)):
                box = c((-15 if s < 0 else -1,-1,-1), (16,2,2), (18,0), mirror=s > 0)
                parts.append(p(f"{side}_{leg}_leg", (4*s,15,2-i), box, rotation=(0,-s*yaw,s*roll)))
        return _tree(parts, 32)
    if name == "villager":
        rim = p("hat_rim", ZERO, c((-8,-8,-6), (16,16,1), (30,47)), rotation=(-math.pi/2,0,0))
        hat = p("hat", ZERO, c((-4,-10,-4), (8,10,8), (32,0), 0.51), children=[rim])
        nose = p("nose", (0,-2,0), c((-1,-1,-6), (2,4,2), (24,0)))
        jacket = p("jacket", ZERO, c((-4,0,-3), (8,20,6), (0,38), 0.5))
        return _tree([p("head", ZERO, c((-4,-10,-4), (8,10,8), (0,0)), children=[hat,nose]),
                      p("body", ZERO, c((-4,0,-3), (8,12,6), (16,20)), children=[jacket]),
                      p("arms", (0,3,-1), c((-8,-2,-2), (4,8,4), (44,22)), c((4,-2,-2), (4,8,4), (44,22), mirror=True),
                        c((-4,2,-2), (8,4,4), (40,38)), rotation=(-0.75,0,0)),
                      p("right_leg", (-2,12,0), c((-2,0,-2), (4,12,4), (0,22))),
                      p("left_leg", (2,12,0), c((-2,0,-2), (4,12,4), (0,22), mirror=True))])
    return {**_tree(), "warnings": ["# NOTE: No supported body layer was found."]}


def _clean(source):
    # Preserve quoted literals (including slashes) when stripping Java comments.
    return re.sub(r'''("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|//[^\n]*|/\*.*?\*/''',
                  lambda m: m[1] or " ", source, flags=re.S)


def _group(source, start):
    """Read one balanced () or {} group. Return its contents and the next offset."""
    opening = source[start]
    closing = {"(": ")", "{": "}"}[opening]
    depth = 0
    for token in re.finditer(r'''"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[(){}]''', source[start:]):
        if token[0] == opening:
            depth += 1
        elif token[0] == closing:
            depth -= 1
            if not depth:
                return source[start+1:start+token.start()], start+token.end()
    raise ValueError("unterminated Java expression")


def _args(source):
    if not source.strip():
        return []
    args, start, depth = [], 0, 0
    for token in re.finditer(r'"(?:\\.|[^"\\])*"|[(),]', source):
        if token[0] == "(":
            depth += 1
        elif token[0] == ")":
            depth -= 1
        elif token[0] == "," and depth == 0:
            args.append(source[start:token.start()].strip())
            start = token.end()
    return args + [source[start:].strip()]


_OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv,
        ast.USub: operator.neg, ast.UAdd: operator.pos}


def _number(expr, constants):
    expr = re.sub(r"\(\s*float\s*\)", "", expr)
    expr = re.sub(r"(?<![\w.])(\d+)[fFdD]\b", r"\1.0", expr)
    expr = re.sub(r"(?<=[\d.])[fFdD]\b", "", expr)
    for name, n in (("HALF_PI", math.pi/2), ("TWO_PI", math.tau), ("DEG_TO_RAD", math.pi/180)):
        expr = expr.replace("Mth." + name, str(n))
    expr = re.sub(r"\b(?:Mth|Math)\.PI\b", str(math.pi), expr)

    def value(node):
        if isinstance(node, ast.Constant) and type(node.value) in (float, int):
            return node.value
        if isinstance(node, ast.Name) and node.id in constants:
            return constants[node.id]
        if isinstance(node, ast.BinOp) and type(node.op) in _OPS:
            a, b = value(node.left), value(node.right)
            if isinstance(node.op, ast.Div) and isinstance(a, int) and isinstance(b, int):
                return (abs(a) // abs(b)) * (-1 if (a < 0) != (b < 0) else 1)
            return _OPS[type(node.op)](a, b)
        if (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
                and isinstance(node.func.value, ast.Name) and node.func.value.id == "Math"
                and node.func.attr == "toRadians" and len(node.args) == 1 and not node.keywords):
            return math.radians(value(node.args[0]))
        if isinstance(node, ast.UnaryOp) and type(node.op) in _OPS:
            return _OPS[type(node.op)](value(node.operand))
        raise ValueError("unsupported number: " + expr)

    try:
        result = value(ast.parse(expr.strip(), mode="eval").body)
        if math.isfinite(result):
            return result
    except (ArithmeticError, SyntaxError, RecursionError):
        pass
    raise ValueError("invalid number: " + expr)


def _constants(source):
    result = {}
    for kind, key, expr in re.findall(r"\b(float|double|int)\s+(\w+)\s*=\s*([^;]+);", source):
        try:
            n = _number(expr, result)
            result[key] = n if kind == "int" else float(n)
        except ValueError:
            pass
    return result


def _inflate(expr, constants, deforms):
    base, *extensions = re.split(r"\s*\.\s*extend\s*(?=\()", expr)
    if base == "CubeDeformation.NONE":
        n = 0
    elif base in deforms:
        n = deforms[base]
    elif m := re.fullmatch(r"new\s+CubeDeformation\s*\((.*)\)", base, re.S):
        args = _args(m[1])
        if len(args) not in (1, 3):
            raise ValueError("unsupported deformation: " + base)
        n = max(_number(a, constants) for a in args)
    else:
        raise ValueError("unsupported deformation: " + base)
    return n + sum(_number(ext, constants) for ext in extensions)


def _builder(expr, constants, deforms, warn):
    match = re.match(r"CubeListBuilder\.create\s*\(\s*\)", expr)
    if not match:
        raise ValueError("unsupported cube builder: " + expr)
    tail, cubes, uv, mirror = expr[match.end():].strip(), [], [0, 0], False
    while tail:
        method = re.match(r"\.\s*(\w+)\s*\(", tail)
        if not method:
            warn("unsupported cube builder suffix: " + tail)
            break
        argtext, end = _group(tail, method.end()-1)
        args, tail = _args(argtext), tail[end:].strip()
        try:
            if method[1] == "texOffs" and len(args) == 2:
                uv = [_number(a, constants) for a in args]
            elif method[1] == "mirror" and args in ([], ["true"], ["false"]):
                mirror = args != ["false"]
            elif method[1] == "addBox":
                named = args and args[0].startswith('"')
                if named:
                    args = args[1:]
                box_uv, extras = uv, {}
                if named and len(args) == 8:
                    box_uv = [_number(a, constants) for a in args[-2:]]
                    args = args[:-2]
                if args and args[-1].startswith("EnumSet."):
                    face_arg = args.pop()
                    faces = re.fullmatch(r"EnumSet\.of\((.*)\)", face_arg, re.S)
                    if faces:
                        directions = _args(faces[1])
                        if not all(re.fullmatch(r"Direction\.(DOWN|UP|WEST|NORTH|EAST|SOUTH)", d) for d in directions):
                            raise ValueError("unsupported visible faces")
                        extras["faces"] = [d.split(".")[1].lower() for d in directions]
                    elif face_arg != "EnumSet.allOf(Direction.class)":
                        raise ValueError("unsupported visible faces")
                if len(args) == 9:
                    extras["texScale"] = [_number(a, constants) for a in args[-2:]]
                    args = args[:-2]
                if len(args) not in (6, 7):
                    raise ValueError("unsupported addBox overload")
                dims = [_number(a, constants) for a in args[:6]]
                inflate, flip = 0, mirror
                if len(args) == 7:
                    if args[6] in ("true", "false"):
                        flip = args[6] == "true"
                    else:
                        try:
                            inflate = _inflate(args[6], constants, deforms)
                        except ValueError as exc:
                            warn(str(exc))
                if box_uv is not None and flip is not None:
                    cubes.append({**_cube(dims[:3], dims[3:], box_uv, inflate, flip), **extras})
            else:
                raise ValueError("unsupported builder call: " + method[1])
        except ValueError as exc:
            warn(str(exc))
            if method[1] == "texOffs":
                uv = None
            elif method[1] == "mirror":
                mirror = None
    return cubes


def _pose(expr, constants):
    if expr == "PartPose.ZERO":
        return ZERO, ZERO
    m = re.fullmatch(r"PartPose\.(offsetAndRotation|offset|rotation)\s*\((.*)\)", expr, re.S)
    if m:
        nums = [_number(a, constants) for a in _args(m[2])]
        if len(nums) == (6 if m[1] == "offsetAndRotation" else 3):
            return (ZERO, nums) if m[1] == "rotation" else (nums[:3], nums[3:] or ZERO)
    raise ValueError("unsupported pose: " + expr)


def parse_body_layer(java_source: str) -> dict:
    """Read straight-line createBodyLayer code without loading or executing Java."""
    source = _clean(java_source)
    tree, meshes, parents, builders = _tree(height=None, width=None), {}, {}, {}

    def warn(message):
        tree.setdefault("warnings", []).append("# NOTE: " + " ".join(message.split())[:180])

    method = re.search(r"\bLayerDefinition\s+createBodyLayer\s*\(\s*\)\s*\{", source)
    if not method:
        warn("createBodyLayer() not found")
        return tree
    constants, deforms = _constants(source), {}
    try:
        body, _ = _group(source, method.end()-1)
        delegate = re.fullmatch(r"\s*return\s+createBodyLayer\s*\((.*)\)\s*;\s*", body, re.S)
        if delegate:
            args = _args(delegate[1])
            for overload in re.finditer(r"\bLayerDefinition\s+createBodyLayer\s*\(([^()]*)\)\s*\{", source):
                params = _args(overload[1])
                if params and len(params) == len(args):
                    bindings = []
                    for param, arg in zip(params, args):
                        bindings.append(param.removeprefix("final ").strip() + " = " + arg + ";")
                    body = "\n".join(bindings) + _group(source, overload.end()-1)[0]
                    break
    except ValueError as exc:
        warn(str(exc))
        return tree

    # NOTE: Helpers and conditional/loop-generated geometry require Java execution.
    # Skip entire such blocks, so their children never leak into the static pose.
    statements = re.finditer(r'[^;{}]+(?:;|(?=\{))|\{', body)
    skip_to, returned = 0, False
    for match in statements:
        if match.start() < skip_to:
            continue
        stmt = match[0].strip().rstrip(";").strip()
        try:
            if stmt == "{":
                _, skip_to = _group(body, match.start())
            elif m := re.match(r"(?:return\s+)?LayerDefinition\.create\s*\(", stmt):
                mesh, w, h = _args(_group(stmt, m.end()-1)[0])
                w, h = _number(w, constants), _number(h, constants)
                if mesh not in meshes or not all(n > 0 and int(n) == n for n in (w,h)):
                    raise ValueError("unsupported layer definition: " + stmt)
                tree.update(parts=meshes[mesh], texWidth=int(w), texHeight=int(h))
                returned = True
            elif m := re.fullmatch(r"(?:.*?\s)?(\w+)\s*=\s*new\s+MeshDefinition\s*\(\s*\)", stmt):
                meshes[m[1]] = []
            elif m := re.fullmatch(r"(?:.*?\s)?(\w+)\s*=\s*HumanoidModel\.createMesh\s*\((.*)\)", stmt, re.S):
                deform, offset = _args(m[2])
                parts = meshes[m[1]] = _humanoid("zombie", False)["parts"]
                inflate, dy = _inflate(deform, constants, deforms), _number(offset, constants)
                for part in parts:
                    part["pivot"][1] += dy
                    for node in [part, *part["children"]]:
                        for cube in node["cubes"]:
                            cube["inflate"] += inflate
            elif m := re.fullmatch(r"(?:final\s+)?CubeDeformation\s+(\w+)\s*=\s*(.*)", stmt, re.S):
                deforms[m[1]] = _inflate(m[2], constants, deforms)
            elif m := re.fullmatch(r"(?:final\s+)?(int|double|float)\s+(\w+)\s*=\s*(.*)", stmt, re.S):
                n = _number(m[3], constants)
                constants[m[2]] = n if m[1] == "int" else float(n)
            elif m := re.fullmatch(r'(?:.*?\s)?(\w+)\s*=\s*(\w+)\.getChild\(\s*"([\w./-]+)"\s*\)', stmt):
                parents[m[1]] = {p["name"]: p["children"] for p in parents[m[2]]}[m[3]]
            elif m := re.fullmatch(r"(?:.*?\s)?(\w+)\s*=\s*(\w+)\.getRoot\s*\(\s*\)", stmt):
                parents[m[1]] = meshes[m[2]]
            elif m := re.fullmatch(r"(?:.*?\s)?(\w+)\s*=\s*(CubeListBuilder\.create.*)", stmt, re.S):
                builders[m[1]] = _builder(m[2], constants, deforms, warn)
            elif m := re.fullmatch(r"(?:(?:(?:final\s+)?(?:PartDefinition|var)\s+)?(\w+)\s*=\s*)?"
                                   r"(\w+)(\.getRoot\s*\(\s*\))?\.addOrReplaceChild\s*\((.*)\)", stmt, re.S):
                label, builder, pose = _args(m[4])
                if not re.fullmatch(r'"[\w./-]+"', label):
                    raise ValueError("unsupported part name: " + label)
                siblings = (meshes if m[3] else parents)[m[2]]
                try:
                    pivot, rotation = _pose(pose, constants)
                except ValueError as exc:
                    warn(str(exc))
                    pivot, rotation = ZERO, ZERO
                try:
                    cubes = builders[builder] if builder in builders else _builder(builder, constants, deforms, warn)
                except ValueError as exc:
                    warn(str(exc))
                    cubes = []
                part = _part(label[1:-1], pivot, *cubes, rotation=rotation)
                for i, old in enumerate(siblings):
                    if old["name"] == part["name"]:
                        part["children"] = old["children"]
                        siblings[i] = part
                        break
                else:
                    siblings.append(part)
                if m[1]:
                    parents[m[1]] = part["children"]
            elif stmt:
                warn("skipped statement: " + stmt)
        except (KeyError, ValueError) as exc:
            warn("skipped statement (" + str(exc) + "): " + stmt)
    if not returned:
        tree["parts"] = next(iter(meshes.values()), [])
        warn("could not resolve LayerDefinition.create; using texture dimensions")
    return tree


def _files(repo):
    for directory, dirs, files in os.walk(repo):
        dirs[:] = sorted(d for d in dirs if d not in ("build", ".git", ".gradle"))
        path = Path(directory)
        relative = "/" + path.relative_to(repo).as_posix() + "/"
        for name in sorted(files):
            if ("/src/main/java/" in relative and name.endswith(".java") or
                    "/src/main/resources/assets/" in relative and path.name == "lang"
                    and name in ("zh_cn.json", "en_us.json")):
                yield path / name


def _class_name(path, source):
    package = re.search(r"\bpackage\s+([\w.]+)\s*;", source)
    return (package[1] + "." if package else "") + path.stem


def _classes(path, source):
    """Index siblings and nested classes with their own bodies and file imports."""
    declaration = re.compile(r"\bclass\s+(\w+)\b[^;{}]*\{")
    first = declaration.search(source)
    if not first:
        yield _class_name(path, source), source
        return
    header = source[:first.start()]
    package = _class_name(path, source).rpartition(".")[0]

    classes = {}
    def visit(body, parent):
        pieces, pos = [], 0
        while match := declaration.search(body, pos):
            pieces.append(body[pos:match.start()])
            inner, pos = _group(body, match.end()-1)
            name = ".".join(filter(None, (parent, match[1])))
            classes[name] = header + visit(inner, name)
        return "".join(pieces) + body[pos:]
    visit(source, package)
    yield from classes.items()


def _adult_scale(code):
    stacks = {"poseStack", *re.findall(r"\bPoseStack\s+(\w+)", code)}
    numbers = _constants(code)
    skip = 0
    for m in re.finditer(r"\bif\s*\(|\belse\b|\?(?!\s*(?:[>,]|extends\b|super\b))|\b(\w+)\.scale\s*\(", code):
        if m.start() < skip:
            continue
        try:
            if m[0] == "?":
                # Skip both alternatives, including lambda bodies with their own statements.
                for token in re.finditer(r"[{};]", code[m.end():]):
                    pos = m.end() + token.start()
                    if pos < skip:
                        continue
                    if token[0] == "{":
                        _, skip = _group(code, pos)
                    else:
                        skip = pos + 1
                        break
            elif not m[1]:
                pos = m.end() if m[0] == "else" else _group(code, m.end()-1)[1]
                while pos < len(code) and code[pos].isspace():
                    pos += 1
                if code.startswith("if", pos):  # else if
                    continue
                skip = _group(code, pos)[1] if code.startswith("{", pos) else code.index(";", pos)+1
            elif m[1] in stacks:
                args, _ = _group(code, m.end()-1)
                x, y, z = [_number(a, numbers) for a in _args(args)]
                if x == y == z:
                    return x
        except ValueError:
            continue
    return 1.0


def list_entities(repo: Path, find_texture) -> list[dict]:
    """Scan repo Java sources and return Entity dicts. find_texture tests texture ids."""
    files = []
    for path in _files(repo):
        try:
            stat = path.stat()
            files.append((path, stat.st_mtime_ns, stat.st_size))
        except FileNotFoundError:
            continue
    return [dict(row, texture=next((tid for tid in textures if find_texture(tid)), None))
            for row, textures in _registrations(tuple(files))]


@lru_cache(maxsize=4)
def _registrations(files):
    sources, by_name, strings, registers, fields, layers = {}, {}, {}, {}, {}, {}
    lang = {"zh_cn": {}, "en_us": {}}
    for path, _, _ in files:
        try:
            source = path.read_text(encoding="utf-8-sig", errors="replace" if path.suffix == ".java" else "strict")
            if path.suffix == ".json":
                entries = json.loads(source)
                if isinstance(entries, dict):
                    lang[path.stem].update(entries)
                continue
        except (OSError, ValueError):
            continue
        try:
            for owner, body in _classes(path, _clean(source)):
                simple = owner.rsplit(".", 1)[-1]
                by_name.setdefault(simple, []).append(owner)
                sources[owner] = body
                strings[owner] = dict(re.findall(r'\bString\s+(\w+)\s*=\s*("[\w.-]+"|[\w.]+)\s*;', body))
        except ValueError:
            continue

    def owner_of(ref, context):
        if ref in sources:
            return ref
        choices = [c for c in by_name.get(ref.rsplit(".", 1)[-1], []) if c == ref or c.endswith("." + ref)]
        if len(choices) == 1:
            return choices[0]
        package = context.rpartition(".")[0]
        for candidate in choices:
            if (candidate.rpartition(".")[0] == package or
                    re.search(r"\bimport\s+" + re.escape(candidate) + r"\s*;", sources[context])):
                return candidate
        return ref

    def field_ref(ref, context):
        owner, dot, key = ref.rpartition(".")
        if not dot:
            imported = re.search(r"\bimport\s+static\s+([\w.]+)\." + re.escape(key) + r"\s*;", sources[context])
            owner = imported[1] if imported else context
        return owner_of(owner, context), key

    def namespace(expr, owner):
        seen = set()
        while expr:
            if re.fullmatch(r'"[\w.-]+"', expr):
                return expr[1:-1]
            field = field_ref(expr, owner)
            if field in seen:
                break
            seen.add(field)
            owner, key = field
            expr = strings.get(owner, {}).get(key)

    for owner, source in sources.items():
        for field, args in re.findall(r"\b(\w+)\s*=\s*DeferredRegister\.create\w*\s*\(([^;]+?)\)\s*;", source):
            values = _args(args)
            if values:
                registers[owner, field] = namespace(values[-1], owner)
    for owner, source in sources.items():
        for field, reg, name in re.findall(r'\b(\w+)\s*=\s*([\w.]+)\.register(?:EntityType)?\s*\(\s*"([\w./-]+)"', source):
            ns = registers.get(field_ref(reg, owner)) or namespace("MOD_ID", owner)
            if ns:
                fields[owner, field] = (ns, name)
        for layer, model in re.findall(r"\bregisterLayerDefinition\s*\(\s*([\w.]+)\s*,\s*(?:\(\s*\)\s*->\s*)?"
                                       r"([\w.]+)\s*(?:::|\.)\s*createBodyLayer\b", source):
            layers[field_ref(layer, owner)] = owner_of(model, owner)

    def model_kind(source, owner):
        baked = re.search(r"\bbakeLayer\s*\(\s*([\w.]+)\s*\)", source)
        layer = baked[1] if baked else ""
        vanilla = re.search(r"\bModelLayers\.(\w+)\b", layer if baked else source)
        if vanilla:
            name = vanilla[1].lower()
            name = ALIASES.get(name, name)
            if name == "player_slim":
                return dict(kind="builtin", name="player", slim=True)
            if name in BUILTINS:
                return dict(kind="builtin", name=name)
        if baked:
            key = field_ref(layer, owner)
            cls = layers.get(key)
            if cls is None and re.search(r"\bModelLayerLocation\s+" + re.escape(key[1]) + r"\b", sources.get(key[0], "")):
                cls = key[0]  # Common single-class model declaring its own layer.
            if cls and re.search(r"\bLayerDefinition\s+createBodyLayer\s*\(\s*\)", sources.get(cls, "")):
                simple = cls.rsplit(".", 1)[-1]
                return dict(kind="java", className=simple if len(by_name[simple]) == 1 else cls)
        return dict(kind="unknown")

    entities = {}
    for context, source in sources.items():
        for holder, ctor, factory in re.findall(
                r"\b(?:registerEntityRenderer|EntityRenderers\.register)\s*\(\s*"
                r"([\w.]+)\.(?:get|value)\s*\(\s*\)\s*,\s*(?:([\w.]+)\s*::\s*new|"
                r"(?:\w+|\(\s*\w+\s*\))\s*->\s*new\s+([\w.]+)\s*\()", source):
            renderer = ctor or factory
            field_id = fields.get(field_ref(holder, context))
            if field_id is None and "." not in holder:
                matches = [fields[cls, holder] for cls in re.findall(r"\bimport\s+static\s+([\w.]+)\.\*\s*;", source)
                           if (cls, holder) in fields]
                if len(matches) == 1:
                    field_id = matches[0]
            if not field_id:
                continue
            ns, name = field_id
            eid, label = f"{ns}:{name}", f"entity.{ns}.{name}"
            owner = owner_of(renderer, context)
            code = sources.get(owner, "")
            textures = []
            for ns_arg, path in re.findall(r'\b(?:Identifier|ResourceLocation)\.fromNamespaceAndPath\s*\(\s*'
                                           r'("[\w.-]+"|[\w.]+)\s*,\s*"textures/(entity/[\w./-]+)\.png"\s*\)', code):
                tex_ns = namespace(ns_arg, owner)
                if tex_ns:
                    textures.append(f"{tex_ns}:{path}")
            row = dict(id=eid, name=lang["zh_cn"].get(label) or lang["en_us"].get(label) or eid,
                       model=model_kind(code, owner), scale=_adult_scale(code), renderer=renderer, modules=[])
            entities[eid] = row, textures
    return [entities[key] for key in sorted(entities)]


def entity_model(repo: Path, entity: dict) -> dict:
    """Resolve one Entity from list_entities into an unscaled PartTree in model pixels."""
    model = entity["model"]
    if model["kind"] == "java":
        cls = model["className"]
        for path in _files(repo):
            if path.suffix != ".java":
                continue
            try:
                source = path.read_text(encoding="utf-8-sig", errors="replace")
                for name, body in _classes(path, _clean(source)):
                    if name == cls or name.rsplit(".", 1)[-1] == cls:
                        return parse_body_layer(body)
            except (OSError, ValueError):
                continue
    return _builtin(model.get("name") if model["kind"] == "builtin" else None, model.get("slim", False))


if __name__ == "__main__":
    sample = """
    public class LanternBeetleModel extends EntityModel<BeetleRenderState> {
        public static LayerDefinition createBodyLayer() {
            MeshDefinition mesh = new MeshDefinition();
            PartDefinition root = mesh.getRoot();
            PartDefinition shell = root.addOrReplaceChild("shell",
                CubeListBuilder.create().texOffs(0, 0).addBox(-5F, -6F, -7F, 10F, 6F, 14F)
                    .texOffs(0, 20).addBox(-4F, -7F, -5F, 8F, 2F, 10F, new CubeDeformation(0.25F)),
                PartPose.offset(0F, 24F, 0F));
            PartDefinition head = shell.addOrReplaceChild("head",
                CubeListBuilder.create().texOffs(36, 20).addBox(-3F, -4F, -5F, 6F, 4F, 5F),
                PartPose.offsetAndRotation(0F, -1F, -6F, Mth.PI / 12F, 0F, 0F));
            head.addOrReplaceChild("antennae", CubeListBuilder.create().texOffs(48, 0)
                .addBox(-4.0F + 1.0F, -8F, -4F, 1F, 5F, 1F)
                .mirror().addBox(2F, -8F, -4F, 1F, 5F, 1F),
                PartPose.offsetAndRotation(0F, 0F, 0F, (float)Math.PI / 16F, 0F, 0F));
            root.addOrReplaceChild("base", CubeListBuilder.create(), PartPose.ZERO);
            return LayerDefinition.create(mesh, 64, 32);
        }
    }
    """
    parsed = parse_body_layer(sample)
    shell, base = parsed["parts"]
    head = shell["children"][0]
    antennae = head["children"][0]
    assert "warnings" not in parsed and (parsed["texWidth"], parsed["texHeight"]) == (64, 32)
    assert shell["pivot"] == [0,24,0] and shell["cubes"][1]["inflate"] == 0.25
    assert math.isclose(head["rotation"][0], math.pi/12) and math.isclose(antennae["rotation"][0], math.pi/16)
    assert antennae["cubes"][0]["origin"][0] == -3 and antennae["cubes"][1]["mirror"] and not base["cubes"]
    partial = parse_body_layer(sample.replace("-4.0F + 1.0F", "unknown()"))
    assert partial["warnings"] and len(partial["parts"][0]["children"][0]["children"][0]["cubes"]) == 1
    assert all(_builtin(name)["parts"] for name in BUILTINS)
    def edited(old, new):
        assert old in sample
        return parse_body_layer(sample.replace(old, new))

    damaged = edited("PartPose.offset(0F, 24F, 0F)", "unknownPose()")
    assert damaged["warnings"] and damaged["parts"][0]["pivot"] == list(ZERO)
    assert damaged["parts"][0]["children"][0] == head
    for expr, expected in (("new CubeDeformation(.25F).extend(.5F)", .75),
                           ("CubeDeformation.NONE.extend(.5F)", .5),
                           ("new CubeDeformation(-1, 2, 1)", 2), ("unknown()", 0)):
        tree = edited("new CubeDeformation(0.25F)", expr)
        assert tree["parts"][0]["cubes"][1]["inflate"] == expected
        assert bool(tree.get("warnings")) == (expr == "unknown()")
    angles = edited("Mth.PI / 12F, 0F, 0F", "Mth.HALF_PI, Mth.TWO_PI, 90 * Mth.DEG_TO_RAD")
    assert angles["parts"][0]["children"][0]["rotation"] == [math.pi/2, math.tau, math.pi/2]
    for cast in ("", "(float)"):
        assert math.isclose(_number(cast+"Math.toRadians(45)", {}), math.pi/4)
    assert _number("24 - 8 / 3", {}) == 22 and _number("-8 / 3", {}) == -2
    assert math.isclose(_number("8F / 3", {}), 8/3)
    overload = """
    LayerDefinition createBodyLayer() { return createBodyLayer(CubeDeformation.NONE.extend(.5F)); }
    LayerDefinition createBodyLayer(CubeDeformation def) {
        MeshDefinition mesh = HumanoidModel.createMesh(CubeDeformation.NONE, 0F);
        PartDefinition root = mesh.getRoot();
        PartDefinition head = root.getChild("head");
        head.addOrReplaceChild("ear", CubeListBuilder.create(), PartPose.ZERO);
        mesh.getRoot().addOrReplaceChild("head", CubeListBuilder.create()
            .addBox("lip", 0,0,0,1,2,3,16,24)
            .addBox(0,0,0,1,2,3,EnumSet.of(Direction.NORTH, Direction.UP))
            .addBox(0,0,0,1,2,3,def,0.5F,2F), PartPose.offset(0, LATE, 0));
        return LayerDefinition.create(mesh, 64, 32).apply(MeshTransformer.scaling(.5F));
    }
    static final int LATE = 24 - 8 / 3;
    """
    derived = parse_body_layer(overload)
    assert "warnings" not in derived and (derived["texWidth"], derived["texHeight"]) == (64,32)
    assert len(derived["parts"]) == 6
    replacement = derived["parts"][0]
    assert replacement["pivot"] == [0,22,0] and [p["name"] for p in replacement["children"]] == ["hat","ear"]
    named, visible, scaled = replacement["cubes"]
    assert named["uv"] == [16,24] and visible["faces"] == ["north","up"]
    assert scaled["texScale"] == [.5,2] and scaled["inflate"] == .5
    bad = edited('.texOffs(0, 20)', '.addBox(1,2).texOffs(0, 20)')
    assert bad["warnings"] and bad["parts"] == parsed["parts"]
    no_builder = edited('CubeListBuilder.create().texOffs(36, 20).addBox(-3F, -4F, -5F, 6F, 4F, 5F)', 'helper()')
    assert no_builder["warnings"] and no_builder["parts"][0]["children"][0]["children"] == [antennae]

    from tempfile import TemporaryDirectory
    with TemporaryDirectory() as folder:
        root = Path(folder)
        java = root / "src/main/java/example"
        java.mkdir(parents=True)
        (java / "Models.java").write_text("package example; class Models { class Small {" + overload +
                                          "} class Big {" + sample.split("{", 1)[1] + "}", encoding="utf-8")
        (java / "Constants.java").write_text('package example; class Constants { String MOD_ID = "test"; }')
        (java / "Client.java").write_bytes(b"// \xd6\xd0\xce\xc4\n" + b"""package example;
            class Client {
                String MODID = Constants.MOD_ID;
                Object TYPES = DeferredRegister.create(ENTITY_TYPE, MODID);
                Object GHOUL = TYPES.register("ghoul", factory);
                Object GOLEM = TYPES.register("golem", factory);
                void setup() {
                    event.registerLayerDefinition(Client.BIG, Models.Big::createBodyLayer);
                    event.registerEntityRenderer(GHOUL.get(), ctx -> new GhoulRenderer(ctx));
                    event.registerEntityRenderer(GOLEM.value(), (ctx) -> new GolemRenderer(ctx, 2));
                }
            }
            class GhoulRenderer { void f() { ctx.bakeLayer(Client.BIG);
                if (state.isBaby) {poseStack.scale(.5F,.5F,.5F);} poseStack.scale(2,2,2); } }
            class GolemRenderer { void f() { ctx.bakeLayer(ModelLayers.HUSK);
                if (state.isBaby) poseStack.scale(.5F,.5F,.5F); } }
        """)
        ghoul, golem = list_entities(root, lambda _: True)
        assert (ghoul["id"], ghoul["scale"]) == ("test:ghoul", 2) and entity_model(root, ghoul) == parsed
        assert (golem["id"], golem["scale"], golem["model"]["name"]) == ("test:golem", 1, "zombie")
        for alias, base_name in {**ALIASES, "player_slim": "player"}.items():
            renderer = java / "Client.java"
            original = renderer.read_bytes()
            renderer.write_bytes(original.replace(b"ModelLayers.HUSK", b"ModelLayers."+alias.upper().encode()))
            model = list_entities(root, lambda _: True)[1]["model"]
            assert model["name"] == base_name and bool(model.get("slim")) == (alias == "player_slim")
            renderer.write_bytes(original)
    assert _adult_scale("poseStack.scale(baby ? 1 : 2,1,1);") == 1
    assert _adult_scale("baby ? () -> {poseStack.scale(2,2,2);} : normal; poseStack.scale(3,3,3);") == 3
    print("PASS: part recovery, deformation, arithmetic, humanoid replacement, layer overloads, "
          "cube overloads, registration, GBK, class selection, adult scale, 10 builtins and 14 aliases.")
    repo = Path(__file__).resolve().parent.parent / "RegionMemes"
    textures = set()
    for assets in repo.glob("**/src/main/resources/assets"):
        for path in assets.glob("*/textures/entity/**/*.png"):
            ns, _, *relative = path.relative_to(assets).with_suffix("").parts
            textures.add(ns + ":" + "/".join(relative))
    print(json.dumps(list_entities(repo, textures.__contains__), ensure_ascii=False, indent=2))

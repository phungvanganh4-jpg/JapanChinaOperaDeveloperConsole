"""Read Minecraft resources and common NeoForge registrations for GUI previews."""
from __future__ import annotations

import json
import os
import re
from pathlib import Path


def _text(file):
    try:
        return file.read_text("utf-8-sig")
    except (OSError, UnicodeError):
        return ""


def _json(raw):
    try:
        obj = json.loads(raw) if raw else None
        return obj if isinstance(obj, dict) else {}
    except (ValueError, RecursionError):
        return {}


def _jar(assets, member):
    return _json(assets._vanilla(member))


def _id(value):
    if isinstance(value, str) and re.fullmatch(r"(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+", value):
        ns, _, path = value.rpartition(":")
        if ns not in {".", ".."} and all(p not in {"", ".", ".."} for p in path.split("/")):
            return f"{ns or 'minecraft'}:{path}"


def _files(roots, folder):
    for root in roots:
        for file in sorted(root.glob(f"*/{folder}/**/*.json")):
            ns, _, *parts = file.relative_to(root).with_suffix("").parts
            if rid := _id(f"{ns}:{'/'.join(parts)}"):
                yield rid, file


def _locale(roots, assets, locale):
    name = f"lang/{locale}.json"
    values = _jar(assets, "assets/minecraft/" + name)
    for root in reversed(roots):
        for file in sorted(root.glob("*/" + name)):
            values.update(_json(_text(file)))
    return {k: v for k, v in values.items() if isinstance(v, str)}


def load_lang(repo: Path, assets) -> dict[str, str]:
    def load():
        roots = assets.roots()
        return _english(assets) | _locale(roots, assets, "zh_cn")
    return assets.cached("lang", load)


def _english(assets):
    return assets.cached("en_us", lambda: _locale(assets.roots(), assets, "en_us"))


def _rows(loader, repo, assets, lang):
    if repo != assets.repo or lang is not load_lang(repo, assets):
        return loader(repo, assets, lang)
    rows = assets.cached(loader.__name__, lambda: loader(repo, assets, load_lang(repo, assets)))
    # HTTP handlers attach current git/module annotations to each row.
    return [row.copy() for row in rows]


def _name(lang, rid):
    key = rid.replace(":", ".")
    for prefix in ("item.", "block."):
        if name := lang.get(prefix + key.replace("/", ".")) or lang.get(prefix + key):
            return name


def _human(rid):
    return rid.split(":")[-1].replace("/", " ").replace("_", " ").title()


def _tag_values(rid, roots, assets):
    ns, path = rid.split(":")
    values = []
    for root in [*roots, None]:
        for folder in ("item", "items"):
            member = f"{ns}/tags/{folder}/{path}.json"
            data = _jar(assets, "data/" + member) if root is None else _json(_text(root / member))
            if isinstance(data.get("values"), list):
                values[:0] = data["values"]
                if data.get("replace") is True:
                    return values
                break
    return values


def _tag_items(rid, roots, assets):
    items = {}
    seen, pending = set(), ["#" + rid]
    while pending:
        value = pending.pop()
        ref = value.get("id") if isinstance(value, dict) else value
        if isinstance(ref, str) and ref.startswith("#"):
            tag = _id(ref[1:])
            if tag and tag not in seen:
                seen.add(tag)
                pending.extend(reversed(_tag_values(tag, roots, assets)))
        elif item := _id(ref):
            items[item] = None
    return list(items)


def _ingredient(raw, roots, assets):
    items, tags = {}, []
    pending = [raw]
    while pending:
        choice = pending.pop()
        if isinstance(choice, dict):
            if tag := _id(choice.get("tag")):
                choice = "#" + tag
            else:
                choice = choice.get("item", choice.get("items", choice.get("children")))
        if isinstance(choice, list):
            pending.extend(reversed(choice))
        elif isinstance(choice, dict):
            pending.append(choice)
        elif isinstance(choice, str) and choice.startswith("#"):
            if tag := _id(choice[1:]):
                tags.append(tag)
                items.update(dict.fromkeys(_tag_items(tag, roots, assets)))
        elif item := _id(choice):
            items[item] = None
    return {"items": list(items), "tag": tags[0] if tags else None}


def _description(repo, lang, rid):
    names = {rid, rid.split(":")[1], _name(lang, rid) or rid, _human(rid)}
    fallback = None
    for file in [repo / "README.md", *sorted(repo.glob("*/README.md"))]:
        sections = re.split(r"(?m)^#{1,6}[ \t]+(.+?)[ \t]*$", _text(file))
        for heading, body in zip(["", *sections[1::2]], sections[::2]):
            for sentence in re.split(r"(?<=[。！？!?])|(?<=\.)\s+|\n", body):
                if "合成" in sentence:
                    sentence = sentence.strip().lstrip("-* ").strip()
                    if heading in names:
                        return sentence
                    if not fallback and any(len(n) >= 3 and n in sentence for n in names):
                        fallback = sentence
    return fallback


def _shaped(data, ingredient):
    rows, key = data.get("pattern"), data.get("key")
    if not isinstance(rows, list) or not all(isinstance(r, str) for r in rows) or not isinstance(key, dict):
        return None
    used = [(x, y) for y, row in enumerate(rows) for x, ch in enumerate(row) if ch != " "]
    if not used:
        return None
    xs, ys = zip(*used)
    left, right, top, bottom = min(xs), max(xs) + 1, min(ys), max(ys) + 1
    keys = {k: ingredient(v) for k, v in key.items() if k != " "}
    grid = [keys.get(ch) for row in rows[top:bottom] for ch in row.ljust(right)[left:right]]
    return {"width": right - left, "height": bottom - top, "grid": grid}


def list_recipes(repo: Path, assets, lang: dict) -> list[dict]:
    return _rows(_recipes, repo, assets, lang)


def _recipes(repo, assets, lang):
    roots = [r.parent / "data" for r in assets.roots()]
    recipes = {}
    def ingredient(raw):
        return _ingredient(raw, roots, assets)

    for folder in ("recipe", "recipes"):
        for rid, file in _files(roots, folder):
            data = _json(_text(file))
            kind = _id(data.get("type"))
            if not kind or rid in recipes:
                continue
            raw = data.get("result")
            result = _id(raw.get("id") or raw.get("item")) if isinstance(raw, dict) else _id(raw)
            count = raw.get("count", 1) if isinstance(raw, dict) else data.get("count", 1)
            path = Path(os.path.relpath(file, repo)).as_posix()
            recipe = dict(id=rid, path=path, type=kind,
                          result={"id": result, "count": count if type(count) is int else 1} if result else None,
                          shaped=None, ingredients=[], cookingTime=None, experience=None,
                          special=False, description=None, modules=[], changed=False)
            if kind == "minecraft:crafting_shaped":
                recipe["shaped"] = _shaped(data, ingredient)
            elif kind == "minecraft:crafting_shapeless":
                if isinstance(data.get("ingredients"), list):
                    recipe["ingredients"] = [ingredient(i) for i in data["ingredients"]]
            elif kind == "minecraft:crafting_transmute":
                recipe["ingredients"] = [ingredient(data[k]) for k in ("input", "material") if k in data]
            elif kind in {"minecraft:smithing_transform", "minecraft:smithing_trim"}:
                recipe["ingredients"] = [ingredient(data[k]) for k in ("template", "base", "addition") if k in data]
            elif kind in {"minecraft:smelting", "minecraft:blasting", "minecraft:smoking",
                          "minecraft:campfire_cooking", "minecraft:stonecutting"}:
                recipe["ingredients"] = [ingredient(data["ingredient"])] if "ingredient" in data else []
                for src, dst in (("cookingtime", "cookingTime"), ("experience", "experience")):
                    if type(data.get(src)) in (float, int):
                        recipe[dst] = data[src]
            else:
                recipe.update(special=True, description=_description(repo, lang, rid))
            recipes[rid] = recipe
    return list(recipes.values())


_VANILLA_TABS = {
    "ingredients": ("ingredients", "原材料"), "food_and_drinks": ("foodAndDrink", "食物与饮品"),
    "functional_blocks": ("functional", "功能方块"), "building_blocks": ("buildingBlocks", "建筑方块"),
    "colored_blocks": ("coloredBlocks", "染色方块"), "natural_blocks": ("natural", "自然方块"),
    "redstone_blocks": ("redstone", "红石方块"), "tools_and_utilities": ("tools", "工具与实用物品"),
    "combat": ("combat", "战斗用品"), "spawn_eggs": ("spawnEggs", "刷怪蛋"),
    "op_blocks": ("op", "管理员工具"), "inventory": ("inventory", "生存模式物品栏"),
    "search": ("search", "搜索物品"), "hotbar": ("hotbar", "已保存的快捷栏"),
}


def _java_files(repo):
    skip = {"build", ".git", ".gradle", ".gradle-user-home", "run", "run-server", "out", "node_modules"}
    for base, dirs, files in os.walk(repo):
        dirs[:] = sorted(d for d in dirs if d not in skip)
        for filename in sorted(files):
            if filename.endswith(".java"):
                path = Path(base) / filename
                src = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*[\s\S]*?\*/',
                             lambda m: m[1] or (" " + "\n" * m[0].count("\n")), _text(path))
                if re.search(r"Deferred(?:Register|Item|Block|Holder)|BuildCreativeModeTabContentsEvent|@Mod\(", src):
                    module = next((p.parent for p in path.parents if p.name == "src"), repo)
                    yield module, (path, src)


def _body(src, start):
    """Contents of a balanced Java argument list or block, starting at its opener."""
    opener, closer = src[start], {"(": ")", "{": "}"}[src[start]]
    depth = 0
    for match in re.finditer(r'"(?:\\.|[^"\\])*"|[(){}]', src[start:]):
        if match[0] == opener:
            depth += 1
        elif match[0] == closer:
            depth -= 1
            if not depth:
                return src[start + 1:start + match.start()]
    return ""


def _fields(files, ns):
    fields, aliases = {}, {}
    for file, src in files:
        for field, literal, block in re.findall(
                r'\bDeferred(?:Item|Block|Holder)\s*<[^;=]+?>\s+(\w+)\s*=\s*\w+\.register\w*\s*'
                r'\(\s*(?:"([\w./-]+)"|(?:\w+\.)?(\w+))', src):
            if literal:
                fields[field] = fields[file.stem + "." + field] = f"{ns}:{literal}"
            else:
                aliases[file.stem, field] = block
    for (owner, field), block in aliases.items():
        if block in fields:
            fields[field] = fields[owner + "." + field] = fields[block]
    return fields


def _field(expr, fields):
    for match in re.finditer(r"\b(\w+)(?:\.(\w+))?", expr):
        owner, member = match.groups()
        if owner == "Items" and member and member.isupper():
            return "minecraft:" + member.lower()
        if item := fields.get(match[0]) or fields.get(owner) or fields.get(member):
            return item


def _tabs_in_file(file, src, ns, fields, roots, assets, lang):
    def tab(match, rid, title, icon, items, kind):
        line = 1 + src.count("\n", 0, match.start())
        return dict(id=rid, title=title, icon=icon, items=list(dict.fromkeys(items)), kind=kind,
                    source=f"{file.name}:{line}", modules=[], changed=False)

    def accepted(body, receiver):
        calls = re.findall(rf"\b{receiver}\.accept\s*\(\s*([^);]+)", body)
        return [i for expr in calls if (i := _field(expr, fields))]
    registers = re.findall(r"DeferredRegister\s*<\s*CreativeModeTab\s*>\s+(\w+)", src)
    if registers:
        for match in re.finditer(r'\bregisterRegion\s*\(\s*"([\w.-]+)"\s*,\s*([\w.]+)', src):
            region, field = match.groups()
            items = _tag_items(f"{ns}:regions/{region}", [r.parent / "data" for r in roots], assets)
            yield tab(match, f"{ns}:{region}", lang.get(f"itemGroup.{ns}.{region}", _human(region)),
                      _field(field, fields), items, "mod")
        for match in re.finditer(r'\b(?:' + "|".join(registers) + r')\.register\s*(\()\s*"([\w./-]+)"', src):
            name, body = match[2], _body(src, match.start(1))
            title = re.search(r'\.title\s*\(\s*Component\.translatable\s*\(\s*"([^"]+)"', body)
            icon = re.search(r"\.icon\s*(\()", body)
            yield tab(match, f"{ns}:{name}", lang.get(title[1], _human(name)) if title else _human(name),
                      _field(_body(body, icon.start(1)), fields) if icon else None,
                      accepted(body, r"\w+"), "mod")
    for handler in re.finditer(r"\bBuildCreativeModeTabContentsEvent\s+(\w+)\s*\)\s*(?:->\s*)?(\{)", src):
        event = handler[1]
        body = _body(src, handler.start(2))
        key, const = rf"{event}\.getTabKey\(\)", r"CreativeModeTabs\.(\w+)"
        def compares(left, right):
            return rf"{left}\s*(?:==\s*{right}|\.equals\(\s*{right}\s*\))"
        condition = rf"(?:{compares(key, const)}|{compares(const, key)})"
        pattern = rf"\bif\s*\(\s*{condition}\s*\)\s*\{{"
        for match in re.compile(pattern).finditer(src, handler.end(), handler.end() + len(body)):
            name = next(group.lower() for group in match.groups() if group)
            block = _body(src, match.end() - 1)
            key, fallback = _VANILLA_TABS.get(name, (name, _human(name)))
            title = lang.get("itemGroup." + key, lang.get("itemGroup." + name, fallback))
            yield tab(match, "minecraft:" + name, title, None, accepted(block, event), "vanilla-inject")


def list_tabs(repo: Path, assets, lang: dict) -> list[dict]:
    return _rows(_tabs, repo, assets, lang)


def _tabs(repo, assets, lang):
    roots = list(assets.roots())
    modules, tabs = {}, {}
    for module, entry in _java_files(repo):
        modules.setdefault(module, []).append(entry)
    for files in modules.values():
        sources = "\n".join(src for _, src in files)
        mod_id = re.search(r'(?:\b(?:MOD_ID|MODID)\s*=|@Mod\(|createItems\(|Registries\.CREATIVE_MODE_TAB\s*,)'
                           r'\s*"([\w.-]+)"', sources)
        if not mod_id:
            continue
        ns = mod_id[1]
        fields = _fields(files, ns)
        for file, src in files:
            for tab in _tabs_in_file(file, src, ns, fields, roots, assets, lang):
                if existing := tabs.get(tab["id"]):
                    existing["items"] = list(dict.fromkeys(existing["items"] + tab["items"]))
                else:
                    tabs[tab["id"]] = tab
    return list(tabs.values())


def _model(data):
    pending = [data]
    while pending:
        node = pending.pop()
        if isinstance(node, dict):
            if model := _id(node.get("model")):
                return model
            pending.extend(reversed(node.values()))
        elif isinstance(node, list):
            pending.extend(reversed(node))


def list_items(repo: Path, assets, lang: dict) -> list[dict]:
    return _rows(_items, repo, assets, lang)


def _items(repo, assets, lang):
    roots = list(assets.roots())
    english = _english(assets)
    definitions = {}
    for rid, file in _files(roots, "items"):
        definitions.setdefault(rid, file)
    ids, memberships = set(definitions), {}
    for tab in list_tabs(repo, assets, lang):
        if tab["icon"]:
            ids.add(tab["icon"])
        for rid in tab["items"]:
            memberships.setdefault(rid, []).append(tab["id"])
    for recipe in list_recipes(repo, assets, lang):
        if recipe["result"]:
            ids.add(recipe["result"]["id"])
        for slot in recipe["ingredients"] + (recipe["shaped"] or {}).get("grid", []):
            if slot:
                ids.update(slot["items"])
    items = []
    for rid in sorted(ids.union(memberships)):
        ns, name = rid.split(":")
        data = (_json(_text(definitions[rid])) if rid in definitions
                else _jar(assets, f"assets/{ns}/items/{name}.json"))
        model, icon = _model(data), {"kind": "missing"}
        if model:
            try:
                resolved = assets.resolve_model(model)
                if resolved.get("kind") == "generated":
                    icon = {"kind": "generated", "layers": resolved["layers"]}
                elif resolved.get("elements"):
                    icon = {"kind": "model", "model": model}
            except (AttributeError, LookupError, TypeError, ValueError, OSError, RecursionError):
                pass
        items.append(dict(id=rid, name=_name(lang, rid) or _human(rid), nameEn=_name(english, rid),
                          model=model, icon=icon, tabs=memberships.get(rid, []), modules=[], changed=False))
    return items


if __name__ == "__main__":
    import sys
    from tempfile import TemporaryDirectory
    sys.dont_write_bytecode = True
    from assets import Assets

    repo = Path(sys.argv[1]).resolve()
    assets = Assets(repo, Path("."), None, "26.3", print)
    assets._vanilla = lambda member: None  # Make the offline example reproducible.
    lang = load_lang(repo, assets)
    recipes, tabs = list_recipes(repo, assets, lang), list_tabs(repo, assets, lang)
    print(f"{len(list_items(repo, assets, lang))} items, {len(recipes)} recipes, {len(tabs)} tabs")
    def label(slot):
        if slot and slot["tag"]:
            return f"#{slot['tag']} {slot['items']}"
        return ", ".join(slot["items"]) if slot else "·"
    for recipe in recipes:
        if recipe["id"].endswith(":drying_rack") and (shape := recipe["shaped"]):
            print(recipe["id"])
            for i in range(0, len(shape["grid"]), shape["width"]):
                print("  " + " | ".join(map(label, shape["grid"][i:i + shape["width"]])))
        if recipe["id"].endswith(":seed_bag"):
            print(recipe["id"], f"special={recipe['special']}", recipe["description"])
    for tab in tabs:
        preview = tab["items"] if len(tab["items"]) <= 5 else tab["items"][:2] + [f"… ({len(tab['items'])} items)"]
        print(tab["kind"], tab["id"], tab["title"], "—", ", ".join(preview))

    file = Path("Example.java")
    declaration = 'DeferredHolder<Item, Item> GEM = ITEMS.register("gem", Item::new);'
    fields = _fields([(file, declaration)], "example")
    for condition in ("e.getTabKey() == CreativeModeTabs.COMBAT", "CreativeModeTabs.COMBAT.equals(e.getTabKey())"):
        src = f"(BuildCreativeModeTabContentsEvent e) -> {{ if ({condition}) {{ e.accept(GEM); }} }}"
        tab, = _tabs_in_file(file, src, "example", fields, [], assets, {})
        assert (tab["id"], tab["items"]) == ("minecraft:combat", ["example:gem"])
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        folder = root / "data/example/recipe"
        folder.mkdir(parents=True)
        assets.roots = lambda: [root / "assets"]
        custom = {"type": "neoforge:compound", "children": [{"type": "neoforge:components", "items": "stone"}]}
        for kind, keys in [("crafting_transmute", ["input", "material"]), ("smithing_trim", ["template", "base", "addition"])]:
            data = dict(zip(keys, [custom, *keys[1:]]), type=kind)
            (folder / "sample.json").write_text(json.dumps(data), "utf-8")
            recipe, = list_recipes(root, assets, {})
            expected = [["minecraft:" + k] for k in ["stone", *keys[1:]]]
            assert not recipe["special"] and [s["items"] for s in recipe["ingredients"]] == expected
    print("Self-tests passed: vanilla tab listeners, DeferredHolder items, custom ingredients, crafting_transmute, smithing_trim")

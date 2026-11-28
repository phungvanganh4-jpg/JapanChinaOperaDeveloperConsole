"""Static NeoForge gameplay index. All source offsets refer to the working tree."""
from __future__ import annotations

import hashlib
import json
import math
import os
import re
import zipfile
from contextlib import contextmanager
from pathlib import Path


def _id(value):
    if not isinstance(value, str) or not re.fullmatch(r'(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+', value):
        raise ValueError(f'invalid resource id {str(value)[:60]}')
    if any(p in ('', '.', '..') for p in re.split('[:/]', value)):
        raise ValueError('invalid resource path')
    return value if ':' in value else 'minecraft:' + value


def _short(value):
    return ' '.join(value.split())


def _name(lang, kind, rid):
    return lang.get(kind + '.' + rid.replace(':', '.').replace('/', '.'), rid)


def _number(value):
    n = float(str(value).rstrip('fFdDlL'))
    if not math.isfinite(n):
        raise ValueError('non-finite number')
    return int(n) if n.is_integer() else n


def _provider(raw):
    if not isinstance(raw, dict):
        return str(_number(raw))
    kind = raw.get('type', '').split(':')[-1]
    if kind == 'constant' or 'value' in raw:
        return _provider(raw['value'])
    if kind == 'binomial':
        return f"binomial({_provider(raw['n'])},{_provider(raw['p'])})"
    if kind in ('uniform', ''):
        return _provider(raw['min']) + '–' + _provider(raw['max'])
    raise ValueError('unsupported number provider ' + kind)


def _rules(obj, plural, singular):
    values = obj.get(plural, [])
    return values + ([obj[singular]] if singular in obj else [])


def _loot_pool(pool, table, warn):
    rows = []
    weights = []

    def flatten(e, conditions, functions):
        typ = e['type'].split(':')[-1]
        conditions = conditions + _rules(e, 'conditions', 'condition')
        functions = _rules(e, 'functions', 'modifier') + functions
        if typ in ('alternatives', 'group', 'sequence'):
            for child in e['children']:
                flatten(child, conditions, functions)
            return
        weight = max(0, _number(e.get('weight', 1)))
        weights.append(weight)
        if typ == 'empty':
            return
        if typ not in ('item', 'tag', 'loot_table'):
            warn('unsupported loot entry ' + typ)
            return
        ref = _id(e.get('name', e.get('value')))
        chance, labels, mods, count = weight, [], [], None
        for rule in conditions:
            label = (rule.get('condition') or rule['type']).split(':')[-1]
            if label in ('random_chance', 'random_chance_with_enchanted_bonus'):
                base = _number(rule['chance'] if label == 'random_chance' else rule['unenchanted_chance'])
                if not 0 <= base <= 1:
                    raise ValueError('chance outside [0,1]')
                chance *= base
                label += f' {base * 100:g}%'
            if label == 'match_tool':
                tool = rule.get('predicate', {}).get('items', rule.get('predicate', {}).get('item'))
                if tool:
                    label += ': ' + ', '.join(tool if isinstance(tool, list) else [tool]).replace('minecraft:', '')
            labels.append(label)
        for fn in functions:
            label = (fn.get('function') or fn['type']).split(':')[-1]
            if label == 'set_count':
                count = _provider(fn['count'])
                label += ' ' + count
            mods.append(label)
        if typ == 'loot_table':  # No table-id field in v6.
            mods.append('loot_table: ' + ref)
        rows.append(dict(item=ref if typ == 'item' else None, tag=ref if typ == 'tag' else None,
                         weight=weight, chance=chance, count=count, conditions=labels, functions=mods))

    for entry in pool['entries']:
        try:
            flatten(entry, _rules(pool, 'conditions', 'condition'),
                    _rules(pool, 'functions', 'modifier') + _rules(table, 'functions', 'modifier'))
        except _ERRORS as exc:
            warn(str(exc))
    total = sum(weights)
    for row in rows:
        row['chance'] = row['chance'] / total if total else 0
    return dict(rolls=_provider(pool.get('rolls', 1)), entries=rows)


_ERRORS = (ValueError, TypeError, KeyError, IndexError, AttributeError, OSError, RecursionError, OverflowError, zipfile.BadZipFile)
_KINDS = {'items': 'item', 'blocks': 'block', 'entity_types': 'entity_type'}


@contextmanager
def _guard(warnings, location):
    try:
        yield
    except _ERRORS as exc:
        warnings.append(f'{location}: {str(exc)[:160]}')


def _tag_values(data):
    refs = []
    for entry in data['values']:
        value = entry['id'] if isinstance(entry, dict) else entry
        refs.append('#' + _id(value[1:]) if value.startswith('#') else _id(value))
    return refs


def _tags(layers, assets, out):
    cache = {}

    def values(kind, rid):
        key = (kind, rid)
        if key not in cache:
            refs = []
            records = layers.get(key, [])
            if not any(replace for _, replace, _ in records):
                ns, name = rid.split(':')
                for folder in [kind, *(p for p, k in _KINDS.items() if k == kind)]:
                    raw = assets._vanilla(f'data/{ns}/tags/{folder}/{name}.json')
                    if raw:
                        refs = _tag_values(json.loads(raw))
                        break
                else:
                    if not records:
                        out['warnings'].append(f'Unresolved tag #{rid} ({kind})')
            for _, replace, extra in records:
                refs = extra[:] if replace else refs + extra
            cache[key] = list(dict.fromkeys(refs))
        return cache[key]

    for (kind, rid), records in sorted(layers.items()):
        path = records[-1][0]
        try:
            resolved, visited = {}, set()

            def visit(key, active):
                if key in active:
                    out['warnings'].append('Tag cycle at #' + key)
                elif key not in visited:
                    visited.add(key)
                    for value in values(kind, key):
                        if value.startswith('#'):
                            visit(value[1:], active | {key})
                        else:
                            resolved[value] = None
            visit(rid, set())
            label = kind if kind in _KINDS.values() else 'other'
            out['tags'].append(dict(id=rid, kind=label, values=values(kind, rid), resolved=list(resolved),
                                    path=path, source=dict(path=path, line=1), modules=[]))
        except _ERRORS as exc:
            out['warnings'].append(f'{path}: {exc}')


def _resources(repo, assets, lang, out, spawns):
    layers = {}
    folders = {'item', 'items', 'loot_table', 'loot_tables', 'tags', 'advancement', 'advancements', 'neoforge'}
    for asset in reversed(assets.roots()):
        for root in (asset, asset.with_name('data')):
            for folder in sorted(root.glob('*/*')):
                kind = folder.name
                if kind not in (('items',) if root == asset else folders):
                    continue
                base = folder / 'biome_modifier' if kind == 'neoforge' else folder
                for f in sorted(base.rglob('*.json')):
                    path = f.relative_to(repo).as_posix()
                    common = dict(source=dict(path=path, line=1), modules=[])
                    try:
                        data = json.loads(f.read_bytes())
                        if not isinstance(data, dict):
                            raise ValueError('expected a JSON object')
                        ns = folder.parent.name
                        name = f.relative_to(base).with_suffix('').as_posix()
                        rid = _id(f'{ns}:{name}')
                        if kind.startswith('loot_table'):
                            pools = []
                            for i, pool in enumerate(data.get('pools', [])):
                                def warn(msg):
                                    out['warnings'].append(f'{path} pool {i + 1}: {msg}')
                                try:
                                    pools.append(_loot_pool(pool, data, warn))
                                except _ERRORS as exc:
                                    warn(str(exc))
                            out['lootTables'].append(dict(id=rid, path=path, type=data.get('type'), pools=pools, **common))
                        elif kind == 'tags':
                            registry, name = name.split('/', 1)
                            key = (_KINDS.get(registry, registry), _id(f'{ns}:{name}'))
                            layers.setdefault(key, []).append((path, data.get('replace', False), _tag_values(data)))
                        elif kind.startswith('advancement'):
                            display = data.get('display', {})
                            title, icon = display.get('title'), display.get('icon', {})
                            if isinstance(title, dict):
                                title = title.get('text', lang.get(title.get('translate'), title.get('translate')))
                            out['advancements'].append(dict(id=rid, path=path, title=title, parent=data.get('parent'),
                                icon=icon.get('id', icon.get('item')), criteria=list(data['criteria']), **common))
                        elif kind == 'neoforge' and data.get('type', '').endswith(':add_spawns'):
                            entries = data['spawners']
                            for spawn in entries if isinstance(entries, list) else [entries]:
                                biomes = data['biomes']
                                spawns.setdefault(_id(spawn['type']), []).append('群系 ' + ', '.join(
                                    biomes if isinstance(biomes, list) else [biomes]))
                        elif kind in ('item', 'items'):
                            food = data.get('components', {}).get('minecraft:food')
                            if food is not None:
                                nutrition, saturation = food.get('nutrition'), food.get('saturation')
                                out['foods'].append(dict(item=rid, nutrition=_number(nutrition) if nutrition is not None else None,
                                    saturation=_number(saturation) if saturation is not None else None,
                                    alwaysEdible=bool(food.get('can_always_eat')), effects=[json.dumps(e, ensure_ascii=False)
                                    for e in food.get('effects', [])], **common))
                    except _ERRORS as exc:
                        out['warnings'].append(f'{path}: {exc}')
    _tags(layers, assets, out)


# Keep quoted literals for registrations, but ignore punctuation inside them when balancing scopes.
_LEX = re.compile(r'"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|//[^\n]*|/\*[\s\S]*?\*/')
_NUM = r'[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[fFdDlL]?'
_REG = re.compile(r'\b(?:(\w+)\s*=\s*)?(\w+)\s*\.\s*(register\w*)\s*\(\s*"([\w./:-]+)"')
_METHOD = re.compile(r'\bvoid\s+(\w+)\s*\(\s*(?:final\s+)?([\w.]+)(?:\s*<[^()]*>)?\s+\w+\s*\)\s*(?:throws\s+[\w., ]+)?\s*\{')


def _lex(text):
    blank = lambda s: re.sub(r'[^\n]', ' ', s)
    src = _LEX.sub(lambda m: blank(m[0]) if m[0].startswith('/') else m[0], text)
    mask = _LEX.sub(lambda m: blank(m[0]), src)
    stack, ends = [], {}
    for match in re.finditer(r'[(){}]', mask):
        char, pos = match[0], match.start()
        if char in '({':
            stack.append(pos)
        elif stack and mask[stack[-1]] == {')': '(', '}': '{'}[char]:
            ends[stack.pop()] = pos
        else:
            raise ValueError('unbalanced Java delimiters')
    if stack:
        raise ValueError('unbalanced Java delimiters')
    return src, mask, ends


def _sources(repo, warnings):
    files = []
    for directory, dirs, names in os.walk(repo):
        dirs[:] = sorted(d for d in dirs if d not in {'build', 'target', 'out', 'resources', 'node_modules'} and not d.startswith('.'))
        folder = Path(directory)
        if '/src/main/java/' not in '/' + folder.relative_to(repo).as_posix() + '/':
            continue
        for name in sorted(names):
            if name.endswith('.java'):
                f = folder / name
                path = f.relative_to(repo).as_posix()
                try:
                    files.append((path, *_lex(f.read_text('utf-8-sig'))))
                except _ERRORS as exc:
                    warnings.append(f'{path}: {exc}')
    return files


def _source(path, src, pos):
    return dict(path=path, line=1 + src.count('\n', 0, pos))


def _chance(body, constants, ends, start, drops):
    result, linked = [], []
    operand = rf'(?:{_NUM}|[A-Z_]\w*)'
    draw = r'\bnext(Float|Double|Int)\s*\(\s*(\w*)\s*\)'
    cmp = r'\s*(<=|>=|==|!=|<|>)\s*'
    left = rf'({operand}){cmp}(?:\w+(?:\(\))?\.)*{draw}'
    for m in re.finditer(rf'{draw}{cmp}({operand})\b|{left}', body):
        typ, bound, op, rhs = m.groups()[:4]
        if typ is None:
            rhs, op, typ, bound = m.groups()[4:]
            op = op.translate(str.maketrans('<>', '><'))
        cut = _number(constants.get(rhs, rhs))
        if typ == 'Int':
            n = int(constants.get(bound, bound))
            if n <= 0:
                raise ValueError('invalid random bound')
            equal = int(0 <= cut < n and cut == int(cut))
            hits = {'<': math.ceil(cut), '<=': math.floor(cut)+1, '==': equal, '!=': n-equal,
                    '>': n-math.floor(cut)-1, '>=': n-math.ceil(cut)}[op]
            prob = max(0, min(n, hits)) / n
        elif op in ('<', '<=', '>', '>='):
            prob = max(0, min(1, cut))
            if op.startswith('>'):
                prob = 1 - prob
        else:
            continue
        governs = False
        for test in reversed(list(re.finditer(r'\bif\s*\(', body[:m.start()]))):
            close = ends[start + test.end()-1] - start
            if close < m.end():
                continue
            condition = body[test.end():close]
            branch = close + 1
            while branch < len(body) and body[branch].isspace():
                branch += 1
            limit = ends[start+branch]-start if body[branch:branch+1] == '{' else body.find(';', branch)
            if re.search(r'!\(\s*(?:\w+(?:\(\))?\.)*$', body[test.end():m.start()]):
                prob = 1 - prob
            if re.match(r'\{?\s*return\s*;', body[branch:]):
                prob = 1 - prob
                governs = ('&&' not in condition and all(p > limit for p in drops)
                           and body[:test.start()].count('{') == body[:test.start()].count('}'))
            else:
                governs = '||' not in condition and all(branch <= p < limit for p in drops)
            break
        label = f'{prob * 100:g}%'
        result.append(label)
        if governs:
            linked.append(label)
    return list(dict.fromkeys(result)), linked


def _handler(path, mask, ends, method, event, pos, start, fields, constants, lang, warnings):
    stop = ends[start-1]
    body = mask[start:stop]
    drop_call = r'\b(?:popResource\w*|spawnAtLocation|dropItem)\s*\(|\.getDrops\(\)\.add\(|\bnew\s+ItemEntity\s*\('
    calls = list(re.finditer(drop_call, body))
    try:
        chances, linked = _chance(body, constants, ends, start, [m.start() for m in calls])
    except _ERRORS as exc:
        warnings.append(f'{path} {method}: {exc}')
        chances, linked = [], []
    def ids(owner):
        return list(dict.fromkeys('minecraft:' + v.lower() for v in re.findall(r'\b' + owner + r'\.([A-Z_0-9]+)\b', body)))
    blocks, items, entities = ids('Blocks'), ids('Items'), ids('EntityTypes?')
    tags = ['#' + v for v in ids('(?:Block|Item|EntityType)Tags')]
    for field, tag in fields.get('tag', {}).items():
        if re.search(r'\b' + field + r'\b', body):
            tags.append('#' + tag)
    is_drop = bool(calls)
    outputs = []
    stacks = {m[1]: body[m.end():ends[start+m.end()-1]-start] for m in
              re.finditer(r'\b(\w+)\s*=\s*new\s+ItemStack\s*\(', body)}
    for call in calls:
        args = body[call.end():ends[start + call.end()-1]-start]
        args += ' ' + ' '.join(stacks[v] for v in re.findall(r'\b\w+\b', args) if v in stacks)
        for ref in re.finditer(r'(?:(\w+)\.)?([A-Z][A-Z_0-9]*)\b', args):
            owner, field = ref.groups()
            rid = 'minecraft:' + field.lower() if owner == 'Items' else fields.get('item', {}).get(field)
            if rid and rid not in outputs:
                outputs.append(rid)
    for kind, refs in [('item', items), ('block', blocks), ('entity', entities)]:
        for field in re.findall(r'\b([A-Z][A-Z_0-9]*)\.(?:get|toStack)\(', body):
            if rid := fields.get(kind, {}).get(field):
                if rid not in refs:
                    refs.append(rid)
    items = list(dict.fromkeys(items + outputs))
    excludes, modes = [], []
    player_break = re.search(r'!\(\s*\w+\.getBreaker\(\)\s+instanceof\s+ServerPlayer\b[^;]*?return;', body)
    if player_break:
        excludes += ['自然腐烂', '爆炸']
    if re.search(r'(?:if\s*\(|\|\|)\s*\w+\.(?:preventsBlockDrops|isCreative)\(\)[^;{]*\{?\s*return;', body):
        excludes.append('创造模式')
        if player_break and 'preventsBlockDrops' in body:
            modes = ['生存或冒险']
    if re.search(r'(?:isExplosion\(\)|instanceof\s+\w*Explosion\w*)[^;{]*\{?\s*return;', body) and '爆炸' not in excludes:
        excludes.append('爆炸')
    rules = re.findall(r'GameRules\.(\w+)', body)
    if re.search(r'!\w+\.getGameRules\(\)\.get\(GameRules\.BLOCK_DROPS\)', body):
        excludes.append('关闭方块掉落')
    if re.search(r'\|\|\s*\w+\.restoringBlockSnapshots', body):
        excludes.append('还原方块快照')
    kind = 'drop' if is_drop else 'interaction' if 'Interact' in event else 'tick' if 'Tick' in event else 'event'
    summary = f'处理 {event} 事件'
    if is_drop:
        summary = ('破坏 ' + '、'.join(_name(lang, 'block', b) for b in blocks) + ' 时'
                   if blocks and ('Break' in event or 'BlockDrops' in event) else event + ' 中')
        summary += ' ' + (linked[0] + ' ' if len(linked) == 1 else '') + '掉落'
        summary += ' ' + '、'.join(_name(lang, 'item', v) for v in outputs) if outputs else '物品'
    facts = [dict(label=k, value='、'.join(v)) for k, v in (
        ('事件', [event]), ('方块', blocks), ('物品', items), ('实体', entities), ('标签', tags), ('概率', chances),
        ('掉落', outputs if is_drop else []), ('模式', modes), ('排除', excludes), ('游戏规则', rules)) if v]
    return dict(id=hashlib.sha256(f'{path}#{method}({event})'.encode()).hexdigest()[:16], kind=kind, event=event,
                summary=summary, facts=facts, items=items, blocks=blocks, entities=entities,
                source=_source(path, mask, pos), modules=[])


def _entity(src, mask, ends, start, stop):
    body = mask[start:stop]
    attrs = [dict(name=name, value=_number(v)) for name, v in re.findall(
        rf'\.add\(\s*Attributes\.(\w+)\s*,\s*({_NUM})\s*\)', body)]
    goals = []
    for m in re.finditer(r'\b(goal|target)Selector\s*\.addGoal\(\s*(\d+)\s*,\s*new\s+([\w.]+)(?:<[^>]*>)?\s*\(', body):
        pos = start + m.end()
        goals.append(dict(selector=m[1], priority=int(m[2]), goal=m[3], args=_short(src[pos:ends[pos-1]])))
    return attrs, sorted(goals, key=lambda g: (g['selector'], g['priority']))


def _food(builder, rid, source):
    # Slice only the builder chain so the nested effect calls are balanced.
    builder = builder[:builder.index('.build(')] if '.build(' in builder else builder
    _, mask, ends = _lex(builder)
    def prop(key):
        match = re.search(r'\.' + key + rf'\s*\(\s*({_NUM})\s*\)', mask)
        if not match and '.' + key in mask:
            raise ValueError('nonliteral food ' + key)
        return _number(match[1]) if match else None
    effects = [_short(builder[m.end():ends[m.end()-1]]) for m in re.finditer(r'\.effect\s*\(', mask)]
    return dict(item=rid, nutrition=prop('nutrition'), saturation=prop('saturationModifier'), effects=effects,
                alwaysEdible=bool(re.search(r'\.alwaysEdible\s*\(', mask)), source=source, modules=[])


def _java(files, out, lang, spawns):
    namespaces, listeners, classes, fields, registrations, builders = {}, set(), {}, {}, [], {}
    module = lambda path: path.split('src/main/java/')[0]
    for path, src, mask, ends in files:
        for m in re.finditer(r'\b(?:MOD_ID|MODID)\s*=\s*"([\w.-]+)"|@Mod\(\s*"([\w.-]+)"', src):
            namespaces[module(path)] = m[1] or m[2]
        owner = Path(path).stem
        for m in re.finditer(r'\b(?:EVENT_BUS|\w*[Bb]us)\.addListener\(\s*(\w+)::(\w+)\s*\)', mask):
            listeners.add((module(path), owner if m[1] == 'this' else m[1], m[2]))
        for m in re.finditer(r'\bclass\s+(\w+)[^;{}]*\{', mask):
            classes[module(path), m[1]] = (path, src, mask, ends, m.start(), ends[m.end()-1])
        for m in re.finditer(r'\b(\w+)\s*=\s*new\s+FoodProperties\.Builder\(\)', mask):
            builders[module(path), m[1]] = src[m.end():src.find(';', m.end())]
    for path, src, mask, ends in files:
        mod = module(path)
        symbols = fields.setdefault(mod, {})
        for m in re.finditer(r'\b(\w+)\s*=\s*TagKey\.create\([^;]+?,\s*(?:ResourceLocation|Identifier)'
                             r'(?:\.\w+)?\(\s*(?:"([\w.:-]+)"|(\w+(?:\.MOD_ID)?))'
                             r'(?:\s*,\s*"([\w./-]+)")?\s*\)\s*\)', src):
            ns = m[2] or namespaces.get(mod)
            if ns:
                tag = ns + ':' + m[4] if m[4] else (m[2] if m[2] else None)
                if tag:
                    with _guard(out['warnings'], path):
                        symbols.setdefault('tag', {})[m[1]] = _id(tag)
        for m in _REG.finditer(src):
            field, registry, method, name = m.groups()
            literal = re.search(r'\b' + registry + r'\s*=\s*DeferredRegister\.create\w*\([^;]*?"([\w.-]+)"', src)
            ns = literal[1] if literal else namespaces.get(mod)
            if not ns and ':' not in name:
                out['warnings'].append(f'{path}: unknown namespace for {name}')
                continue
            rid = name if ':' in name else ns + ':' + name
            pos = src.index('(', m.start(), m.end())
            if pos not in ends:  # Text inside a Java string literal.
                continue
            args = src[m.end():ends[pos]]
            if method == 'registerEntityType' or 'EntityType.Builder' in args or registry in ('ENTITIES', 'ENTITY_TYPES'):
                kind = 'entity'
            elif 'Item' in method or 'ITEM' in registry.upper() or 'new Item(' in args:
                kind = 'item'
            elif 'Block' in method or registry.upper() == 'BLOCKS':
                kind = 'block'
            else:
                continue
            registrations.append((mod, kind, rid, args, _source(path, src, m.start())))
            if field:
                symbols.setdefault(kind, {})[field] = rid
    for mod, kind, rid, args, source in registrations:
        if 'spawnEgg(' in args or 'SpawnEggItem' in args:
            for symbol in re.findall(r'\b([A-Z][A-Z_0-9]*)\b', args):
                if target := fields[mod].get('entity', {}).get(symbol):
                    spawns.setdefault(target, []).append('刷怪蛋 ' + rid)
        if kind == 'entity':
            ctor = re.search(r'(\w+)\s*::\s*new|new\s+(\w+)\s*\(', args)
            cls = classes.get((mod, ctor[1] or ctor[2])) if ctor else None
            attrs, goals = [], []
            if cls:
                path, src, mask, ends, pos, end = cls
                with _guard(out['warnings'], path):
                    attrs, goals = _entity(src, mask, ends, pos, end)
                source = _source(path, src, pos)
            else:
                out['warnings'].append(f'{rid}: entity class unresolved')
            out['entities'].append(dict(id=rid, name=_name(lang, 'entity', rid), attributes=attrs, goals=goals,
                                        spawn=None, source=source, modules=[]))
        if re.search(r'\.food\(|DataComponents\.FOOD', args):
            builder = args.split('FoodProperties.Builder', 1)[1] if 'FoodProperties.Builder' in args else next((chain for (key, sym), chain in builders.items()
                if key == mod and re.search(r'\b' + sym + r'\b', args)), None)
            if builder is None:
                out['warnings'].append(f'{rid}: food builder unresolved')
                continue
            with _guard(out['warnings'], rid):
                out['foods'].append(_food(builder, rid, source))
    for ent in out['entities']:
        ent['spawn'] = '；'.join(spawns.get(ent['id'], [])) or None
    found = set()
    for path, src, mask, ends in files:
        constants = dict(re.findall(rf'\bfinal\s+(?:int|float|double|long)\s+(\w+)\s*=\s*({_NUM})\s*;', mask))
        def handler(method, event, pos, start):
            with _guard(out['warnings'], path):
                out['codeMechanics'].append(_handler(path, mask, ends, method, event, pos, start,
                    fields.get(module(path), {}), constants, lang, out['warnings']))
        for m in _METHOD.finditer(mask):
            prefix = mask[max(mask.rfind(c, 0, m.start()) for c in ';{}')+1:m.start()]
            ref = (module(path), Path(path).stem, m[1])
            if '@SubscribeEvent' in prefix or ref in listeners:
                found.add(ref)
                handler(m[1], m[2], m.start(), m.end())
        for m in re.finditer(r'\b(?:EVENT_BUS|\w*[Bb]us)\.addListener\(\s*\(\s*([\w.]+)\s+\w+\s*\)\s*->\s*\{', mask):
            handler(f'lambda@{mask.count(chr(10), 0, m.start())+1}', m[1], m.start(), m.end())
        if 'ModConfigSpec' in mask:
            for m in re.finditer(r'\.define(?:InRange|Enum)?\(\s*"([^"]+)"\s*,\s*', src):
                end = ends.get(src.index('(', m.start()))
                if end is None:
                    continue
                raw = src[m.end():end]
                default = re.match(r'"(?:\\.|[^"\\])*"|[^,]+', raw)
                prefix = src[src.rfind(';', 0, m.start())+1:m.start()]
                comment = re.findall(r'\.comment\(\s*"((?:\\.|[^"\\])*)"', prefix)
                if default:
                    out['configs'].append(dict(file=path, key=m[1], default=default[0].strip(),
                        comment=' '.join(comment) or None, source=_source(path, src, m.start()), modules=[]))
    for mod, owner, method in sorted(listeners - found):
        out['warnings'].append(f'{mod}{owner}::{method}: listener unresolved')


def extract(repo: Path, assets, lang: dict) -> dict:
    out = {k: [] for k in ('lootTables', 'codeMechanics', 'entities', 'foods', 'tags', 'advancements', 'configs', 'warnings')}
    spawns = {}
    _resources(repo, assets, lang, out, spawns)
    component_foods = {row['item']: row for row in out['foods']}
    _java(_sources(repo, out['warnings']), out, lang, spawns)
    foods = {row['item']: row for row in out['foods']}
    out['foods'] = list((foods | component_foods).values())
    out['warnings'] = list(dict.fromkeys(out['warnings']))
    return out


def _regressions():
    pool = json.loads('''{"rolls":{"type":"uniform","min":1,"max":3},"entries":[
      {"type":"item","name":"a","weight":3,"conditions":[{"condition":"random_chance","chance":0.5}]},
      {"type":"group","children":[{"type":"tag","name":"b"}]}]}''')
    warnings = []
    loot = _loot_pool(pool, {}, warnings.append)
    assert loot['rolls'] == '1–3' and [r['chance'] for r in loot['entries']] == [0.375, 0.25]
    assert loot['entries'][1]['tag'] == 'minecraft:b' and not warnings
    src, mask, ends = _lex('''@SubscribeEvent void harvest(BlockEvent.BreakEvent event) {
        if (event.random.nextInt(20)==0) Block.popResource(level,pos,new ItemStack(Items.APPLE));
    }''')
    method = _METHOD.search(mask)
    row = _handler('Example.java', mask, ends, *method.groups(), method.start(), method.end(), {}, {}, {}, warnings)
    assert row['kind'] == 'drop' and row['items'] == ['minecraft:apple'] and '5%' in row['summary']
    src, mask, ends = _lex('''class Soldier { static Builder createAttributes() {
        return Mob.createMobAttributes().add(Attributes.MAX_HEALTH, 24).add(Attributes.MOVEMENT_SPEED, .25F);
    }}''')
    attrs, _ = _entity(src, mask, ends, 0, len(src))
    assert {a['name']: a['value'] for a in attrs} == {'MAX_HEALTH': 24, 'MOVEMENT_SPEED': .25}


if __name__ == '__main__':
    import sys
    import time
    sys.dont_write_bytecode = True
    from assets import Assets
    from mcdata import load_lang

    _regressions()
    repo = Path(sys.argv[1] if len(sys.argv) > 1 else '../RegionMemes').resolve()
    version = next((m[1] for f in sorted(repo.glob('*/gradle.properties'))
                    if (m := re.search(r'^minecraft_version=(\S+)', f.read_text('utf-8-sig'), re.M))), '')
    assets = Assets(repo, Path(__file__).resolve().parent, None, version, None)
    lang = load_lang(repo, assets)
    start = time.perf_counter()
    result = extract(repo, assets, lang)
    print(f'3 regression cases passed; extraction {time.perf_counter() - start:.3f} s')
    print('  '.join(f'{k}={len(v)}' for k, v in result.items()))
    for row in result['codeMechanics']:
        if 'democore:seed_bag' in row['items'] and row['kind'] == 'drop':
            print(row['summary'], '  '.join(f"{f['label']}={f['value']}" for f in row['facts']))
    for row in result['entities']:
        if 'soldier' in row['id']:
            print(row['id'], row['name'], row['spawn'], row['attributes'], row['goals'])
    for row in result['foods']:
        print(row['item'], {k: row[k] for k in ('nutrition', 'saturation', 'effects', 'alwaysEdible')})
    for message in result['warnings']:
        print('Warning:', message)

// 玩法机制 view: what the mod's rules actually are (CONTRACT.md "Gameplay mechanics (v6)").
//   const view = renderMechanics(container, mechanics, ctx, { section: "生物" | "mobs" });
//   view.update(nextMechanics)   // keeps scroll position, search, module filter and opened tags
//   view.focus("进度")           // scroll to a section
//   view.destroy()
// ctx = { t, itemIcon(id), itemName(id), openFile(path, line), openEntity(id), openRecipe(id) }; every member optional.
// All text goes through ctx.t(key, vars) with FALLBACK (exported as MECHANICS_STRINGS) when a key is missing.
import {
  FALLBACK, makeT, h, s, nsOf, pathOf, fn, shortPath, fmtPct, fmtNum, Icons, meter, hearts, shanks, SPRITE_BAR_PX,
  condLabel, effectLabel, attrKey, goalGloss, layoutForest, fitText,
} from "./mechanics-parts.js";

export { FALLBACK as MECHANICS_STRINGS };

export const SECTIONS = [
  { key: "loot", zh: "掉落" }, { key: "code", zh: "事件与机制" }, { key: "mobs", zh: "生物" }, { key: "food", zh: "食物" },
  { key: "tags", zh: "标签" }, { key: "adv", zh: "进度" }, { key: "config", zh: "配置项" },
];
const KINDS = new Set(["event", "drop", "interaction", "tick", "other"]);
// Fixed per-attribute scales; `ref` is the vanilla zombie value drawn as a tick.
const STAT = {
  movement_speed: { max: 0.5, ref: 0.23 }, attack_damage: { max: 20, ref: 3 }, armor: { max: 30, ref: 2 },
  armor_toughness: { max: 20 }, knockback_resistance: { max: 1, pct: true }, follow_range: { max: 64, ref: 35, blocks: true },
};
const ORDER = ["max_health", "movement_speed", "attack_damage", "armor", "armor_toughness", "knockback_resistance", "follow_range"];
const ID_RE = /^#?([a-z0-9_.-]+:[a-z0-9_/.-]+)(.*)$/;

const arr = (v) => (Array.isArray(v) ? v : []);
const bare = (id) => String(id ?? "").replace(/^minecraft:/, "");
const resPath = (p) => String(p || "").replace(/^.*?src\/main\/resources\//, "");
function norm(m) {
  const o = m && typeof m === "object" ? m : {};
  const k = ["lootTables", "codeMechanics", "entities", "foods", "tags", "advancements", "configs", "warnings"];
  return Object.fromEntries(k.map((x) => [x, arr(o[x])]));
}
const ENTITY_GLYPH = () => s("svg", { class: "mx-glyph", viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true" },
  s("rect", { x: 5, y: 1.5, width: 6, height: 6, rx: 1.2, fill: "currentColor" }),
  s("path", { d: "M3 15v-3.2C3 10 4.4 8.8 6.2 8.8h3.6C11.6 8.8 13 10 13 11.8V15z", fill: "currentColor", opacity: ".75" }));
const SEARCH_GLYPH = () => s("svg", { class: "mx-glyph", viewBox: "0 0 16 16", width: 14, height: 14, "aria-hidden": "true" },
  s("circle", { cx: 6.8, cy: 6.8, r: 4.6, fill: "none", stroke: "currentColor", "stroke-width": 1.4 }),
  s("path", { d: "M10.3 10.3 14 14", stroke: "currentColor", "stroke-width": 1.4, "stroke-linecap": "round" }));
const CHEVRON = () => s("svg", { class: "mx-chev", viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true" },
  s("path", { d: "M6 4l4 4-4 4", fill: "none", stroke: "currentColor", "stroke-width": 1.4 }));

export function renderMechanics(container, mechanics, ctx = {}, opts = {}) {
  ctx = ctx || {};
  const t = makeT(ctx);
  const icons = new Icons(ctx);
  const st = { m: norm(mechanics), q: "", mod: "", open: new Map(), active: "loot", hold: 0, ents: new Map() };
  const call = (f, ...a) => { const g = fn(ctx[f]); if (g) try { g(...a); } catch (e) { console.error(e); } };

  // ---------- names, search, module filter ----------
  const name = (id) => {
    if (st.ents.has(id)) return st.ents.get(id);
    let n = null;
    try { n = fn(ctx.itemName) ? ctx.itemName(id) : null; } catch { n = null; }
    return n && n !== id ? String(n) : pathOf(id);
  };
  const hit = (...vals) => !st.q || vals.flat(Infinity).some((v) => v != null && String(v).toLowerCase().includes(st.q));
  const withNames = (ids) => arr(ids).flatMap((id) => [id, name(id)]);
  const owners = (c) => [...arr(c.items), ...arr(c.blocks), ...arr(c.entities)];
  /** true/false, or null when the entry has no module info and a module (not namespace) filter is active. */
  const modOk = (mods, ownerIds, file) => {
    if (!st.mod) return true;
    const [kind, val] = [st.mod.slice(0, st.mod.indexOf(":")), st.mod.slice(st.mod.indexOf(":") + 1)];
    if (kind === "mod") return mods === undefined ? null : arr(mods).includes(val);
    if (file != null) return String(file).startsWith(val);
    return arr(ownerIds).some((id) => nsOf(id) === val);
  };
  const codeHit = (c) => hit(c.event, c.summary, c.kind, c.source && c.source.path, arr(c.facts).map((f) => [f.label, f.value]), withNames(owners(c)));

  // ---------- shared bits ----------
  const loc = (src) => (src && src.path ? `${shortPath(src.path)}${src.line ? ":" + src.line : ""}` : "");
  function srcLink(path, line, label, cls = "") {
    if (!path) return null;
    return h("button", { type: "button", class: `mx-src ${cls}`.trim(), title: `${path}${line ? ":" + line : ""}`, onclick: () => call("openFile", path, line || 1) }, label);
  }
  const codeSrc = (src, big) => src && srcLink(src.path, src.line, big ? t("mechanics.openSource", { loc: loc(src) }) : loc(src));
  const modChips = (mods) => arr(mods).map((m) => h("button", {
    type: "button", class: "mx-mod", text: m, title: t("mechanics.filter.title"),
    onclick: () => { st.mod = `mod:${m}`; sel.value = st.mod; render(); },
  }));
  function itemLabel(id, { cls = "", sub = true } = {}) {
    const open = fn(ctx.openRecipe);
    return h("span", { class: `mx-name ${cls}`.trim(), title: id },
      h(open ? "button" : "span", { type: open ? "button" : null, class: open ? "mx-nm link" : "mx-nm", text: name(id), onclick: open ? () => call("openRecipe", id) : null }),
      sub ? h("span", { class: "mx-sub-id", text: id }) : null);
  }
  function refChip(id, kind) {
    const ent = kind === "entity" || st.ents.has(id);
    return h("button", {
      type: "button", class: `mx-ref ${ent ? "ent" : kind || "item"}`, title: id,
      onclick: () => (ent ? call("openEntity", id) : call("openRecipe", id)),
    }, ent ? ENTITY_GLYPH() : icons.el(id, 16), h("span", { text: name(id) }));
  }
  const condChip = (c) => { const { label, raw } = condLabel(t, c); return h("span", { class: "mx-chip cond", text: label, title: raw }); };
  const placeholder = (kind, text = "") => h("span", { class: `mx-ico-ph ${kind}`, text, "aria-hidden": "true" });

  // ---------- 掉落 ----------
  function buildLoot() {
    const drops = st.m.codeMechanics.filter((c) => c.kind === "drop");
    const cards = [];
    let count = 0;
    for (const tb of st.m.lootTables) {
      if (!modOk(tb.modules, [tb.id])) continue;
      const whole = hit(tb.id, tb.path, tb.type);
      const pools = arr(tb.pools).map((p) => ({ p, entries: arr(p.entries).filter((e) => whole || hit(e.item, e.item && name(e.item), e.tag, e.conditions, e.functions)) }));
      if (!whole && !pools.some((x) => x.entries.length)) continue;
      cards.push(lootCard(tb, pools)); count++;
    }
    const ds = drops.filter((c) => modOk(c.modules, owners(c)) && codeHit(c));
    if (ds.length) { cards.push(codeDropCard(ds)); count += ds.length; }
    return { count, total: st.m.lootTables.length + drops.length, el: cards.length ? h("div", { class: "mx-cols" }, cards) : null };
  }
  function lootCard(tb, pools) {
    const type = tb.type ? t(`mechanics.loot.type.${pathOf(tb.type)}`) || pathOf(tb.type) : null;
    return h("article", { class: "mx-card mx-loot" },
      h("div", { class: "mx-card-head" },
        type && h("span", { class: "mx-type", text: type, title: tb.type }),
        h("span", { class: "mx-id sel", text: tb.id }),
        h("span", { class: "mx-grow" }), modChips(tb.modules)),
      srcLink(tb.path, 1, resPath(tb.path), "mx-path"),
      pools.map(({ p, entries }, i) => {
        if (!entries.length) return null;
        const total = arr(p.entries).reduce((a, e) => a + (Number(e.weight) || 0), 0);
        return [
          h("div", { class: "mx-pool-head" },
            h("b", { text: t("mechanics.loot.pool", { n: i + 1 }) }),
            h("span", { text: t("mechanics.loot.rolls", { rolls: p.rolls ?? "1" }) }),
            arr(p.entries).length > 1 ? h("span", { text: t("mechanics.loot.totalWeight", { w: fmtNum(total) }) }) : null),
          h("div", { class: "mx-rows" }, entries.map((e) => lootRow(e, total))),
        ];
      }));
  }
  function lootRow(e, total) {
    const kind = e.item ? "item" : e.tag ? "tag" : "empty";
    const nm = kind === "item" ? itemLabel(e.item)
      : kind === "tag" ? h("span", { class: "mx-name" }, h("span", { class: "mx-nm mono", text: `#${e.tag}` }))
        : h("span", { class: "mx-name" }, h("span", { class: "mx-nm dim", text: t("mechanics.loot.empty") }));
    const chips = [...arr(e.conditions).map(condChip),
      ...arr(e.functions).filter((f) => !/set_count/.test(f)).map((f) => h("span", { class: "mx-chip fn", text: bare(f), title: f }))];
    const pct = fmtPct(e.chance);
    return h("div", { class: `mx-row ${kind}` },
      kind === "item" ? icons.el(e.item, 24) : placeholder(kind, kind === "tag" ? "#" : ""),
      nm,
      h("span", { class: "mx-w", text: e.weight != null ? fmtNum(e.weight) : "", title: t("mechanics.loot.weightTip", { w: e.weight, total: fmtNum(total) }) }),
      meter(e.chance, { cls: kind === "empty" ? "muted" : "", tip: t("mechanics.loot.chanceTip", { p: pct }) }),
      h("span", { class: "mx-pct", text: pct }),
      h("span", { class: "mx-cnt", text: e.count ? `×${e.count}` : "" }),
      chips.length ? h("div", { class: "mx-row-chips" }, chips) : null);
  }
  const factOf = (c, re) => arr(c.facts).find((f) => re.test(String(f.label)));
  function factChance(c) {
    const f = factOf(c, /概率|几率|chance|probab/i);
    if (!f) return null;
    const m = /([\d.]+)\s*%/.exec(f.value);
    if (m) return Math.min(1, parseFloat(m[1]) / 100);
    const v = parseFloat(f.value);
    return Number.isFinite(v) && v >= 0 && v <= 1 ? v : null;
  }
  function codeDropCard(list) {
    return h("article", { class: "mx-card mx-loot mx-codedrop" },
      h("div", { class: "mx-card-head" },
        h("span", { class: "mx-type code", text: t("mechanics.loot.codeTag") }),
        h("span", { class: "mx-id", text: t("mechanics.loot.code") })),
      h("div", { class: "mx-rows" }, list.map((c) => {
        const item = arr(c.items)[0], p = factChance(c), n = factOf(c, /数量|count/i);
        return h("div", { class: "mx-row code" },
          item ? icons.el(item, 24) : placeholder("empty"),
          item ? itemLabel(item) : h("span", { class: "mx-name" }, h("span", { class: "mx-nm", text: c.summary })),
          h("span", { class: "mx-w" }),
          p == null ? h("span", { class: "mx-meter none", title: t("mechanics.loot.noChance") }) : meter(p, { tip: t("mechanics.loot.chanceTip", { p: fmtPct(p) }) }),
          h("span", { class: "mx-pct", text: p == null ? "—" : fmtPct(p) }),
          h("span", { class: "mx-cnt", text: n && /^[\d\s–~-]+$/.test(n.value) ? `×${String(n.value).trim()}` : "" }),
          h("div", { class: "mx-row-chips" }, h("span", { class: "mx-row-sum", text: c.summary }), codeSrc(c.source)));
      })));
  }

  // ---------- 事件与机制 ----------
  function buildCode() {
    const list = st.m.codeMechanics.filter((c) => modOk(c.modules, owners(c)) && codeHit(c));
    return { count: list.length, total: st.m.codeMechanics.length, el: list.length ? h("div", { class: "mx-grid mx-grid-code" }, list.map(mechCard)) : null };
  }
  function factValue(v) {
    const m = ID_RE.exec(String(v ?? ""));
    if (!m || /\s/.test(m[1])) return h("dd", { text: v ?? "" });
    return h("dd", { title: m[1] }, h("span", { text: name(m[1]) }), h("span", { class: "mx-sub-id", text: m[1] }), m[2].trim() ? h("span", { class: "mx-fact-rest", text: m[2].trim() }) : null);
  }
  function mechCard(c) {
    const kind = KINDS.has(c.kind) ? c.kind : "other";
    const refs = [...arr(c.items).map((id) => refChip(id, "item")), ...arr(c.blocks).map((id) => refChip(id, "block")), ...arr(c.entities).map((id) => refChip(id, "entity"))];
    return h("article", { class: `mx-card mx-mech k-${kind}` },
      h("div", { class: "mx-mech-top" },
        h("span", { class: `mx-kind k-${kind}`, text: t(`mechanics.kind.${kind}`) }),
        c.event ? h("code", { class: "mx-event sel", text: c.event }) : null),
      h("p", { class: "mx-summary sel", text: c.summary || "" }),
      arr(c.facts).length ? h("dl", { class: "mx-facts sel" }, arr(c.facts).map((f) => [h("dt", { text: f.label }), factValue(f.value)])) : null,
      refs.length ? h("div", { class: "mx-refs" }, refs) : null,
      h("footer", { class: "mx-card-foot" }, codeSrc(c.source, true), h("span", { class: "mx-grow" }), modChips(c.modules)));
  }

  // ---------- 生物 ----------
  function buildMobs() {
    const list = st.m.entities.filter((e) => modOk(e.modules, [e.id]) &&
      hit(e.id, e.name, e.spawn, arr(e.attributes).map((a) => [a.name, t(`mechanics.attr.${attrKey(a.name)}`)]), arr(e.goals).map((g) => [g.goal, g.args, goalGloss(t, g.goal)])));
    return { count: list.length, total: st.m.entities.length, el: list.length ? h("div", { class: "mx-grid mx-grid-mobs" }, list.map(mobCard)) : null };
  }
  function mobCard(en) {
    return h("article", { class: "mx-card mx-mob" },
      h("div", { class: "mx-mob-head" },
        h("span", { class: "mx-mob-glyph" }, ENTITY_GLYPH()),
        h("div", { class: "mx-mob-title" }, h("h3", { text: en.name || pathOf(en.id) }), h("code", { class: "mx-sub-id sel", text: en.id })),
        h("span", { class: "mx-grow" }), modChips(en.modules),
        fn(ctx.openEntity) ? h("button", { type: "button", class: "mx-btn primary", text: t("mechanics.mob.preview"), onclick: () => call("openEntity", en.id) }) : null,
        en.source ? srcLink(en.source.path, en.source.line, t("mechanics.source"), "mx-btn") : null),
      en.spawn ? h("div", { class: "mx-spawn" }, h("span", { class: "mx-lbl", text: t("mechanics.mob.spawn") }), h("span", { class: "sel", text: en.spawn })) : null,
      h("div", { class: "mx-mob-body" }, statsBlock(en), goalsBlock(en)));
  }
  function statsBlock(en) {
    const attrs = arr(en.attributes).map((a) => ({ k: attrKey(a.name), raw: a.name, v: Number(a.value) }))
      .sort((a, b) => (ORDER.indexOf(a.k) + 1 || 99) - (ORDER.indexOf(b.k) + 1 || 99));
    const out = [];
    const other = [];
    for (const a of attrs) {
      const label = t(`mechanics.attr.${a.k}`) || a.raw;
      if (a.k === "max_health") {
        const H = hearts(a.v);
        out.push(h("div", { class: "mx-hp", title: a.raw },
          h("div", { class: "mx-hp-top" }, h("span", { class: "mx-lbl", text: label }), h("b", { text: fmtNum(a.v) }),
            h("span", { class: "mx-dim", text: t("mechanics.mob.hearts", { n: fmtNum(a.v / 2) }) })),
          H.el));
      } else if (STAT[a.k]) {
        const S = STAT[a.k];
        const val = S.pct ? fmtPct(a.v) : S.blocks ? t("mechanics.mob.blocks", { v: fmtNum(a.v) }) : fmtNum(a.v);
        out.push(h("div", { class: "mx-stat", title: a.raw }, h("span", { class: "mx-lbl", text: label }),
          meter(a.v / S.max, { cls: `st-${a.k}`, ref: S.ref ? S.ref / S.max : null, refTip: S.ref ? t("mechanics.mob.ref", { v: S.blocks ? t("mechanics.mob.blocks", { v: S.ref }) : S.ref }) : null }),
          h("b", { class: "mx-stat-v", text: val })));
      } else other.push(a);
    }
    if (other.length) out.push(h("dl", { class: "mx-kv" }, other.map((a) => [h("dt", { text: t(`mechanics.attr.${a.k}`) || a.raw, title: a.raw }), h("dd", { text: fmtNum(a.v) })])));
    return h("div", { class: "mx-stats" }, out);
  }
  function goalsBlock(en) {
    const g = arr(en.goals).slice().sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
    const row = (x) => {
      const gloss = goalGloss(t, x.goal), args = String(x.args || "").replace(/^\s*this\s*,?\s*/, "");
      return h("li", { class: "mx-goal" },
        h("span", { class: "mx-prio", text: x.priority ?? "?", title: t("mechanics.mob.priority", { n: x.priority ?? "?" }) }),
        h("span", { class: "mx-goal-main" },
          h("span", { class: `mx-goal-cls ${gloss ? "" : "custom"}`.trim(), text: x.goal }),
          gloss ? h("span", { class: "mx-goal-gloss", text: gloss }) : null,
          args ? h("code", { class: "mx-goal-args", text: args, title: x.args }) : null));
    };
    const list = (items, emptyKey, cls) => (items.length ? h("ol", { class: `mx-goal-list ${cls}` }, items.map(row)) : h("p", { class: "mx-none", text: t(emptyKey) }));
    return h("div", { class: "mx-goals" },
      h("h4", {}, h("span", { text: t("mechanics.mob.goals") }), h("code", { text: "goalSelector" })),
      list(g.filter((x) => x.selector !== "target"), "mechanics.mob.noGoals", "gs"),
      h("h4", {}, h("span", { text: t("mechanics.mob.targets") }), h("code", { text: "targetSelector" })),
      list(g.filter((x) => x.selector === "target"), "mechanics.mob.noTargets", "ts"));
  }

  // ---------- 食物 ----------
  function buildFood() {
    const unf = st.mod.startsWith("mod:");
    const list = st.m.foods.filter((f) => (unf || modOk(undefined, [f.item])) && hit(withNames([f.item]), arr(f.effects), arr(f.effects).map((e) => effectLabel(t, e).name)));
    return { count: list.length, total: st.m.foods.length, note: unf, el: list.length ? h("div", { class: "mx-grid mx-grid-food" }, list.map(foodCard)) : null };
  }
  function foodCard(f) {
    // A JSON food component stores absolute saturation; FoodProperties.Builder in Java stores saturationModifier.
    const absolute = /\.json$/i.test(String((f.source && f.source.path) || ""));
    const n = f.nutrition, m = absolute ? null : f.saturation;
    const sat = absolute ? f.saturation ?? null : n != null && m != null ? n * m * 2 : null;
    const effects = arr(f.effects).map((e) => {
      const L = effectLabel(t, e);
      return h("span", { class: `mx-chip eff ${L.harmful ? "bad" : "good"}`, title: L.raw }, h("i", { class: "mx-dot" }), L.name, L.rest ? h("span", { class: "mx-eff-rest", text: L.rest }) : null);
    });
    return h("article", { class: "mx-card mx-food" },
      h("div", { class: "mx-food-head" }, icons.el(f.item, 32, "big"), itemLabel(f.item, { cls: "lg" }), h("span", { class: "mx-grow" }),
        f.alwaysEdible ? h("span", { class: "mx-chip flag", text: t("mechanics.food.alwaysEdible") }) : null),
      h("div", { class: "mx-food-stat" }, h("span", { class: "mx-lbl", text: t("mechanics.food.nutrition") }), shanks(n || 0), h("b", { text: n == null ? "—" : fmtNum(n) })),
      h("div", { class: "mx-food-stat", title: sat != null && m != null ? t("mechanics.food.satTip", { m: fmtNum(m), n: fmtNum(n), s: fmtNum(sat) }) : null },
        h("span", { class: "mx-lbl", text: t("mechanics.food.saturation") }),
        h("span", { class: "mx-sat", style: `width:${SPRITE_BAR_PX}px` }, meter(sat == null ? 0 : sat / 20, { cls: "sat" })),
        h("b", {}, sat == null ? "—" : fmtNum(sat), m != null ? h("span", { class: "mx-dim", text: ` ${t("mechanics.food.modifier", { m: fmtNum(m) })}` }) : null)),
      h("div", { class: "mx-refs" }, effects.length ? effects : h("span", { class: "mx-none", text: t("mechanics.food.noEffects") })),
      f.source ? h("footer", { class: "mx-card-foot" }, codeSrc(f.source, true)) : null);
  }

  // ---------- 标签 ----------
  function buildTags() {
    const out = [];
    for (const tg of st.m.tags) {
      if (!modOk(tg.modules, [tg.id])) continue;
      const self = hit(tg.id, tg.path, tg.kind), member = !self && hit(withNames(tg.resolved), arr(tg.values));
      if (st.q && !self && !member) continue;
      out.push(tagRow(tg, member));
    }
    return { count: out.length, total: st.m.tags.length, el: out.length ? h("div", { class: "mx-grid mx-grid-tags" }, out) : null };
  }
  function tagRow(tg, forceOpen) {
    const kind = ["item", "block", "entity_type"].includes(tg.kind) ? tg.kind : "other";
    const res = arr(tg.resolved).length ? arr(tg.resolved) : arr(tg.values).filter((v) => !String(v).startsWith("#"));
    const open = forceOpen || (st.open.has(tg.id) ? st.open.get(tg.id) : st.m.tags.length <= 6);
    const ent = kind === "entity_type";
    const tile = (id) => h("li", { class: "mx-member", title: id }, ent ? h("span", { class: "mx-mob-glyph sm" }, ENTITY_GLYPH()) : icons.el(id, 16),
      h("span", { class: "mx-nm", text: name(id) }), h("span", { class: "mx-sub-id", text: id }));
    const body = h("div", { class: "mx-tag-body", hidden: !open },
      h("div", { class: "mx-tag-raw" }, h("span", { class: "mx-lbl", text: t("mechanics.tag.raw") }),
        arr(tg.values).map((v) => h("span", { class: `mx-chip ${String(v).startsWith("#") ? "tagref" : "fn"}`, text: v }))),
      h("ul", { class: "mx-members" }, res.map(tile)));
    const strip = h("span", { class: "mx-tag-strip", hidden: open }, ent ? null : res.slice(0, 8).map((id) => icons.el(id, 16)));
    const head = h("button", { type: "button", class: "mx-tag-head", "aria-expanded": String(open) },
      CHEVRON(), h("span", { class: `mx-type t-${kind}`, text: t(`mechanics.tag.kind.${kind}`) }),
      h("span", { class: "mx-id", text: `#${tg.id}` }), h("span", { class: "mx-count", text: t("mechanics.tag.count", { n: res.length }) }), strip);
    head.addEventListener("click", () => {
      const now = head.getAttribute("aria-expanded") !== "true";
      st.open.set(tg.id, now); head.setAttribute("aria-expanded", String(now)); body.hidden = !now; strip.hidden = now;
    });
    return h("section", { class: "mx-card mx-tag" }, h("div", { class: "mx-tag-top" }, head, srcLink(tg.path, 1, String(tg.path || "").split("/").pop(), "mx-path")), body);
  }

  // ---------- 进度 ----------
  function buildAdv() {
    const all = st.m.advancements, unf = st.mod.startsWith("mod:");
    const ok = (a) => (unf || modOk(undefined, [a.id])) && hit(a.id, a.title, withNames([a.icon]), arr(a.criteria));
    const matched = all.filter(ok);
    const narrowed = !!st.q || (!!st.mod && !unf);
    return { count: matched.length, total: all.length, note: unf, el: matched.length ? advTree(all, narrowed ? new Set(matched.map((a) => a.id)) : null) : null };
  }
  function advTree(all, lit) {
    const W = 188, H = 46, GX = 52, GY = 12, PAD = 14;
    const L = layoutForest(all);
    const width = PAD * 2 + (L.maxDepth + 1) * W + L.maxDepth * GX, height = PAD * 2 + Math.max(1, L.rows) * (H + GY) - GY;
    const xy = (id) => { const p = L.pos.get(id); return [PAD + p.depth * (W + GX), PAD + p.row * (H + GY)]; };
    const font = getComputedStyle(root).fontFamily || "sans-serif";
    const byId = new Map(all.map((a) => [a.id, a]));
    const edges = L.edges.map((a) => {
      const [px, py] = xy(a.parent), [cx, cy] = xy(a.id), x1 = px + W, y1 = py + H / 2, y2 = cy + H / 2, xm = x1 + GX / 2;
      const r = Math.min(6, Math.abs(y2 - y1) / 2), dir = Math.sign(y2 - y1);
      const d = dir === 0 ? `M${x1} ${y1}H${cx}` : `M${x1} ${y1}H${xm - r}Q${xm} ${y1} ${xm} ${y1 + dir * r}V${y2 - dir * r}Q${xm} ${y2} ${xm + r} ${y2}H${cx}`;
      const dim = lit && !(lit.has(a.id) && lit.has(a.parent));
      return s("path", { class: `mx-edge ${dim ? "dim" : ""}`.trim(), d });
    });
    const nodes = all.map((a) => {
      const [x, y] = xy(a.id), root_ = !a.parent || !byId.has(a.parent);
      const title = a.title || pathOf(a.id).split("/").pop();
      const img = s("image", { x: x + 9, y: y + 9, width: 28, height: 28, class: "mx-adv-img" });
      if (a.icon) icons.bind(img, a.icon, 32);
      const crit = arr(a.criteria);
      const g = s("g", { class: `mx-adv ${root_ ? "root" : ""} ${lit && !lit.has(a.id) ? "dim" : ""}`.replace(/\s+/g, " ").trim(), tabindex: 0, role: "button" },
        s("title", { text: `${title}\n${a.id}${crit.length ? "\n" + t("mechanics.adv.criteria", { list: crit.join("、") }) : ""}` }),
        s("rect", { class: "mx-adv-box", x: x + 0.5, y: y + 0.5, width: W - 1, height: H - 1, rx: 5 }),
        s("rect", { class: "mx-adv-frame", x: x + 6, y: y + 6, width: 34, height: 34, rx: root_ ? 9 : 4 }),
        a.icon ? img : null,
        s("text", { class: "mx-adv-title", x: x + 48, y: y + 20, text: fitText(title, W - 56 - (crit.length > 1 ? 20 : 0), `600 12.5px ${font}`) }),
        s("text", { class: "mx-adv-id", x: x + 48, y: y + 35, text: fitText(a.id, W - 56, `10.5px ${font}`) }),
        crit.length > 1 ? [s("rect", { class: "mx-adv-badge", x: x + W - 26, y: y + 8, width: 18, height: 14, rx: 7 }),
          s("text", { class: "mx-adv-badge-t", x: x + W - 17, y: y + 18.5, text: String(crit.length) })] : null);
      const open = () => call("openFile", a.path, 1);
      g.addEventListener("click", open);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
      return g;
    });
    return h("div", { class: "mx-card mx-adv-card" },
      s("svg", { class: "mx-adv-svg", width, height, viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": t("mechanics.sec.adv") }, edges, nodes));
  }

  // ---------- 配置项 ----------
  function buildConfig() {
    const unf = st.mod.startsWith("mod:");
    const list = st.m.configs.filter((c) => (unf || modOk(undefined, [], c.file)) && hit(c.file, c.key, c.default, c.comment));
    if (!list.length) return { count: 0, total: st.m.configs.length, note: unf, el: null };
    const files = [...new Set(list.map((c) => c.file || ""))];
    const vtype = (v) => (/^-?\d+(\.\d+)?$/.test(String(v)) ? "num" : /^(true|false)$/i.test(String(v)) ? "bool" : "str");
    const rows = files.flatMap((file) => [
      h("tr", { class: "mx-file-row" }, h("td", { colspan: 3, text: file || "—" })),
      ...list.filter((c) => (c.file || "") === file).map((c) => h("tr", {},
        h("td", {}, c.source ? srcLink(c.source.path, c.source.line, c.key, "mx-key") : h("code", { class: "mx-key", text: c.key })),
        h("td", {}, h("code", { class: `mx-val ${vtype(c.default)}`, text: c.default ?? "" })),
        h("td", { class: c.comment ? "sel" : "mx-dim", text: c.comment || "—" }))),
    ]);
    return {
      count: list.length, total: st.m.configs.length, note: unf,
      el: h("div", { class: "mx-card mx-table-card" }, h("table", { class: "mx-table" },
        h("thead", {}, h("tr", {}, ["mechanics.cfg.key", "mechanics.cfg.default", "mechanics.cfg.comment"].map((k) => h("th", { text: t(k) })))),
        h("tbody", {}, rows))),
    };
  }

  const BUILD = { loot: buildLoot, code: buildCode, mobs: buildMobs, food: buildFood, tags: buildTags, adv: buildAdv, config: buildConfig };

  // ---------- chrome ----------
  const root = h("div", { class: "mx" });
  const search = h("input", { type: "search", class: "mx-search-in", placeholder: t("mechanics.search"), spellcheck: "false", "aria-label": t("mechanics.search") });
  const sel = h("select", { class: "mx-select", title: t("mechanics.filter.title"), "aria-label": t("mechanics.filter.title") });
  const tabs = h("nav", { class: "mx-tabs", "aria-label": t("mechanics.title") });
  const tabBtn = new Map();
  for (const sec of SECTIONS) {
    const b = h("button", { type: "button", class: "mx-tab", onclick: () => focus(sec.key) }, h("span", { text: t(`mechanics.sec.${sec.key}`) }), h("span", { class: "mx-tab-n" }));
    tabBtn.set(sec.key, b); tabs.append(b);
  }
  const head = h("header", { class: "mx-head" },
    h("div", { class: "mx-bar" },
      h("div", { class: "mx-titles" }, h("h1", { text: t("mechanics.title") }), h("span", { class: "mx-subtitle", text: t("mechanics.subtitle") })),
      h("label", { class: "mx-search" }, SEARCH_GLYPH(), search), sel),
    tabs);
  const body = h("div", { class: "mx-body" });
  root.append(head, body);
  container.append(root);

  function fillSelect() {
    const mods = new Set(), nss = new Set();
    const m = st.m;
    for (const x of [...m.lootTables, ...m.codeMechanics, ...m.entities, ...m.tags]) arr(x.modules).forEach((v) => mods.add(v));
    for (const id of [...m.lootTables.map((x) => x.id), ...m.entities.map((x) => x.id), ...m.foods.map((x) => x.item), ...m.tags.map((x) => x.id), ...m.advancements.map((x) => x.id)]) if (id) nss.add(nsOf(id));
    const group = (label, vals, pre) => (vals.size ? h("optgroup", { label }, [...vals].sort().map((v) => h("option", { value: `${pre}:${v}`, text: v }))) : null);
    sel.replaceChildren(h("option", { value: "", text: t("mechanics.filter.all") }),
      group(t("mechanics.filter.modules"), mods, "mod"), group(t("mechanics.filter.namespaces"), nss, "ns"));
    if (![...sel.options].some((o) => o.value === st.mod)) st.mod = "";
    sel.value = st.mod;
  }

  function render() {
    const top = root.scrollTop;
    st.ents = new Map(st.m.entities.filter((e) => e && e.id).map((e) => [e.id, e.name || pathOf(e.id)]));
    const filtered = !!st.q || !!st.mod;
    const secs = SECTIONS.map((sec) => {
      const r = BUILD[sec.key]();
      const n = tabBtn.get(sec.key).lastChild;
      n.textContent = filtered && r.count !== r.total ? t("mechanics.countOf", { n: r.count, total: r.total }) : String(r.total);
      tabBtn.get(sec.key).classList.toggle("none", r.count === 0);
      return h("section", { class: "mx-sec", "data-sec": sec.key },
        h("div", { class: "mx-sec-head" }, h("h2", { text: t(`mechanics.sec.${sec.key}`) }), h("span", { class: "mx-count", text: n.textContent }),
          h("span", { class: "mx-hint", text: t(`mechanics.hint.${sec.key}`) })),
        r.note ? h("p", { class: "mx-note", text: t("mechanics.unfiltered") }) : null,
        r.el || h("p", { class: "mx-empty", text: t(r.total ? "mechanics.empty" : "mechanics.noData") }));
    });
    const w = st.m.warnings;
    body.replaceChildren(...secs, w.length ? h("footer", { class: "mx-warn" },
      h("div", { class: "mx-warn-head" }, h("span", { class: "mx-warn-ic", text: "!" }), h("span", { text: t("mechanics.warnings") }), h("span", { class: "mx-count", text: String(w.length) })),
      h("ul", { class: "sel" }, w.map((x) => h("li", { text: x })))) : null);
    root.scrollTop = top;
    spy();
  }

  // ---------- scrolling ----------
  const secEl = (key) => body.querySelector(`.mx-sec[data-sec="${key}"]`);
  const setActive = (key) => { st.active = key; for (const [k, b] of tabBtn) b.classList.toggle("on", k === key); };
  function spy() {
    if (performance.now() < st.hold) return setActive(st.active);
    const y = root.scrollTop + head.offsetHeight + 24;
    let cur = SECTIONS[0].key;
    for (const sec of SECTIONS) { const el = secEl(sec.key); if (el && el.offsetTop <= y) cur = sec.key; }
    setActive(cur);
  }
  function focus(section) {
    const sec = SECTIONS.find((x) => x.key === section || x.zh === section || t(`mechanics.sec.${x.key}`) === section);
    const el = sec && secEl(sec.key);
    if (!el) return;
    root.scrollTop = Math.max(0, el.offsetTop - head.offsetHeight - 6);
    st.hold = performance.now() + 250;
    setActive(sec.key);
  }
  let raf = 0;
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; spy(); }); };
  const onWheel = () => { st.hold = 0; };
  root.addEventListener("scroll", onScroll, { passive: true });
  root.addEventListener("wheel", onWheel, { passive: true });
  search.addEventListener("input", () => { st.q = search.value.trim().toLowerCase(); render(); });
  search.addEventListener("keydown", (e) => { if (e.key === "Escape" && search.value) { search.value = ""; st.q = ""; render(); } });
  sel.addEventListener("change", () => { st.mod = sel.value; render(); });

  fillSelect();
  render();
  if (opts && opts.section) focus(opts.section);

  return {
    root,
    update(m) { st.m = norm(m); icons.refresh(); fillSelect(); render(); },
    focus,
    destroy() {
      icons.dead = true;
      if (raf) cancelAnimationFrame(raf);
      root.removeEventListener("scroll", onScroll);
      root.removeEventListener("wheel", onWheel);
      root.remove();
    },
  };
}

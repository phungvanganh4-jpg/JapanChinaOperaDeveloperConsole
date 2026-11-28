// Primitives for the 玩法机制 view (mechanics-view.js): copy fallbacks, DOM/SVG helpers, item icons,
// meters, procedural hearts / hunger shanks, and the advancement tree layout. No dependencies, no innerHTML.

/** Built-in Simplified Chinese copy. ctx.t(key, vars) wins when it returns something other than the key. */
export const FALLBACK = {
  "mechanics.title": "玩法机制",
  "mechanics.subtitle": "从数据文件与 Java 代码静态提取，只列出能确定的事实",
  "mechanics.search": "搜索物品、事件、生物、标签、配置…",
  "mechanics.filter.all": "全部模块",
  "mechanics.filter.modules": "模块",
  "mechanics.filter.namespaces": "命名空间",
  "mechanics.filter.title": "按模块或命名空间筛选",
  "mechanics.sec.loot": "掉落",
  "mechanics.sec.code": "事件与机制",
  "mechanics.sec.mobs": "生物",
  "mechanics.sec.food": "食物",
  "mechanics.sec.tags": "标签",
  "mechanics.sec.adv": "进度",
  "mechanics.sec.config": "配置项",
  "mechanics.hint.loot": "概率为每次抽取的最终概率，已计入权重与 random_chance 条件",
  "mechanics.hint.code": "来自 Java 事件处理器与 tick 逻辑",
  "mechanics.hint.mobs": "属性来自 createAttributes()，AI 目标按优先级排序（数字越小越优先）",
  "mechanics.hint.food": "1 个鸡腿 = 2 点饥饿值；饱和度 = 饥饿值 × 饱和系数 × 2",
  "mechanics.hint.tags": "展开查看解析后的全部成员",
  "mechanics.hint.adv": "父进度 → 子进度，点击节点打开 JSON",
  "mechanics.hint.config": "ModConfigSpec 中声明的默认值",
  "mechanics.empty": "无匹配项",
  "mechanics.noData": "暂无数据",
  "mechanics.unfiltered": "此分区数据不含模块信息，未按模块筛选",
  "mechanics.countOf": "{n}/{total}",
  "mechanics.openSource": "打开源码 {loc}",
  "mechanics.source": "源码",
  "mechanics.loot.pool": "池 {n}",
  "mechanics.loot.rolls": "抽取 {rolls} 次",
  "mechanics.loot.totalWeight": "总权重 {w}",
  "mechanics.loot.weightTip": "权重 {w} / {total}",
  "mechanics.loot.chanceTip": "每次抽取的概率 {p}",
  "mechanics.loot.empty": "空（不掉落）",
  "mechanics.loot.code": "代码掉落",
  "mechanics.loot.codeTag": "Java",
  "mechanics.loot.noChance": "概率未知",
  "mechanics.loot.type.entity": "生物",
  "mechanics.loot.type.block": "方块",
  "mechanics.loot.type.chest": "箱子",
  "mechanics.loot.type.fishing": "钓鱼",
  "mechanics.loot.type.gift": "赠礼",
  "mechanics.loot.type.archaeology": "考古",
  "mechanics.loot.type.equipment": "装备",
  "mechanics.loot.type.shearing": "剪毛",
  "mechanics.kind.event": "事件",
  "mechanics.kind.drop": "掉落",
  "mechanics.kind.interaction": "交互",
  "mechanics.kind.tick": "定时",
  "mechanics.kind.other": "其他",
  "mechanics.mob.preview": "3D 预览",
  "mechanics.mob.spawn": "生成",
  "mechanics.mob.goals": "行为目标",
  "mechanics.mob.targets": "攻击目标",
  "mechanics.mob.noTargets": "无目标选择器",
  "mechanics.mob.noGoals": "未找到 AI 目标",
  "mechanics.mob.hearts": "{n} 颗心",
  "mechanics.mob.blocks": "{v} 格",
  "mechanics.mob.ref": "参考 僵尸：{v}",
  "mechanics.mob.priority": "优先级 {n}",
  "mechanics.attr.max_health": "生命值",
  "mechanics.attr.movement_speed": "移动速度",
  "mechanics.attr.attack_damage": "攻击伤害",
  "mechanics.attr.armor": "护甲",
  "mechanics.attr.armor_toughness": "护甲韧性",
  "mechanics.attr.follow_range": "追踪范围",
  "mechanics.attr.knockback_resistance": "击退抗性",
  "mechanics.attr.attack_knockback": "攻击击退",
  "mechanics.attr.attack_speed": "攻击速度",
  "mechanics.attr.flying_speed": "飞行速度",
  "mechanics.attr.swim_speed": "游泳速度",
  "mechanics.attr.step_height": "跨越高度",
  "mechanics.attr.scale": "体型",
  "mechanics.attr.gravity": "重力",
  "mechanics.attr.jump_strength": "跳跃力度",
  "mechanics.attr.luck": "幸运",
  "mechanics.food.nutrition": "饥饿值",
  "mechanics.food.saturation": "饱和度",
  "mechanics.food.satTip": "饱和系数 {m} × 饥饿值 {n} × 2 = {s}",
  "mechanics.food.modifier": "系数 {m}",
  "mechanics.food.alwaysEdible": "饱食也可吃",
  "mechanics.food.noEffects": "无附加效果",
  "mechanics.tag.kind.item": "物品",
  "mechanics.tag.kind.block": "方块",
  "mechanics.tag.kind.entity_type": "实体",
  "mechanics.tag.kind.other": "其他",
  "mechanics.tag.count": "{n} 项",
  "mechanics.tag.raw": "声明",
  "mechanics.adv.criteria": "条件：{list}",
  "mechanics.cfg.key": "键",
  "mechanics.cfg.default": "默认值",
  "mechanics.cfg.comment": "说明",
  "mechanics.warnings": "提取警告",
  // loot conditions (strip "minecraft:")
  "mechanics.cond.killed_by_player": "玩家击杀",
  "mechanics.cond.random_chance": "随机",
  "mechanics.cond.random_chance_with_looting": "随机·抢夺加成",
  "mechanics.cond.random_chance_with_enchanted_bonus": "随机·附魔加成",
  "mechanics.cond.survives_explosion": "未被炸毁",
  "mechanics.cond.match_tool": "工具匹配",
  "mechanics.cond.table_bonus": "附魔加成",
  "mechanics.cond.block_state_property": "方块状态",
  "mechanics.cond.entity_properties": "实体属性",
  "mechanics.cond.damage_source_properties": "伤害来源",
  "mechanics.cond.location_check": "位置",
  "mechanics.cond.weather_check": "天气",
  "mechanics.cond.time_check": "时间",
  "mechanics.cond.inverted": "取反",
  // effects
  "mechanics.effect.speed": "速度", "mechanics.effect.slowness": "缓慢", "mechanics.effect.haste": "急迫",
  "mechanics.effect.mining_fatigue": "挖掘疲劳", "mechanics.effect.strength": "力量", "mechanics.effect.instant_health": "瞬间治疗",
  "mechanics.effect.instant_damage": "瞬间伤害", "mechanics.effect.jump_boost": "跳跃提升", "mechanics.effect.nausea": "反胃",
  "mechanics.effect.regeneration": "生命恢复", "mechanics.effect.resistance": "抗性提升", "mechanics.effect.fire_resistance": "抗火",
  "mechanics.effect.water_breathing": "水下呼吸", "mechanics.effect.invisibility": "隐身", "mechanics.effect.blindness": "失明",
  "mechanics.effect.night_vision": "夜视", "mechanics.effect.hunger": "饥饿", "mechanics.effect.weakness": "虚弱",
  "mechanics.effect.poison": "中毒", "mechanics.effect.wither": "凋零", "mechanics.effect.health_boost": "生命提升",
  "mechanics.effect.absorption": "伤害吸收", "mechanics.effect.saturation": "饱和", "mechanics.effect.glowing": "发光",
  "mechanics.effect.levitation": "飘浮", "mechanics.effect.luck": "幸运", "mechanics.effect.unluck": "霉运",
  "mechanics.effect.slow_falling": "缓降", "mechanics.effect.darkness": "黑暗",
  // vanilla AI goals
  "mechanics.goal.FloatGoal": "游泳上浮", "mechanics.goal.MeleeAttackGoal": "近战攻击", "mechanics.goal.RangedAttackGoal": "远程攻击",
  "mechanics.goal.RangedBowAttackGoal": "弓箭攻击", "mechanics.goal.LeapAtTargetGoal": "扑向目标", "mechanics.goal.PanicGoal": "受惊逃跑",
  "mechanics.goal.AvoidEntityGoal": "躲避实体", "mechanics.goal.TemptGoal": "被食物吸引", "mechanics.goal.BreedGoal": "繁殖",
  "mechanics.goal.FollowParentGoal": "跟随父母", "mechanics.goal.RandomStrollGoal": "随机漫步", "mechanics.goal.WaterAvoidingRandomStrollGoal": "随机漫步（避水）",
  "mechanics.goal.LookAtPlayerGoal": "注视玩家", "mechanics.goal.RandomLookAroundGoal": "随机环顾", "mechanics.goal.OpenDoorGoal": "开门",
  "mechanics.goal.MoveTowardsRestrictionGoal": "返回活动范围", "mechanics.goal.RestrictSunGoal": "躲避阳光", "mechanics.goal.FleeSunGoal": "逃离阳光",
  "mechanics.goal.EatBlockGoal": "吃草", "mechanics.goal.SitWhenOrderedToGoal": "听令坐下", "mechanics.goal.FollowOwnerGoal": "跟随主人",
  "mechanics.goal.HurtByTargetGoal": "反击伤害者", "mechanics.goal.NearestAttackableTargetGoal": "攻击最近的目标",
  "mechanics.goal.OwnerHurtByTargetGoal": "保护主人", "mechanics.goal.OwnerHurtTargetGoal": "协助主人攻击",
};

const HARMFUL = new Set(["slowness", "mining_fatigue", "instant_damage", "nausea", "blindness", "hunger", "weakness", "poison",
  "wither", "levitation", "unluck", "darkness", "bad_omen", "infested", "oozing", "weaving", "wind_charged"]);

export function makeT(ctx) {
  const ext = ctx && typeof ctx.t === "function" ? ctx.t : null;
  const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s);
  /** Returns null only when neither ctx.t nor FALLBACK knows the key (used for optional glosses). */
  // Data-derived keys (e.g. mechanics.goal.<CustomGoal>) are only looked up locally, so the app's t() never warns about them.
  return (key, vars) => {
    let s = null;
    if (ext && key in FALLBACK) { try { s = ext(key, vars); } catch { s = null; } }
    if (typeof s === "string" && s && s !== key) return s;
    return key in FALLBACK ? fill(FALLBACK[key], vars) : null;
  };
}

// ---------- DOM ----------
const SVGNS = "http://www.w3.org/2000/svg";
function add(el, kids) {
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
function props(el, p) {
  if (!p) return el;
  for (const k in p) {
    const v = p[k];
    if (v == null || v === false) continue;
    if (k === "class") el.setAttribute("class", v);
    else if (k === "text") el.textContent = String(v);
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  return el;
}
export const h = (tag, p, ...kids) => add(props(document.createElement(tag), p), kids);
export const s = (tag, p, ...kids) => add(props(document.createElementNS(SVGNS, tag), p), kids);

export const nsOf = (id) => { const i = String(id || "").indexOf(":"); return i > 0 ? id.slice(0, i) : "minecraft"; };
export const pathOf = (id) => { const i = String(id || "").indexOf(":"); return i >= 0 ? id.slice(i + 1) : String(id || ""); };
export const fn = (f) => (typeof f === "function" ? f : null);

/** "demo-core/src/main/java/com/example/x/Foo.java" -> "demo-core/…/x/Foo.java" */
export function shortPath(p, keep = 2) {
  const parts = String(p || "").split("/").filter(Boolean);
  return parts.length <= keep + 2 ? parts.join("/") : `${parts[0]}/…/${parts.slice(-keep).join("/")}`;
}

/** 0.36 -> "36%", 0.05 -> "5%", 0.125 -> "12.5%", 0.0025 -> "0.25%" */
export function fmtPct(c) {
  const v = Math.max(0, Number(c) || 0) * 100;
  const d = v >= 10 ? 1 : v >= 1 ? 1 : 2;
  return `${Number(v.toFixed(d))}%`;
}
export const fmtNum = (v) => (Number.isFinite(+v) ? String(Number((+v).toFixed(3))) : String(v));

// ---------- icons ----------
function paintMissing(g, n) {
  g.fillStyle = "#000"; g.fillRect(0, 0, n, n);
  g.fillStyle = "#F800F8"; g.fillRect(n / 2, 0, n / 2, n / 2); g.fillRect(0, n / 2, n / 2, n / 2);
}
function paint(g, img, n) {
  g.clearRect(0, 0, n, n); g.imageSmoothingEnabled = false;
  if (!img) return paintMissing(g, n);
  try {
    const w = img.naturalWidth || img.videoWidth || img.width || 16, hh = img.naturalHeight || img.videoHeight || img.height || w;
    g.drawImage(img, 0, 0, w, Math.min(w, hh), 0, 0, n, n);   // first frame of an animated strip
  } catch { paintMissing(g, n); }
}

/** Per-view icon cache, stale-while-revalidate: re-renders paint the last image synchronously (no flicker), and after
 *  refresh() (called by update()) every icon is asked for again from ctx.itemIcon, whose own cache the app invalidates. */
export class Icons {
  constructor(ctx) {
    this.ctx = ctx || {}; this.gen = 0; this.dead = false;
    this.res = new Map(); this.resGen = new Map(); this.pending = new Map(); this.urls = new Map(); this.urlNow = new Map();
  }
  refresh() { this.gen++; this.pending.clear(); this.urls.clear(); }
  fresh(id) { return this.res.has(id) && this.resGen.get(id) === this.gen; }
  load(id) {
    if (!id) return Promise.resolve(null);
    if (this.fresh(id)) return Promise.resolve(this.res.get(id));
    if (!this.pending.has(id)) {
      const gen = this.gen;
      let p;
      try { p = Promise.resolve(fn(this.ctx.itemIcon) ? this.ctx.itemIcon(id) : null); } catch { p = Promise.resolve(null); }
      this.pending.set(id, p.catch(() => null).then((img) => {
        const v = img || null;
        if (gen === this.gen) { this.res.set(id, v); this.resGen.set(id, gen); this.pending.delete(id); }
        return v;
      }));
    }
    return this.pending.get(id);
  }
  /** A fixed-size 16×16 canvas shown at `px`; the checker means "no texture". */
  el(id, px = 16, cls = "") {
    const c = h("canvas", { class: `mx-ico ${cls}`.trim(), width: 16, height: 16, style: `width:${px}px;height:${px}px`, "aria-hidden": "true" });
    const g = c.getContext("2d");
    if (this.res.has(id)) paint(g, this.res.get(id), 16);
    if (!this.fresh(id)) this.load(id).then((img) => { if (!this.dead) paint(g, img, 16); });
    return c;
  }
  /** Points an SVG <image> at the icon as an n×n nearest-neighbour PNG data URL. */
  bind(image, id, n = 32) {
    const key = `${id}@${n}`;
    if (this.urlNow.has(key)) image.setAttribute("href", this.urlNow.get(key));
    if (!this.urls.has(key)) {
      this.urls.set(key, this.load(id).then((img) => {
        const c = document.createElement("canvas"); c.width = c.height = n;
        paint(c.getContext("2d"), img, n);
        let u;
        try { u = c.toDataURL("image/png"); } catch {   // cross-origin image taints the canvas: fall back to the checker
          const m = document.createElement("canvas"); m.width = m.height = n; paintMissing(m.getContext("2d"), n); u = m.toDataURL("image/png");
        }
        this.urlNow.set(key, u);
        return u;
      }));
    }
    this.urls.get(key).then((u) => { if (!this.dead && image.getAttribute("href") !== u) image.setAttribute("href", u); });
  }
}

// ---------- meters ----------
/** Thin single-value meter: same-hue track, rounded fill, optional reference tick. */
export function meter(frac, { cls = "", tip = null, ref = null, refTip = null } = {}) {
  const f = Math.max(0, Math.min(1, Number(frac) || 0));
  const el = h("span", { class: `mx-meter ${cls}`.trim(), title: tip, role: "meter", "aria-valuemin": 0, "aria-valuemax": 1, "aria-valuenow": f.toFixed(3) },
    h("i", { class: f > 0 ? "mx-meter-fill nz" : "mx-meter-fill", style: `width:${(f * 100).toFixed(2)}%` }));
  if (ref != null && ref > 0 && ref < 1) el.append(h("b", { class: "mx-meter-ref", style: `left:${(ref * 100).toFixed(2)}%`, title: refTip }));
  return el;
}

// ---------- procedural pixel sprites (drawn here, not vanilla art) ----------
const HEART_MASK = [".###.###.", "#########", "#########", "#########", ".#######.", "..#####..", "...###...", "....#...."];
const HEART = HEART_MASK.map((row, y) => [...row].map((ch, x) => {
  if (ch === ".") return ".";
  const inside = (xx, yy) => HEART_MASK[yy] && HEART_MASK[yy][xx] === "#";
  if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) return "o";
  if ((y === 1 && (x === 1 || x === 2)) || (y === 2 && x === 1)) return "l";
  return !inside(x, y + 2) ? "d" : "m";
}).join(""));
const SHANK = [".....ooo.", "....olllo", "...olmmmo", "..olmmmdo", "..ommmddo", ".obodddo.", "obbooo...", "obo......", ".o......."];
const PAL = {
  heart: { full: { o: "#1a0606", l: "#ff9d92", m: "#e0362c", d: "#a6231c" }, empty: { o: "#101010", l: "#4a4242", m: "#3b3434", d: "#322c2c" } },
  shank: { full: { o: "#2a1607", l: "#f2a65e", m: "#c96f2d", d: "#8a481b", b: "#eee5d0" }, empty: { o: "#121010", l: "#3d3732", m: "#37312c", d: "#302b27", b: "#48433e" } },
};

/** states: 2 full, 1 half, 0 empty. 9 px art on a `step` px grid, `perRow` per row, scaled ×`scale`.
 *  A half icon lights the left half (hearts) or the right, meaty half (shanks, `halfRight`). */
const stripWidth = (cols, step) => cols * step + (9 - step);
function spriteStrip(grid, pal, states, { perRow = 10, scale = 2, step = 8, halfRight = false, cls = "" } = {}) {
  const paths = new Map();
  states.forEach((st, i) => {
    const ox = (i % perRow) * step, oy = Math.floor(i / perRow) * 10;
    grid.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === ".") return;
      const lit = st === 2 || (st === 1 && (halfRight ? x >= 4 : x <= 4));
      const color = (lit ? pal.full : pal.empty)[ch];
      paths.set(color, (paths.get(color) || "") + `M${ox + x} ${oy + y}h1v1h-1z`);
    }));
  });
  const cols = Math.min(perRow, Math.max(1, states.length)), rows = Math.max(1, Math.ceil(states.length / perRow));
  const w = stripWidth(cols, step), hh = (rows - 1) * 10 + grid.length;
  return s("svg", { class: `mx-sprites ${cls}`.trim(), viewBox: `0 0 ${w} ${hh}`, width: w * scale, height: hh * scale, "shape-rendering": "crispEdges", "aria-hidden": "true" },
    [...paths].map(([fill, d]) => s("path", { d, fill })));
}
const halves = (points, slots) => {
  const n = Math.max(0, Math.round(Number(points) || 0));
  return Array.from({ length: slots }, (_, i) => (n >= (i + 1) * 2 ? 2 : n === i * 2 + 1 ? 1 : 0));
};
/** MC-style hearts: 2 HP per heart, rows of 10. Above 30 hearts only one full row is drawn (`capped`). */
export function hearts(hp) {
  const n = Math.max(0, Math.round(Number(hp) || 0)), count = Math.ceil(n / 2);
  const capped = count > 30;
  return { el: spriteStrip(HEART, PAL.heart, capped ? Array(10).fill(2) : halves(n, count), { cls: "mx-hearts" }), count, capped };
}
/** Hunger bar: 10 shank slots = 20 points. */
export const shanks = (nutrition) => spriteStrip(SHANK, PAL.shank, halves(Math.min(20, nutrition), 10), { cls: "mx-shanks", step: 9, halfRight: true });
export const SPRITE_BAR_PX = stripWidth(10, 9) * 2;   // width of the hunger strip, so the saturation bar shares its scale

// ---------- glosses ----------
const bare = (id) => String(id || "").replace(/^minecraft:/, "");
/** "minecraft:random_chance(0.05)" -> { label: "随机 5%", raw } */
export function condLabel(t, raw) {
  const str = bare(raw).trim();
  const m = /^([a-z0-9_]+)\s*(?:[(:]\s*|\s+)?(.*?)\)?$/i.exec(str);
  if (!m) return { label: str, raw };
  let [, name, args] = m;
  const g = t(`mechanics.cond.${name}`);
  if (/random_chance/.test(name) && /^[\d.]+$/.test(args)) args = fmtPct(args);
  return { label: g ? `${g}${args ? " " + args : ""}` : str, raw };
}
// Java MobEffects field names that differ from the registry id; the rest are just lower-cased.
const EFFECT_FIELDS = { MOVEMENT_SPEED: "speed", MOVEMENT_SLOWDOWN: "slowness", DIG_SPEED: "haste", DIG_SLOWDOWN: "mining_fatigue",
  DAMAGE_BOOST: "strength", HEAL: "instant_health", HARM: "instant_damage", JUMP: "jump_boost", CONFUSION: "nausea", DAMAGE_RESISTANCE: "resistance" };
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const INT = /^\d+$/;
function effRest(dur, amp, prob) {
  const d = dur == null ? null : INT.test(String(dur).trim()) ? `${fmtNum(+dur / 20)}s` : String(dur).trim();
  const a = amp == null ? null : INT.test(String(amp).trim()) ? ROMAN[+amp] || String(+amp + 1) : String(amp).trim();
  const p = prob != null && Number.isFinite(+prob) && +prob < 1 ? fmtPct(+prob) : null;
  return [d, a, p].filter(Boolean).join(" ");
}
/** Accepts the extractor's three shapes and returns { name: "速度", rest: "30s I", harmful }:
 *  JSON food component `{"effect":{"id":"minecraft:speed","duration":600,"amplifier":0},"probability":1}`,
 *  Java builder args `() -> new MobEffectInstance(MobEffects.MOVEMENT_SPEED, 600, 0), 1.0F`, or plain `minecraft:speed 30s I`. */
export function effectLabel(t, raw) {
  const str = String(raw ?? "").trim();
  let key = null, rest = "";
  if (str.startsWith("{")) {
    try {
      const o = JSON.parse(str), e = o.effect && typeof o.effect === "object" ? o.effect : o;
      const id = typeof o.effect === "string" ? o.effect : e.id || e.type;
      if (id) { key = pathOf(String(id)); rest = effRest(e.duration, e.amplifier ?? 0, o.probability); }
    } catch { key = null; }
  }
  const java = !key && /MobEffects\.([A-Z0-9_]+)/.exec(str);
  if (java) {
    key = EFFECT_FIELDS[java[1]] || java[1].toLowerCase();
    const after = str.slice(java.index + java[0].length), close = after.indexOf(")");
    const args = (close >= 0 ? after.slice(0, close) : after).split(",").slice(1).map((x) => x.trim());
    const prob = close >= 0 ? /,\s*([\d.]+)\s*[fFdD]?\s*\)?\s*$/.exec(after.slice(close + 1)) : null;
    rest = effRest(args[0] || null, args[1] ?? 0, prob && prob[1]);
  }
  if (!key) {
    const [id, ...more] = str.split(/\s+/);
    key = pathOf(id.includes(":") ? id : `minecraft:${id}`); rest = more.join(" ");
  }
  return { name: t(`mechanics.effect.${key}`) || key, rest, harmful: HARMFUL.has(key), raw };
}
/** "MAX_HEALTH" | "generic.max_health" | "minecraft:generic.max_health" -> "max_health" */
export const attrKey = (name) => String(name || "").toLowerCase().replace(/^.*:/, "").replace(/^(generic|attributes|player)\./, "").replace(/[^a-z0-9]+/g, "_");
export const goalGloss = (t, goal) => t(`mechanics.goal.${String(goal || "").replace(/^.*\./, "")}`);

// ---------- advancement layout ----------
/** Tidy left-to-right forest: leaves take consecutive rows, parents sit centred on their children. */
export function layoutForest(nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const kids = new Map();
  const roots = [];
  for (const n of nodes) {
    if (n.parent && byId.has(n.parent) && n.parent !== n.id) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n);
    else roots.push(n);
  }
  const pos = new Map();
  let row = 0, maxDepth = 0;
  const place = (n, depth) => {
    if (pos.has(n.id)) return pos.get(n.id).row;
    pos.set(n.id, { depth, row: 0 });
    maxDepth = Math.max(maxDepth, depth);
    const ch = (kids.get(n.id) || []).filter((c) => !pos.has(c.id));
    let r;
    if (!ch.length) r = row++;
    else { const rs = ch.map((c) => place(c, depth + 1)); r = (rs[0] + rs[rs.length - 1]) / 2; }
    pos.get(n.id).row = r;
    return r;
  };
  roots.forEach((r, i) => { if (i) row += 0.35; place(r, 0); });
  for (const n of nodes) if (!pos.has(n.id)) place(n, 0);   // cycles: anything unreached becomes a root
  return { pos, rows: row, maxDepth, edges: nodes.filter((n) => n.parent && byId.has(n.parent) && pos.has(n.parent) && n.parent !== n.id) };
}

/** Truncates `text` to `max` px for SVG text (which cannot ellipsize). */
let measureCtx = null;
export function fitText(text, max, font) {
  measureCtx ||= document.createElement("canvas").getContext("2d");
  measureCtx.font = font;
  const str = String(text || "");
  if (measureCtx.measureText(str).width <= max) return str;
  let lo = 0, hi = str.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (measureCtx.measureText(str.slice(0, mid) + "…").width <= max) lo = mid; else hi = mid - 1; }
  return str.slice(0, lo) + "…";
}

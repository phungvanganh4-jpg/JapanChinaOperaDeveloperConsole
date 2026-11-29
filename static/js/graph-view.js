// 工程视图 (contract v5), two modes sharing one toolbar style:
//   renderProjectTree(container, { graph, state }, ctx)  结构树 (default): main → 工程 → 模块 → 分支卡片   (bottom of file)
//   renderProjectGraph(container, graph, ctx)            提交历史: git-graph style lanes, one row per commit
// Both return { update(...), destroy() } and draw a 结构树|提交历史 switch when ctx.onModeChange(mode) is given.
//   renderProjectGraph(container, graph, ctx) -> { update(graph), destroy() }
//   ctx = { people, t(key, vars), openBranch(name), openCommit(sha), openTask(moduleId, taskId),
//           filter?: { groups?: string[], showMerged?: boolean, showStale?: boolean },   // optional initial filter
//           onFilterChange?(filter), now?: number | () => number }                    // optional
// Pure SVG + DOM. Data only ever goes through textContent / setAttribute. Styles: css/graph.css (gv- prefix).

import { TASK_TYPES } from "./tasktypes.js";   // shared task type -> { color, svg } (constant markup, never data)

const NS = "http://www.w3.org/2000/svg";

// Fallback copy; the console's strings table can override any key through ctx.t.
export const GRAPH_STRINGS = {
  "graph.title": "工程视图",
  "graph.summary": "{branches} 个分支 · {active} 个进行中",
  "graph.summary.review": "{n} 个待人工确认",
  "graph.summary.running": "{n} 个 agent 运行中",
  "graph.filter.all": "全部工程",
  "graph.filter.groupTip": "只看涉及「{name}」的分支（可多选）",
  "graph.toggle.merged": "显示已合并",
  "graph.toggle.stale": "显示陈旧分支",
  "graph.legend.commit": "提交",
  "graph.legend.merge": "合并提交",
  "graph.legend.squash": "压缩合并",
  "graph.legend.lane": "线色 = 主工程",
  "graph.legend.agent": "Agent",
  "graph.main.default": "默认分支",
  "graph.main.count": "{n} 个提交",
  "graph.main.older": "更早的历史未显示",
  "graph.aheadBehind.tip": "领先 {base} {ahead} 个提交，落后 {behind} 个",
  "graph.pr.open": "待合并",
  "graph.pr.merged": "已合并",
  "graph.pr.closed": "已关闭",
  "graph.pr.badge": "PR #{n} {state}",
  "graph.pr.short": "PR #{n}",
  "graph.ci.label": "CI",
  "graph.ci.success": "CI 通过",
  "graph.ci.failure": "CI 失败",
  "graph.ci.pending": "CI 运行中",
  "graph.task.review": "待人工确认",
  "graph.task.doing": "进行中",
  "graph.task.todo": "待办",
  "graph.task.blocked": "受阻",
  "graph.task.done": "已完成",
  "graph.task.badge": "需求{status}",
  "graph.task.tip": "需求 {module}/{task}：{status}（点击查看）",
  "graph.run.running": "{runner} 运行中",
  "graph.run.failed": "{runner} 运行失败",
  "graph.run.tip": "本机 agent 运行 {id}，开始于 {time}",
  "graph.state.merged": "已合并 {date}",
  "graph.state.stale": "陈旧 · {days} 天无提交",
  "graph.state.deleted": "分支已删除",
  "graph.unassigned": "未归属",
  "graph.unassignedTip": "无法确定是谁运行的 agent",
  "graph.agentTip": "{name}（Agent）",
  "graph.merge.row": "合并",
  "graph.squash.chip": "压缩合并",
  "graph.base.older": "分叉点早于显示范围",
  "graph.lastCommit": "最近提交 {time}",
  "graph.branchTip": "{name}（点击查看分支详情）",
  "graph.today": "今天",
  "graph.yesterday": "昨天",
  "graph.weekdays": "日一二三四五六",
  "graph.date.md": "{m}月{d}日",
  "graph.date.day": "{date} 周{wd}",
  "graph.time.now": "刚刚",
  "graph.time.min": "{n} 分钟前",
  "graph.time.hour": "{n} 小时前",
  "graph.time.day": "{n} 天前",
  "graph.empty": "没有符合筛选条件的分支",
};

// Geometry (px). Rows are stacked top-down, newest first; lanes are columns right of the trunk.
const ROW = 26, SEP = 28, CARD = 56, CARD_M = 34, HEAD = 44, PAD_T = 6, PAD_B = 34;
const TX = 20, TRUNK_W = 36, LANE0 = 50, COL = 20, FORK = 20, ELBOW = 7;

const fill = (s, v) => (v ? String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : String(s));
const ms = (iso) => { const v = Date.parse(iso || ""); return Number.isFinite(v) ? v : 0; };
const pad = (n) => String(n).padStart(2, "0");
function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function s(tag, attrs) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  return e;
}
function icon(d, cls) {
  const v = s("svg", { viewBox: "0 0 16 16", class: "gv-ic" + (cls ? " " + cls : ""), "aria-hidden": "true" });
  v.append(s("path", { d }));
  return v;
}
const IC = {
  check: "M3.5 8.2l3 3 6-6.4",
  pr: "M5 3.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM3.5 5v6M5 12.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM14 12.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM12.5 11V6.5a2 2 0 0 0-2-2H8m1.5-2L8 4.5l1.5 2",
  attn: "M8 2.5l6 10.5H2zM8 6.5v3M8 11.2v.3",
};

export function renderProjectGraph(container, graph, ctx = {}) {
  const T = (key, vars) => {
    let r = null;
    try { r = ctx.t ? ctx.t(key, vars) : null; } catch { r = null; }
    return r == null || r === "" || r === key ? fill(GRAPH_STRINGS[key] ?? TREE_STRINGS[key] ?? key, vars) : String(r);
  };
  const TS = (prefix, v) => { const k = prefix + v, r = T(k); return r === k ? String(v) : r; };   // status word, raw value if unknown
  const now = () => (typeof ctx.now === "function" ? ctx.now() : ctx.now || Date.now());
  const f0 = ctx.filter || {};
  const view = { groups: new Set(f0.groups || []), showMerged: f0.showMerged !== false, showStale: f0.showStale !== false };

  let data = graph || {};
  let known = null;               // { shas:Set, branches:Set } from the previous render, for "new" highlights
  let fresh = { shas: new Set(), branches: new Set() };
  let laneEls = new Map();        // lane id -> elements to highlight
  let hl = null, layoutCache = null;

  // ---------- skeleton ----------
  const root = h("div", "gv-root");
  const bar = h("div", "gv-bar");
  const scroller = h("div", "gv-scroll");
  const body = h("div", "gv-body");
  const tip = h("div", "gv-tip");
  tip.hidden = true;
  scroller.append(body);
  root.append(bar, scroller, tip);
  container.append(root);

  // ---------- people ----------
  const agentKeys = new Set();
  const P = (k) => {
    const p = (ctx.people || {})[k];
    if (p) return p;
    return { key: k, display: k, kind: agentKeys.has(k) ? "agent" : "human", color: "#8b949e", avatar: null };
  };
  const initial = (name) => (String(name || "?").trim()[0] || "?").toUpperCase();
  function who(personKey, agents, withName) {
    const w = h("span", "gv-who");
    const human = personKey && P(personKey).kind !== "agent" ? personKey : null;
    const ags = [];
    for (const a of [personKey && !human ? personKey : null, ...(agents || [])]) if (a && !ags.includes(a)) ags.push(a);
    if (human) {
      const p = P(human);
      const av = h("span", "gv-av", initial(p.display));
      av.style.setProperty("--c", p.color || "#8b949e");
      av.title = p.display;
      if (p.avatar && /^(https?:|\/|\.)/.test(p.avatar)) {
        const img = document.createElement("img");
        img.alt = ""; img.src = p.avatar; av.textContent = ""; av.append(img);
      }
      w.append(av);
      if (withName) w.append(h("span", "gv-pn", p.display));
    } else {
      const ua = h("span", "gv-ua", T("graph.unassigned"));
      ua.title = T("graph.unassignedTip");
      w.append(ua);
    }
    if (ags.length) {
      const sq = h("span", "gv-agents");
      for (const a of ags) {
        const i = h("i");
        i.style.setProperty("--c", P(a).color || "#8b949e");
        i.title = T("graph.agentTip", { name: P(a).display });
        sq.append(i);
      }
      w.append(sq);
    }
    return w;
  }

  // ---------- time ----------
  function md(v) { const d = new Date(v); return T("graph.date.md", { m: d.getMonth() + 1, d: d.getDate() }); }
  function hm(v) { const d = new Date(v); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function full(v) { const d = new Date(v); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm(v)}`; }
  function rel(v) {
    const d = Math.max(0, now() - v);
    if (d < 60e3) return T("graph.time.now");
    if (d < 3600e3) return T("graph.time.min", { n: Math.floor(d / 60e3) });
    if (d < 86400e3) return T("graph.time.hour", { n: Math.floor(d / 3600e3) });
    if (d < 30 * 86400e3) return T("graph.time.day", { n: Math.floor(d / 86400e3) });
    return md(v);
  }
  const dayKey = (v) => { const d = new Date(v); return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); };
  function dayLabel(v) {
    const d = new Date(v), wd = T("graph.weekdays");
    let t = T("graph.date.day", { date: md(v), wd: wd[d.getDay()] || "" });
    const today = dayKey(now());
    if (dayKey(v) === today) t += " · " + T("graph.today");
    else if (dayKey(v + 86400e3) === today) t += " · " + T("graph.yesterday");
    return t;
  }

  // ---------- groups ----------
  const groupsById = () => new Map((data.groups || []).map((g) => [g.id, g]));
  const gColor = (G, id) => (G.get(id) || {}).color || "#8b949e";
  const gName = (G, id) => (G.get(id) || {}).name || id;

  // ---------- layout ----------
  function layout() {
    const G = groupsById();
    const main = data.main || [];
    const mainBy = new Map(main.map((c) => [c.sha, c]));
    const sel = view.groups;
    agentKeys.clear();
    for (const b of data.branches || []) for (const a of [b.agent, ...(b.agents || [])]) if (a) agentKeys.add(a);
    const branches = (data.branches || []).filter((b) => {
      if (b.state === "merged" && (!view.showMerged || !b.mergeSha || !mainBy.has(b.mergeSha))) return false;
      if (b.state === "stale" && !view.showStale) return false;
      return !sel.size || (b.groups || []).some((g) => sel.has(g));
    });
    let seq = 0;
    const rows = [{ kind: "head", key: Infinity, ord: 0, seq: seq++ }];
    const mainRow = new Map();
    let prevKey = Infinity;   // main's array order is authoritative: keys strictly decrease even if dates are skewed
    for (const c of main) {
      const key = Math.min(ms(c.date), prevKey - 1);
      prevKey = key;
      const r = { kind: "commit", c, lane: null, key, ord: 2, seq: seq++ };
      rows.push(r); mainRow.set(c.sha, r);
    }
    const lanes = branches.map((b, i) => {
      const base = mainBy.get(b.base) || null, merge = b.mergeSha ? mainBy.get(b.mergeSha) || null : null;
      const lo = base ? mainRow.get(base.sha).key : -Infinity, hi = merge ? mainRow.get(merge.sha).key : Infinity;
      const gs = (b.groups || []).length ? b.groups : [];
      const L = { id: "l" + i, b, base, merge, rows: [], groups: gs, color: gs.length ? gColor(G, gs[0]) : "#8b949e",
                  squash: !!(merge && !merge.isMerge) };
      let headKey = null;
      for (const c of b.commits || []) {
        const k = Math.min(hi - 1, Math.max(lo + 1, ms(c.date)));
        const r = { kind: "commit", c, lane: L, key: k, ord: 2, seq: seq++ };
        rows.push(r); L.rows.push(r);
        if (headKey == null) headKey = k;
      }
      const ck = merge ? hi - 0.5 : (headKey != null ? headKey : base ? lo + 1 : ms(b.baseDate)) + 0.5;
      L.card = { kind: "card", lane: L, key: ck, ord: 1, seq: seq++ };
      rows.push(L.card);
      return L;
    });
    rows.sort((a, b) => (a.key === b.key ? a.ord - b.ord || a.seq - b.seq : b.key > a.key ? 1 : -1));
    // day separators
    const out = [];
    let lastDay = null;
    for (const r of rows) {
      if (Number.isFinite(r.key) && r.key > 0) {
        const dk = dayKey(r.key);
        if (dk !== lastDay) { out.push({ kind: "sep", key: r.key }); lastDay = dk; }
      }
      out.push(r);
    }
    let y = PAD_T;
    out.forEach((r, i) => {
      r.i = i;
      r.h = r.kind === "head" ? HEAD : r.kind === "sep" ? SEP : r.kind === "card" ? (r.lane.b.state === "merged" ? CARD_M : CARD) : ROW;
      r.y = y; r.cy = y + r.h / 2; y += r.h;
    });
    const H = y + PAD_B;
    // lane allocation: interval colouring, top-down; a column is reused once the lane above has forked off main
    for (const L of lanes) {
      L.top = L.merge ? mainRow.get(L.merge.sha).i : L.card.i;
      L.bottom = L.base ? mainRow.get(L.base.sha).i : out.length + 1;
    }
    const colEnd = [];
    [...lanes].sort((a, b) => a.top - b.top || b.bottom - a.bottom).forEach((L) => {
      let c = colEnd.findIndex((end) => end < L.top);
      if (c < 0) { c = colEnd.length; colEnd.push(0); }
      colEnd[c] = L.bottom; L.col = c; L.x = LANE0 + c * COL;
    });
    const lanesW = colEnd.length ? LANE0 + (colEnd.length - 1) * COL + 14 : TRUNK_W;
    return { G, main, mainRow, rows: out, lanes, H, lanesW, textLeft: lanesW + 26, cols: colEnd.length };
  }

  // ---------- svg ----------
  function reg(id, el) { if (!laneEls.has(id)) laneEls.set(id, []); laneEls.get(id).push(el); el.dataset.lane = id; return el; }
  function drawSvg(Y, width) {
    const svg = s("svg", { width, height: Y.H, class: "gv-svg" });
    const layers = ["hit", "lanes", "trunk", "lead", "dots", "main"].map((n) => { const g = s("g", { class: "gv-" + n }); svg.append(g); return g; });
    const [hit, lanesG, trunkG, leadG, dotsG, mainG] = layers;
    const sel = view.groups;
    const head = Y.rows[0], mains = Y.main.map((c) => Y.mainRow.get(c.sha));
    for (const L of Y.lanes) {
      const x = L.x, st = L.b.state;
      const cls = "gv-lane-el gv-st-" + st + (fresh.branches.has(L.b.name) ? " gv-new" : "");
      const style = `--lc:${L.color}`;
      const yB = L.base ? Y.mainRow.get(L.base.sha).cy : Y.H - 4;
      const yTop = L.merge ? Y.mainRow.get(L.merge.sha).cy : L.card.cy;
      const F = L.base ? Math.min(FORK, yB - yTop) : 0;
      let d = L.base ? `M${TX},${yB} C${x - 4},${yB} ${x},${yB - F * 0.4} ${x},${yB - F}` : `M${x},${Y.H - 30}`;
      let tail = "";
      if (L.merge) {
        const F2 = Math.min(FORK, L.card.cy - yTop + 2);
        d += ` L${x},${yTop + F2}`;
        tail = `M${x},${yTop + F2} C${x},${yTop + F2 * 0.6} ${x - 4},${yTop} ${TX},${yTop}`;
        if (!L.squash) { d += " " + tail.replace(/^M[^C]+/, ""); tail = ""; }
      } else {
        d += ` L${x},${yTop + ELBOW} Q${x},${yTop} ${x + ELBOW},${yTop}`;
      }
      const lead = `M${L.merge ? x : x + ELBOW},${L.card.cy} L${Y.textLeft - 3},${L.card.cy}`;
      const g = reg(L.id, s("g", { class: cls, style }));
      g.append(s("path", { d, class: "gv-lp" }));
      if (tail) g.append(s("path", { d: tail, class: "gv-lp gv-dash" }));
      if (!L.base) g.append(s("path", { d: `M${x},${Y.H - 30} L${x},${Y.H - 4}`, class: "gv-lp gv-dash" }));
      lanesG.append(g);
      const hp = reg(L.id, s("path", { d: d + (tail ? " " + tail : "") + " " + lead, class: "gv-hitp" }));
      hp.dataset.branch = L.b.name;
      hit.append(hp);
      const lg = reg(L.id, s("g", { class: cls, style }));
      lg.append(s("path", { d: lead, class: "gv-halo" }), s("path", { d: lead, class: "gv-lead" }));
      if (L.merge) lg.append(s("circle", { cx: x, cy: L.card.cy, r: 2.6, class: "gv-joint" }));
      if (L.groups.length > 1) {   // stacked colour ticks riding on the lane head: one per group it touches
        const n = L.groups.length, tx = x + (L.merge ? 6 : ELBOW + 5), ty = L.card.cy - (n * 5 - 1.5) / 2;
        L.groups.forEach((gid, k) => lg.append(s("rect", { x: tx, y: ty + k * 5, width: 12, height: 3.5, rx: 1.5, fill: gColor(Y.G, gid), class: "gv-tick" })));
      }
      leadG.append(lg);
      for (const r of L.rows) {
        const dot = reg(L.id, s("circle", { cx: x, cy: r.cy, r: 4, class: "gv-dot gv-bdot " + cls, style }));
        dot.dataset.sha = r.c.sha;
        dotsG.append(dot);
        if (fresh.shas.has(r.c.sha)) dotsG.append(s("circle", { cx: x, cy: r.cy, r: 4, class: "gv-ping", style }));
      }
    }
    // trunk
    const last = mains[mains.length - 1];
    const yEnd = last ? last.cy : head.cy;
    trunkG.append(s("path", { d: `M${TX},${head.cy} L${TX},${yEnd}`, class: "gv-tl" }));
    if (last && (last.c.parents || []).length) {
      const tl = s("path", { d: `M${TX},${yEnd} L${TX},${yEnd + 26}`, class: "gv-tl gv-dash gv-tail" });
      tl.append(s("title")); tl.firstChild.textContent = T("graph.main.older");
      trunkG.append(tl);
    }
    mainG.append(s("circle", { cx: TX, cy: head.cy, r: 6.5, class: "gv-headring" }), s("circle", { cx: TX, cy: head.cy, r: 2.8, class: "gv-headdot" }));
    leadG.prepend(s("path", { d: `M${TX + 7},${head.cy} L${Y.textLeft - 3},${head.cy}`, class: "gv-lead gv-mainlead" }));
    for (const r of mains) {
      const c = r.c, dim = sel.size && !(c.groups || []).some((g) => sel.has(g));
      const k = "gv-dot gv-mdot" + (dim ? " gv-dim" : "");
      let dot;
      if (c.isMerge) dot = s("circle", { cx: TX, cy: r.cy, r: 5.2, class: k + " gv-merge" });
      else if (c.mergedPr) dot = s("rect", { x: TX - 4.4, y: r.cy - 4.4, width: 8.8, height: 8.8, rx: 1.5, transform: `rotate(45 ${TX} ${r.cy})`, class: k + " gv-squash" });
      else dot = s("circle", { cx: TX, cy: r.cy, r: 4.2, class: k });
      dot.dataset.sha = c.sha;
      mainG.append(dot);
      if (fresh.shas.has(c.sha)) mainG.append(s("circle", { cx: TX, cy: r.cy, r: 4, class: "gv-ping", style: "--lc:var(--gv-trunk)" }));
    }
    return svg;
  }

  // ---------- rows (DOM) ----------
  function badge(cls, text, title) { const b = h("span", "gv-b " + cls, text); if (title) b.title = title; return b; }
  function chips(G, ids) {
    const w = h("span", "gv-chips");
    for (const id of ids) { const c = h("span", "gv-chip", gName(G, id)); c.style.setProperty("--c", gColor(G, id)); w.append(c); }
    return w;
  }
  function branchCard(Y, L) {
    const b = L.b, G = Y.G, merged = b.state === "merged";
    const card = reg(L.id, h("div", "gv-card gv-st-" + b.state + (fresh.branches.has(b.name) ? " gv-new" : "")));
    card.dataset.branch = b.name; card.tabIndex = 0; card.setAttribute("role", "button");
    card.title = T("graph.branchTip", { name: b.name });
    card.style.setProperty("--lc", L.color);
    const cbar = h("span", "gv-cbar");
    for (const gid of L.groups.length ? L.groups : [null]) { const i = h("i"); i.style.background = gid ? gColor(G, gid) : "#8b949e"; cbar.append(i); }
    const l1 = h("div", "gv-l1");
    l1.append(h("span", "gv-bname", b.name), who(b.person, [b.agent, ...(b.agents || [])], false), chips(G, L.groups));
    const bs = [];
    if (!merged && (b.ahead || b.behind)) {
      const ab = badge("gv-ab", null, T("graph.aheadBehind.tip", { base: data.defaultBranch || "main", ahead: b.ahead || 0, behind: b.behind || 0 }));
      ab.append(h("span", "gv-up", "↑" + (b.ahead || 0)), h("span", "gv-down", "↓" + (b.behind || 0)));
      bs.push(ab);
    }
    if (b.pr) {
      const st = TS("graph.pr.", b.pr.state);
      const pr = badge("gv-pr gv-pr-" + b.pr.state, null, b.pr.url || null);
      pr.append(icon(IC.pr), h("span", null, merged ? T("graph.pr.short", { n: b.pr.number }) : T("graph.pr.badge", { n: b.pr.number, state: st })));
      bs.push(pr);
      if (b.pr.ci && !merged) {
        const g = { success: "✓", failure: "✗", pending: "●" }[b.pr.ci] || "•";
        const ci = badge("gv-ci gv-ci-" + b.pr.ci, null, TS("graph.ci.", b.pr.ci));
        ci.append(h("span", "gv-cig", g), h("span", null, T("graph.ci.label")));
        bs.push(ci);
      }
    }
    if (b.task && !merged) {
      const st = b.task.status, label = TS("graph.task.", st);
      const tb = h("button", "gv-b gv-task gv-task-" + st);
      tb.type = "button";
      tb.dataset.taskModule = b.task.moduleId; tb.dataset.taskId = b.task.taskId;
      tb.title = T("graph.task.tip", { module: b.task.moduleId, task: b.task.taskId, status: label });
      if (st === "review") { tb.append(icon(IC.attn), h("span", null, label)); card.classList.add("gv-attn"); }
      else tb.textContent = T("graph.task.badge", { status: label });
      bs.push(tb);
    }
    if (b.run && (b.run.status === "running" || b.run.status === "failed")) {
      const runner = P(b.run.runner).display || b.run.runner;
      const rb = badge("gv-run gv-run-" + b.run.status, null, T("graph.run.tip", { id: b.run.runId, time: full(ms(b.run.startedAt)) }));
      if (b.run.status === "running") rb.append(h("i", "gv-pulse"));
      rb.append(h("span", null, T("graph.run." + b.run.status, { runner })));
      bs.push(rb);
    }
    const headT = (b.commits || [])[0] ? ms(b.commits[0].date) : 0;
    if (merged) bs.push(badge("gv-merged", T("graph.state.merged", { date: md(ms(b.mergedAt)) }), b.sha ? null : T("graph.state.deleted")));
    if (b.state === "stale") bs.push(badge("gv-stale", T("graph.state.stale", { days: Math.max(14, Math.floor((now() - (headT || ms(b.baseDate))) / 86400e3)) })));
    if (!L.base) bs.push(badge("gv-older", T("graph.base.older")));
    const cb = h("div", "gv-cbody");
    if (merged) { l1.append(...bs); cb.append(l1); }
    else {
      const l2 = h("div", "gv-l2");
      l2.append(...bs);
      if (headT) l2.append(h("span", "gv-when", T("graph.lastCommit", { time: rel(headT) })));
      cb.append(l1, l2);
    }
    card.append(cbar, cb);
    return card;
  }
  function mainCard(Y) {
    const card = h("div", "gv-card gv-maincard");
    card.dataset.branch = data.defaultBranch || "main"; card.tabIndex = 0; card.setAttribute("role", "button");
    const l1 = h("div", "gv-l1");
    l1.append(h("span", "gv-bname", data.defaultBranch || "main"), badge("gv-default", T("graph.main.default")),
      h("span", "gv-meta", T("graph.main.count", { n: Y.main.length })));
    if (Y.main[0]) l1.append(h("span", "gv-when", T("graph.lastCommit", { time: rel(ms(Y.main[0].date)) })));
    card.append(h("span", "gv-cbar gv-cbar-main"), (() => { const cb = h("div", "gv-cbody"); cb.append(l1); return cb; })());
    return card;
  }
  function commitRow(Y, r) {
    const c = r.c, L = r.lane, G = Y.G, sel = view.groups;
    const row = h("div", "gv-row" + (L ? " gv-brow" : " gv-mrow") + (fresh.shas.has(c.sha) ? " gv-new" : ""));
    if (L) { reg(L.id, row); row.style.setProperty("--lc", L.color); if (L.b.state === "stale") row.classList.add("gv-st-stale"); }
    else if (sel.size && !(c.groups || []).some((g) => sel.has(g))) row.classList.add("gv-dim");
    row.dataset.sha = c.sha; row.tabIndex = -1;
    const subj = h("span", "gv-subj");
    if (L) subj.append(h("i", "gv-ltag"));
    if (c.isMerge) {
      subj.classList.add("gv-msubj");
      subj.append(h("span", "gv-mtag", T("graph.merge.row")), h("span", "gv-mbr", c.mergedBranch || c.subject));
      if (c.mergedPr) subj.append(h("span", "gv-prn", "#" + c.mergedPr));
    } else {
      subj.append(h("span", "gv-stext", c.subject));
      if (c.mergedPr) subj.append(h("span", "gv-mtag gv-sq", T("graph.squash.chip")));
    }
    const gd = h("span", "gv-gdots");
    for (const gid of c.groups || []) { const i = h("i"); i.style.setProperty("--c", gColor(G, gid)); i.title = gName(G, gid); gd.append(i); }
    const wcol = h("span", "gv-wcol");
    wcol.append(who(c.person, [c.agent], true));
    row.append(subj, gd, wcol, h("span", "gv-sha", c.short || String(c.sha).slice(0, 7)), h("span", "gv-time", hm(ms(c.date))));
    return row;
  }

  // ---------- toolbar ----------
  function renderBar(emptyNote) {
    const all = data.branches || [];
    const active = all.filter((b) => b.state === "active");
    const review = all.filter((b) => b.state !== "merged" && b.task && b.task.status === "review").length;
    const running = all.filter((b) => b.run && b.run.status === "running").length;
    const r1 = h("div", "gv-bar-row");
    const title = h("div", "gv-title");
    title.append(h("b", null, T("graph.title")), h("span", "gv-sum", T("graph.summary", { branches: all.length, active: active.length })));
    if (review) title.append(h("span", "gv-sum gv-sum-attn", T("graph.summary.review", { n: review })));
    if (running) title.append(h("span", "gv-sum gv-sum-run", T("graph.summary.running", { n: running })));
    const lg = h("div", "gv-legend");
    const li = (svgKids, label) => {
      const it = h("span", "gv-li");
      const v = s("svg", { width: 16, height: 14, viewBox: "0 0 16 14", class: "gv-lsvg", "aria-hidden": "true" });
      svgKids.forEach((k) => v.append(k));
      it.append(v, h("span", null, label));
      lg.append(it);
    };
    li([s("circle", { cx: 8, cy: 7, r: 4, class: "gv-mdot" })], T("graph.legend.commit"));
    li([s("circle", { cx: 8, cy: 7, r: 4.6, class: "gv-mdot gv-merge" })], T("graph.legend.merge"));
    li([s("rect", { x: 4.2, y: 3.2, width: 7.6, height: 7.6, rx: 1.4, transform: "rotate(45 8 7)", class: "gv-mdot gv-squash" })], T("graph.legend.squash"));
    li((data.groups || []).slice(0, 4).map((g, i, a) => s("rect", { x: 1 + i * (14 / a.length), y: 5.5, width: 14 / a.length - 1, height: 3, rx: 1.2, fill: g.color })), T("graph.legend.lane"));
    li([s("rect", { x: 4.5, y: 3.5, width: 7, height: 7, rx: 1.5, class: "gv-lagent" })], T("graph.legend.agent"));
    if (ctx.onModeChange) r1.append(modeSwitch(T, "history", ctx.onModeChange));
    r1.append(title, lg);
    const r2 = h("div", "gv-bar-row");
    const chipsW = h("div", "gv-fchips");
    const allC = h("button", "gv-fchip" + (view.groups.size ? "" : " on"), T("graph.filter.all"));
    allC.type = "button"; allC.dataset.act = "all"; allC.setAttribute("aria-pressed", String(!view.groups.size));
    chipsW.append(allC);
    for (const g of data.groups || []) {
      const n = all.filter((b) => (b.groups || []).includes(g.id) && (view.showMerged || b.state !== "merged") && (view.showStale || b.state !== "stale")).length;
      const on = view.groups.has(g.id);
      const c = h("button", "gv-fchip" + (on ? " on" : ""));
      c.type = "button"; c.dataset.act = "group"; c.dataset.group = g.id; c.setAttribute("aria-pressed", String(on));
      c.style.setProperty("--c", g.color);
      c.title = T("graph.filter.groupTip", { name: g.name });
      c.append(h("i", "gv-fdot"), h("span", null, g.name), h("span", "gv-fn", String(n)));
      chipsW.append(c);
    }
    const tg = (act, on, label) => {
      const b = h("button", "gv-toggle" + (on ? " on" : ""));
      b.type = "button"; b.dataset.act = act; b.setAttribute("aria-pressed", String(on));
      const box = h("span", "gv-box");
      box.append(icon(IC.check));
      b.append(box, h("span", null, label));
      return b;
    };
    r2.append(chipsW, h("span", "gv-vsep"), tg("merged", view.showMerged, T("graph.toggle.merged")), tg("stale", view.showStale, T("graph.toggle.stale")));
    if (emptyNote) r2.append(h("span", "gv-note", T("graph.empty")));
    bar.replaceChildren(r1, r2);
  }

  // ---------- render ----------
  const rowId = (r) => (r.kind === "commit" ? "c:" + r.c.sha : r.kind === "card" ? "b:" + r.lane.b.name : null);
  function render() {
    // anchor: keep the first visible row at the same screen offset across re-renders
    let anchor = null;
    if (layoutCache && scroller.scrollTop > 0) {
      const top = scroller.scrollTop;
      const r = layoutCache.rows.find((x) => x.y + x.h > top && rowId(x));
      if (r) anchor = { id: rowId(r), off: r.y - top };
    }
    const sl = scroller.scrollLeft;
    hideTip(); setHl(null);
    laneEls = new Map();
    const Y = layout();
    layoutCache = Y;
    renderBar(!Y.lanes.length && (data.branches || []).length > 0);
    const minW = Y.textLeft + 560;
    body.style.height = Y.H + "px";
    body.style.minWidth = minW + "px";
    root.style.setProperty("--gv-text-left", Y.textLeft + "px");
    const trunk = h("div", "gv-trunk");
    trunk.style.width = TRUNK_W + "px"; trunk.style.height = Y.H + "px";
    trunk.append(drawSvg(Y, TRUNK_W));
    const lanes = drawSvg(Y, Y.textLeft);   // leaders run up to the card edge, so the svg spans to the text column
    lanes.classList.add("gv-lanesvg");
    const rowsL = h("div", "gv-rows");
    rowsL.style.left = Y.textLeft + "px";
    for (const r of Y.rows) {
      let e;
      if (r.kind === "head") e = mainCard(Y);
      else if (r.kind === "sep") { e = h("div", "gv-sep"); e.append(h("span", null, dayLabel(r.key))); }
      else if (r.kind === "card") e = branchCard(Y, r.lane);
      else e = commitRow(Y, r);
      const wrap = h("div", "gv-r gv-r-" + r.kind);
      wrap.style.top = r.y + "px"; wrap.style.height = r.h + "px";
      wrap.append(e);
      rowsL.append(wrap);
    }
    body.replaceChildren(trunk, lanes, rowsL);
    if (anchor) {
      const r = Y.rows.find((x) => rowId(x) === anchor.id);
      if (r) scroller.scrollTop = Math.max(0, r.y - anchor.off);
    }
    scroller.scrollLeft = sl;
    root.classList.toggle("gv-scrolled", scroller.scrollLeft > 0);
    known = { shas: allShas(data), branches: new Set((data.branches || []).map((b) => b.name)) };
    fresh = { shas: new Set(), branches: new Set() };
  }
  function allShas(g) {
    const set = new Set((g.main || []).map((c) => c.sha));
    for (const b of g.branches || []) for (const c of b.commits || []) set.add(c.sha);
    return set;
  }

  // ---------- hover / tooltip ----------
  function setHl(id) {
    if (id === hl) return;
    if (hl && laneEls.has(hl)) for (const e of laneEls.get(hl)) e.classList.remove("gv-on");
    hl = id;
    root.classList.toggle("gv-hl", !!id);
    if (id && laneEls.has(id)) for (const e of laneEls.get(id)) e.classList.add("gv-on");
  }
  function findCommit(sha) {
    for (const c of data.main || []) if (c.sha === sha) return { c, b: null };
    for (const b of data.branches || []) for (const c of b.commits || []) if (c.sha === sha) return { c, b };
    return null;
  }
  function showTip(dot) {
    const hit = findCommit(dot.dataset.sha);
    if (!hit) return hideTip();
    const { c, b } = hit, G = groupsById();
    const meta = h("div", "gv-tip-meta");
    const names = [c.person && P(c.person).kind !== "agent" ? P(c.person).display : T("graph.unassigned")];
    if (c.agent) names.push(P(c.agent).display);
    meta.append(h("span", "gv-sha", c.short || c.sha.slice(0, 7)), h("span", null, names.join(" · ")), h("span", null, full(ms(c.date))));
    const parts = [h("div", "gv-tip-subj", c.subject), meta];
    if (b) parts.push(h("div", "gv-tip-br", b.name));
    if ((c.groups || []).length) parts.push(chips(G, c.groups));
    tip.replaceChildren(...parts);
    tip.hidden = false;
    const rr = root.getBoundingClientRect(), dr = dot.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = dr.right - rr.left + 10, y = dr.top - rr.top - 6;
    if (x + tw > rr.width - 8) x = dr.left - rr.left - tw - 10;
    if (y + th > rr.height - 8) y = rr.height - th - 8;
    tip.style.left = Math.max(4, x) + "px"; tip.style.top = Math.max(4, y) + "px";
  }
  function hideTip() { tip.hidden = true; }

  // ---------- events ----------
  function emitFilter() {
    if (ctx.onFilterChange) ctx.onFilterChange({ groups: [...view.groups], showMerged: view.showMerged, showStale: view.showStale });
  }
  function onClick(e) {
    const act = e.target.closest("[data-act]");
    if (act && bar.contains(act)) {
      const a = act.dataset.act;
      if (a === "all") view.groups.clear();
      else if (a === "group") { const g = act.dataset.group; view.groups.has(g) ? view.groups.delete(g) : view.groups.add(g); }
      else if (a === "merged") view.showMerged = !view.showMerged;
      else if (a === "stale") view.showStale = !view.showStale;
      render(); emitFilter();
      return;
    }
    const task = e.target.closest("[data-task-id]");
    if (task) { e.stopPropagation(); ctx.openTask && ctx.openTask(task.dataset.taskModule, task.dataset.taskId); return; }
    const br = e.target.closest("[data-branch]");
    if (br) { ctx.openBranch && ctx.openBranch(br.dataset.branch); return; }
    const cm = e.target.closest("[data-sha]");
    if (cm) ctx.openCommit && ctx.openCommit(cm.dataset.sha);
  }
  function onOver(e) {
    const l = e.target.closest("[data-lane]");
    setHl(l && scroller.contains(l) ? l.dataset.lane : null);
    const dot = e.target.closest(".gv-dot");
    if (dot) showTip(dot); else hideTip();
  }
  function onLeave() { setHl(null); hideTip(); }
  function onKey(e) {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".gv-card")) { e.preventDefault(); e.target.click(); }
  }
  function onScroll() { hideTip(); root.classList.toggle("gv-scrolled", scroller.scrollLeft > 0); }
  root.addEventListener("click", onClick);
  root.addEventListener("pointerover", onOver);
  root.addEventListener("pointerleave", onLeave);
  root.addEventListener("keydown", onKey);
  scroller.addEventListener("scroll", onScroll, { passive: true });

  render();

  return {
    update(next) {
      const prev = known;
      data = next || {};
      if (prev) {
        const shas = allShas(data);
        fresh = { shas: new Set([...shas].filter((x) => !prev.shas.has(x))), branches: new Set((data.branches || []).map((b) => b.name).filter((n) => !prev.branches.has(n))) };
      }
      render();
    },
    destroy() {
      root.removeEventListener("click", onClick);
      root.removeEventListener("pointerover", onOver);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("keydown", onKey);
      scroller.removeEventListener("scroll", onScroll);
      root.remove();
      laneEls = new Map();
    },
  };
}

// =====================================================================================================================
// 结构树 (default mode): main → 工程 (state.groups) → 模块 (state.modules) → branch cards (graph.branches).
//   renderProjectTree(container, { graph, state }, ctx) -> { update({ graph, state }), destroy() }
//   ctx = { t, openBranch(name), openCommit(sha), openTask(moduleId, taskId), openModule?(id), people?, now?,
//           view?: { groups?: string[], activeOnly?: boolean, collapsed?: {[groupId]: boolean}, expanded?: string[], q?: string },
//           onViewChange?(view), onModeChange?(mode) }
// Optional data the tree reads if present: graph.main[0].ci ("success"|"failure"|"pending") for the main badge.
// =====================================================================================================================
export const TREE_STRINGS = {
  "tree.mode.tree": "结构树",
  "tree.mode.history": "提交历史",
  "tree.search": "搜索模块、分支、成员",
  "tree.activeOnly": "只看进行中",
  "tree.activeOnlyTip": "隐藏没有分支的已完成和未开始模块",
  "tree.main.default": "默认分支",
  "tree.main.meta": "{n} 个提交 · 最新 {time}",
  "tree.group.tasks": "{done}/{total} 个需求",
  "tree.group.modules": "{n} 个模块",
  "tree.group.branches": "{n} 个分支",
  "tree.group.review": "{n} 个待人工确认",
  "tree.group.running": "{n} 个运行中",
  "tree.group.done": "完成",
  "tree.group.toggle": "展开或折叠「{name}」",
  "tree.mod.active": "进行中",
  "tree.mod.done": "完成",
  "tree.mod.planned": "未开始",
  "tree.mod.review": "待人工确认",
  "tree.mod.blocked": "受阻",
  "tree.mod.progressTip": "已完成 {done}/{total} 个需求",
  "tree.mod.open": "打开模块「{name}」",
  "tree.agentTip": "{agent}（{person} 在用）",
  "tree.agentTipUnassigned": "{agent}（未归属）",
  "tree.quiet": "其余 {n} 个模块",
  "tree.uncat": "未归类分支",
  "tree.uncatTip": "这些分支没有对应到任何模块",
  "tree.br.moreMods": "+{n} 个模块",
  "tree.br.moreModsTip": "也涉及：{names}",
  "tree.br.expandTip": "{name}（点击展开提交）",
  "tree.br.reviewHint": "需求 {module}/{task} 等待人工确认",
  "tree.br.reviewHintTitle": "「{title}」等待人工确认",
  "tree.br.noCommits": "这个分支还没有自己的提交",
  "tree.br.moreCommits": "还有 {n} 个更早的提交",
  "tree.act.commit": "查看提交",
  "tree.act.task": "打开需求",
  "tree.act.pr": "打开 PR",
  "tree.merged.title": "最近合并",
  "tree.merged.none": "30 天内没有合并",
  "tree.merged.tip": "{branch} · {date} 合并（点击查看提交）",
  "tree.merged.more": "另 {n} 个",
  "tree.empty": "没有符合条件的模块或分支",
};

// Fallbacks for existing strings.js keys used by the tree (task type / priority labels); not new keys.
const TF_FALLBACK = {
  "tf.type.feature": "新功能", "tf.type.bug": "修 bug", "tf.type.optimize": "优化", "tf.type.gameplay": "玩法机制", "tf.type.texture": "材质",
  "tf.type.model": "模型", "tf.type.audio": "音效", "tf.type.copy": "文案", "tf.type.balance": "平衡", "tf.type.infra": "工程",
  "tf.prio.P0": "P0 紧急阻塞", "tf.prio.P1": "P1 高", "tf.prio.P2": "P2 中", "tf.prio.P3": "P3 低",
};
const TYPE_ORDER = ["feature", "bug", "optimize", "gameplay", "texture", "model", "audio", "copy", "balance", "infra"];
const PRIOS = ["P0", "P1", "P2", "P3"];
const prioRank = (p) => { const i = PRIOS.indexOf(p); return i < 0 ? 9 : i; };
const typeRank = (t) => { const i = TYPE_ORDER.indexOf(t); return i < 0 ? 99 : i; };
const svgCache = new Map();
/** Several types as overlapping chips (same look as the left tree: first on top, ≤3 then +n); hover lists type, label, count. */
function typeStackEl(types, open, TS) {
  const st = h("span", "tstack");
  const svgOf = (ty) => { if (!svgCache.has(ty)) { const tpl = document.createElement("template"); tpl.innerHTML = TASK_TYPES[ty].svg; svgCache.set(ty, tpl.content); } return svgCache.get(ty).cloneNode(true); };
  types.slice(0, 3).forEach((ty, i) => { const c = h("span", "tsc"); c.style.setProperty("--c", TASK_TYPES[ty].color); c.style.zIndex = String(4 - i); c.append(svgOf(ty)); st.append(c); });
  if (types.length > 3) st.append(h("span", "tsc more", "+" + (types.length - 3)));
  const pop = h("span", "tstack-pop"); pop.setAttribute("aria-hidden", "true");
  for (const ty of types) {
    const r = h("span", "tsp"); r.style.setProperty("--c", TASK_TYPES[ty].color);
    r.append(svgOf(ty), h("span", null, TS("tf.type.", ty)), h("b", null, String(open.filter((t) => t.type === ty).length)));
    pop.append(r);
  }
  st.append(pop);
  st.setAttribute("role", "img"); st.title = ""; // the hover list replaces the row tooltip
  st.setAttribute("aria-label", types.map((ty) => TS("tf.type.", ty)).join("、"));
  return st;
}
/** Task type icon in its colour (tasktypes.js); the label goes to the tooltip. */
function typeEl(type, tip) {
  const d = TASK_TYPES[type];
  if (!d) return null;
  if (!svgCache.has(type)) { const tpl = document.createElement("template"); tpl.innerHTML = d.svg; svgCache.set(type, tpl.content); }   // constant SVG from code
  const sp = h("span", "ttype gv-ttype");
  sp.style.setProperty("--c", d.color);
  sp.title = tip;
  sp.append(svgCache.get(type).cloneNode(true));
  return sp;
}
const ACTIVE_TASKS = ["doing", "review", "blocked"];
const MOD_GLYPH = { active: "◐", done: "✓", planned: "○", review: "⚠", blocked: "✕" };
const MOD_RANK = { review: 1, blocked: 2, active: 3, done: 4, planned: 5 };
const PALETTE = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#9887ef", "#eb6263", "#0aac23"];
const MAX_COMMITS = 8, QUIET_FOLD = 6, MERGED_DAYS = 30, MERGED_MAX = 10;
const IC2 = { chev: "M6 4l4 4-4 4", search: "M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM10.4 10.4L14 14", ext: "M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5" };

/** 结构树 | 提交历史 segmented switch shared by both renderers. */
export function modeSwitch(T, mode, onChange) {
  const w = h("div", "gv-mode");
  w.setAttribute("role", "group");
  for (const m of ["tree", "history"]) {
    const b = h("button", "gv-mode-b" + (m === mode ? " on" : ""), T("tree.mode." + m));
    b.type = "button";
    b.setAttribute("aria-pressed", String(m === mode));
    b.addEventListener("click", (e) => { e.stopPropagation(); if (m !== mode) onChange(m); });
    w.append(b);
  }
  return w;
}
function moduleStatusOf(tasks) {
  const st = (tasks || []).map((t) => t.status);
  if (st.length && st.every((s) => s === "done")) return "done";
  if (st.includes("blocked")) return "blocked";
  if (st.includes("doing")) return "active";
  if (st.includes("review")) return "review";
  return st.includes("done") ? "active" : "planned";
}
function progressOf(m) {
  if (m.progress && m.progress.total) return m.progress;
  const total = (m.tasks || []).length, done = (m.tasks || []).filter((t) => t.status === "done").length;
  return { done, total, pct: total ? Math.round((100 * done) / total) : 0 };
}

export function renderProjectTree(container, input, ctx = {}) {
  const T = (key, vars) => {
    let r = null;
    try { r = ctx.t ? ctx.t(key, vars) : null; } catch { r = null; }
    return r == null || r === "" || r === key ? fill(TREE_STRINGS[key] ?? GRAPH_STRINGS[key] ?? TF_FALLBACK[key] ?? key, vars) : String(r);
  };
  const TS = (prefix, v) => { const k = prefix + v, r = T(k); return r === k ? String(v) : r; };
  const now = () => (typeof ctx.now === "function" ? ctx.now() : ctx.now || Date.now());
  const typeIcon = (type, extra) => typeEl(type, extra ? `${TS("tf.type.", type)} · ${extra}` : TS("tf.type.", type));
  const prioEl = (p) => { const e = h("span", "prio gv-prio " + p, p); e.title = TS("tf.prio.", p); return e; };
  const taskOf = (ref) => { const m = ref && (state.modules || []).find((x) => x.id === ref.moduleId); return (m && (m.tasks || []).find((x) => x.id === ref.taskId)) || null; };
  const v0 = ctx.view || {};
  const view = { groups: new Set(v0.groups || []), activeOnly: !!v0.activeOnly, collapsed: { ...(v0.collapsed || {}) },
                 expanded: new Set(v0.expanded || []), q: v0.q || "" };
  let graph = {}, state = {}, known = null, fresh = new Set();
  const agentKeys = new Set();
  const setData = (inp) => {
    graph = (inp && inp.graph) || {}; state = (inp && inp.state) || {};
    agentKeys.clear();
    for (const b of graph.branches || []) for (const a of [b.agent, ...(b.agents || [])]) if (a) agentKeys.add(a);
    for (const m of state.modules || []) for (const t of m.tasks || []) if (t.agent) agentKeys.add(t.agent);
  };
  setData(input);

  // ---------- people / time ----------
  const P = (k) => {
    const p = (state.people || ctx.people || {})[k];
    return p || { key: k, display: k, kind: agentKeys.has(k) ? "agent" : "human", color: "#8b949e", avatar: null };
  };
  function squares(list) {
    const sq = h("span", "gv-agents");
    for (const x of list) {
      const i = h("i");
      i.style.setProperty("--c", P(x.agent).color || "#8b949e");
      i.title = x.person ? T("tree.agentTip", { agent: P(x.agent).display, person: P(x.person).display }) : T("tree.agentTipUnassigned", { agent: P(x.agent).display });
      sq.append(i);
    }
    return sq;
  }
  function who(personKey, agents, withName) {
    const w = h("span", "gv-who");
    const human = personKey && P(personKey).kind !== "agent" ? personKey : null;
    const ags = [];
    for (const a of [personKey && !human ? personKey : null, ...(agents || [])]) if (a && !ags.includes(a)) ags.push(a);
    if (human) {
      const p = P(human), av = h("span", "gv-av", (String(p.display || "?").trim()[0] || "?").toUpperCase());
      av.style.setProperty("--c", p.color || "#8b949e");
      av.title = p.display;
      if (p.avatar && /^(https?:|\/|\.)/.test(p.avatar)) { const img = document.createElement("img"); img.alt = ""; img.src = p.avatar; av.textContent = ""; av.append(img); }
      w.append(av);
      if (withName) w.append(h("span", "gv-pn", p.display));
    } else { const ua = h("span", "gv-ua", T("graph.unassigned")); ua.title = T("graph.unassignedTip"); w.append(ua); }
    if (ags.length) w.append(squares(ags.map((a) => ({ agent: a, person: human }))));
    return w;
  }
  const md = (v) => { const x = new Date(v); return T("graph.date.md", { m: x.getMonth() + 1, d: x.getDate() }); };
  function rel(v) {
    const d = Math.max(0, now() - v);
    if (d < 60e3) return T("graph.time.now");
    if (d < 3600e3) return T("graph.time.min", { n: Math.floor(d / 60e3) });
    if (d < 86400e3) return T("graph.time.hour", { n: Math.floor(d / 3600e3) });
    if (d < 30 * 86400e3) return T("graph.time.day", { n: Math.floor(d / 86400e3) });
    return md(v);
  }

  // ---------- model ----------
  function modAgents(m) {
    const out = [], seen = new Set();
    const add = (person, agent) => { const k = (person || "") + "|" + agent; if (agent && !seen.has(k)) { seen.add(k); out.push({ person, agent }); } };
    if (Array.isArray(state.members)) {   // same rule as members.js moduleAgents()
      const brMods = new Map([...(state.branches || []), ...(graph.branches || [])].map((b) => [b.name, b.modules || []]));
      const hit = (w) => (w.modules || []).includes(m.id) || (w.tasks || []).some((k) => k.split("/")[0] === m.id) || (w.branches || []).some((b) => (brMods.get(b) || []).includes(m.id));
      const live = (w) => w.state ? w.state !== "assigned" : (w.commits48h || 0) > 0;   // v9: assigned-only agents get no square
      for (const mm of state.members) for (const w of mm.agents || []) if (hit(w) && live(w)) add(mm.person, w.agent);
      for (const w of state.unassignedAgents || []) if (hit(w) && live(w)) add(null, w.agent);
    } else {
      for (const t of m.tasks || []) if (ACTIVE_TASKS.includes(t.status)) add(t.owner || null, t.agent);
      for (const b of graph.branches || []) if (b.state === "active" && (b.modules || []).includes(m.id)) for (const a of [b.agent, ...(b.agents || [])]) add(b.person || null, a);
    }
    return out;
  }
  function model() {
    const gColor = new Map((graph.groups || []).map((g) => [g.id, g.color]));
    const src = state.groups && state.groups.length ? state.groups : graph.groups || [];
    const groups = src.map((g, i) => ({ id: g.id, name: g.name || g.id, color: gColor.get(g.id) || g.color || PALETTE[i % PALETTE.length],
                                        progress: g.progress, mods: [], uncat: [], nBr: 0, nReview: 0, nRun: 0 }));
    const gBy = new Map(groups.map((g) => [g.id, g]));
    const mods = (state.modules || []).map((m) => ({ m, status: m.status || moduleStatusOf(m.tasks), prog: progressOf(m), branches: [] }));
    const mBy = new Map(mods.map((x) => [x.m.id, x]));
    for (const x of mods) { const g = gBy.get(x.m.group); if (g) { g.mods.push(x); if (x.status === "review") g.nReview++; } }
    const top = [];
    for (const b of graph.branches || []) {
      if (b.state === "merged") continue;
      const home = (b.modules || []).find((id) => mBy.has(id) && gBy.has(mBy.get(id).m.group));
      const e = { b, extra: (b.modules || []).filter((id) => id !== home), group: null };
      if (home) { const x = mBy.get(home); x.branches.push(e); e.group = gBy.get(x.m.group); }
      else { e.group = (b.groups || []).map((id) => gBy.get(id)).find(Boolean) || null; (e.group ? e.group.uncat : top).push(e); }
      if (e.group) {
        e.group.nBr++;
        if (b.task && b.task.status === "review" && !(home && mBy.get(home).status === "review")) e.group.nReview++;
        if (b.run && b.run.status === "running") e.group.nRun++;
      }
    }
    for (const g of groups) {
      if (!g.progress || !g.progress.total) {
        const d = g.mods.reduce((a, x) => a + x.prog.done, 0), t = g.mods.reduce((a, x) => a + x.prog.total, 0);
        g.progress = { done: d, total: t, pct: t ? Math.round((100 * d) / t) : 0 };
      }
    }
    return { groups, mBy, top };
  }
  function visible(M) {
    const q = view.q.trim().toLowerCase();
    const has = (s) => !!s && String(s).toLowerCase().includes(q);
    const pm = (k) => !!k && (has(k) || has(P(k).display));
    const brHit = (e) => has(e.b.name) || pm(e.b.person) || [e.b.agent, ...(e.b.agents || [])].some(pm);
    const out = [];
    for (const g of M.groups) {
      if (view.groups.size && !view.groups.has(g.id)) continue;
      const gHit = !q || has(g.name) || has(g.id);
      const mods = [];
      for (const x of g.mods) {
        const mHit = gHit || has(x.m.name) || has(x.m.id) || (x.m.tasks || []).some((t) => pm(t.owner) || pm(t.agent));
        const brs = mHit ? x.branches : x.branches.filter(brHit);
        if (!mHit && !brs.length) continue;
        if (view.activeOnly && !brs.length && (x.status === "done" || x.status === "planned")) continue;
        mods.push({ x, brs });
      }
      mods.sort((a, b) => (a.brs.length ? 0 : MOD_RANK[a.x.status] || 6) - (b.brs.length ? 0 : MOD_RANK[b.x.status] || 6));
      const uncat = gHit ? g.uncat : g.uncat.filter(brHit);
      if ((q || view.activeOnly) && !mods.length && !uncat.length) continue;
      out.push({ g, mods, uncat });
    }
    return { groups: out, top: view.groups.size ? [] : q ? M.top.filter(brHit) : M.top };
  }

  // ---------- skeleton + toolbar (built once so the search box keeps focus across updates) ----------
  const root = h("div", "gv-root pt-root");
  const bar = h("div", "gv-bar");
  const scroller = h("div", "gv-scroll pt-scroll");
  const canvas = h("div", "pt-canvas");
  scroller.append(canvas);
  root.append(bar, scroller);
  container.append(root);
  const r1 = h("div", "gv-bar-row"), r2 = h("div", "gv-bar-row");
  const title = h("div", "gv-title");
  const sbox = h("label", "pt-search");
  const qIn = document.createElement("input");
  qIn.type = "search"; qIn.placeholder = T("tree.search"); qIn.spellcheck = false; qIn.value = view.q;
  qIn.setAttribute("aria-label", T("tree.search"));
  sbox.append(icon(IC2.search), qIn);
  if (ctx.onModeChange) r1.append(modeSwitch(T, "tree", ctx.onModeChange));
  r1.append(title, sbox);
  const chipsW = h("div", "gv-fchips");
  const actT = h("button", "gv-toggle");
  actT.type = "button"; actT.dataset.act = "active"; actT.title = T("tree.activeOnlyTip");
  const box = h("span", "gv-box");
  box.append(icon(IC.check));
  actT.append(box, h("span", null, T("tree.activeOnly")));
  r2.append(chipsW, h("span", "gv-vsep"), actT);
  bar.append(r1, r2);

  function refreshBar(M) {
    const live = (graph.branches || []).filter((b) => b.state !== "merged");
    const review = live.filter((b) => b.task && b.task.status === "review").length;
    const running = live.filter((b) => b.run && b.run.status === "running").length;
    title.replaceChildren(h("b", null, T("graph.title")),
      h("span", "gv-sum", T("graph.summary", { branches: live.length, active: live.filter((b) => b.state === "active").length })));
    if (review) title.append(h("span", "gv-sum gv-sum-attn", T("graph.summary.review", { n: review })));
    if (running) title.append(h("span", "gv-sum gv-sum-run", T("graph.summary.running", { n: running })));
    const all = h("button", "gv-fchip" + (view.groups.size ? "" : " on"), T("graph.filter.all"));
    all.type = "button"; all.dataset.act = "all"; all.setAttribute("aria-pressed", String(!view.groups.size));
    const chips = [all];
    for (const g of M.groups) {
      const on = view.groups.has(g.id), c = h("button", "gv-fchip" + (on ? " on" : ""));
      c.type = "button"; c.dataset.act = "group"; c.dataset.group = g.id; c.setAttribute("aria-pressed", String(on));
      c.style.setProperty("--c", g.color); c.title = T("graph.filter.groupTip", { name: g.name });
      c.append(h("i", "gv-fdot"), h("span", null, g.name), h("span", "gv-fn", g.progress.pct + "%"));
      chips.push(c);
    }
    chipsW.replaceChildren(...chips);
    actT.classList.toggle("on", view.activeOnly);
    actT.setAttribute("aria-pressed", String(view.activeOnly));
  }

  // ---------- nodes ----------
  const node = (cls, ey) => { const li = h("li", "pt-node " + cls); li.style.setProperty("--ey", ey + "px"); return li; };
  const kids = (cls, gap) => { const ul = h("ul", "pt-kids " + cls); ul.style.setProperty("--gap", gap + "px"); return ul; };
  const badge2 = (cls, text, tip) => { const b = h("span", "gv-b " + cls, text); if (tip) b.title = tip; return b; };
  const ciBadge = (ci, label) => {
    const b = badge2("gv-ci gv-ci-" + ci, null, TS("graph.ci.", ci));
    b.append(h("span", "gv-cig", { success: "✓", failure: "✗", pending: "●" }[ci] || "•"), h("span", null, label));
    return b;
  };
  function mainRow() {
    const main = graph.main || [], row = h("div", "pt-main");
    const ring = s("svg", { width: 18, height: 18, viewBox: "0 0 18 18", class: "pt-ring", "aria-hidden": "true" });
    ring.append(s("circle", { cx: 9, cy: 9, r: 7, class: "gv-headring" }), s("circle", { cx: 9, cy: 9, r: 3, class: "gv-headdot" }));
    const name = h("button", "pt-mainname", graph.defaultBranch || "main");
    name.type = "button"; name.dataset.branchOpen = graph.defaultBranch || "main";
    row.append(ring, name, badge2("gv-default", T("tree.main.default")));
    if (main[0]) row.append(h("span", "pt-meta", T("tree.main.meta", { n: main.length, time: rel(ms(main[0].date)) })));
    const ci = main[0] && (main[0].ci || graph.mainCi);
    if (ci) row.append(ciBadge(ci, TS("graph.ci.", ci)));
    return row;
  }
  function groupNode(V) {
    const { g } = V, li = node("pt-group", 17);
    li.style.setProperty("--gc", g.color);
    const userSet = Object.prototype.hasOwnProperty.call(view.collapsed, g.id);
    const collapsed = !view.q.trim() && (userSet ? view.collapsed[g.id] : g.progress.pct === 100 && !g.nBr);
    const head = h("div", "pt-ghead");
    head.dataset.gtoggle = g.id; head.tabIndex = 0; head.setAttribute("role", "button");
    head.setAttribute("aria-expanded", String(!collapsed)); head.title = T("tree.group.toggle", { name: g.name });
    const tw = h("span", "pt-tw" + (collapsed ? "" : " open"));
    tw.append(icon(IC2.chev));
    head.append(h("i", "pt-gdot"), h("span", "pt-gname", g.name), tw);
    if (g.progress.pct === 100) head.append(h("span", "pt-gdone", "✓ " + T("tree.group.done")));
    else {
      const pb = h("span", "pt-pbar"), fillEl = h("i");
      fillEl.style.width = g.progress.pct + "%"; pb.append(fillEl);
      head.append(pb, h("span", "pt-pct", g.progress.pct + "%"));
    }
    const meta = [T("tree.group.tasks", { done: g.progress.done, total: g.progress.total }), T("tree.group.modules", { n: g.mods.length })];
    if (g.nBr) meta.push(T("tree.group.branches", { n: g.nBr }));
    head.append(h("span", "pt-meta", meta.join(" · ")));
    if (g.nReview) head.append(h("span", "pt-gsig pt-gsig-attn", "⚠ " + T("tree.group.review", { n: g.nReview })));
    if (g.nRun) { const r = h("span", "pt-gsig pt-gsig-run"); r.append(h("i", "gv-pulse"), h("span", null, T("tree.group.running", { n: g.nRun }))); head.append(r); }
    li.append(head);
    if (collapsed) { li.classList.add("pt-collapsed"); return li; }
    const ul = kids("pt-l2", 12);
    const quiet = V.mods.filter((y) => !y.brs.length && (y.x.status === "done" || y.x.status === "planned"));
    const fold = quiet.length > QUIET_FOLD;
    for (const y of V.mods) if (!fold || !quiet.includes(y)) ul.append(modNode(y, g));
    if (fold) ul.append(quietNode(quiet));
    if (V.uncat.length) ul.append(uncatNode(V.uncat, g.color, false));
    if (ul.children.length) li.append(ul);
    return li;
  }
  function modNode({ x, brs }, g) {
    const m = x.m, st = x.status, li = node("pt-mod pt-ms-" + st, 15);
    const row = h("div", "pt-mrow");
    const name = h(ctx.openModule ? "button" : "span", "pt-mname", m.name || m.id);
    if (ctx.openModule) { name.type = "button"; name.dataset.modOpen = m.id; name.title = T("tree.mod.open", { name: m.name || m.id }); }
    const ic = h("span", "pt-mic pt-st-" + st, MOD_GLYPH[st] || "○");
    ic.title = TS("tree.mod.", st);
    row.append(name, ic);
    if (st !== "active") row.append(h("span", "pt-mlabel pt-st-" + st, TS("tree.mod.", st)));
    // like the left module tree: highest open priority, then the open tasks' type icons (max 3)
    const open = (m.tasks || []).filter((t) => t.status !== "done" && t.status !== "rejected");
    const top = open.reduce((best, t) => (prioRank(t.priority) < prioRank(best) ? t.priority : best), null);
    if (top) row.append(prioEl(top));
    const types = [...new Set([...open].sort((a, b) => prioRank(a.priority) - prioRank(b.priority) || typeRank(a.type) - typeRank(b.type)).map((t) => t.type).filter((t) => TASK_TYPES[t]))];
    if (types.length) row.append(typeStackEl(types, open, TS));
    if (x.prog.total && st !== "done") { const p = h("span", "pt-mprog", `${x.prog.done}/${x.prog.total}`); p.title = T("tree.mod.progressTip", x.prog); row.append(p); }
    const ags = modAgents(m);
    if (ags.length) row.append(squares(ags));
    li.append(row);
    if (brs.length) {
      const ul = kids("pt-l3", 6);
      ul.style.setProperty("--lc", g.color);
      brs.forEach((e) => ul.append(branchNode(e, g.color)));
      li.append(ul);
    }
    return li;
  }
  function quietNode(list) {
    const li = node("pt-quiet", 15), row = h("div", "pt-qrow");
    row.append(h("span", "pt-qlabel", T("tree.quiet", { n: list.length })));
    for (const { x } of list) {
      const c = h(ctx.openModule ? "button" : "span", "pt-qchip");
      if (ctx.openModule) { c.type = "button"; c.dataset.modOpen = x.m.id; }
      c.title = TS("tree.mod.", x.status);
      c.append(h("span", "pt-mic pt-st-" + x.status, MOD_GLYPH[x.status] || "○"), h("span", null, x.m.name || x.m.id));
      row.append(c);
    }
    li.append(row);
    return li;
  }
  function uncatNode(list, color, topLevel) {
    const li = node(topLevel ? "pt-group pt-uncat-top" : "pt-mod pt-uncat", topLevel ? 17 : 15);
    if (topLevel) li.style.setProperty("--gc", color);
    const row = h("div", topLevel ? "pt-ghead pt-static" : "pt-mrow");
    if (topLevel) row.append(h("i", "pt-gdot"));
    const name = h("span", topLevel ? "pt-gname pt-uname" : "pt-mname pt-uname", T("tree.uncat"));
    name.title = T("tree.uncatTip");
    row.append(name, h("span", "pt-meta", T("tree.group.branches", { n: list.length })));
    li.append(row);
    const ul = kids(topLevel ? "pt-l2 pt-l3" : "pt-l3", topLevel ? 12 : 6);
    ul.style.setProperty("--lc", color);
    list.forEach((e) => ul.append(branchNode(e, color)));
    li.append(ul);
    return li;
  }
  function taskBtn(task, text) {
    const tb = h("button", "gv-b gv-task gv-task-" + task.status, text);
    tb.type = "button"; tb.dataset.taskModule = task.moduleId; tb.dataset.taskId = task.taskId;
    tb.title = T("graph.task.tip", { module: task.moduleId, task: task.taskId, status: TS("graph.task.", task.status) });
    return tb;
  }
  function branchNode(e, color) {
    const b = e.b, open = view.expanded.has(b.name), task = b.task, review = !!(task && task.status === "review");
    const li = node("pt-br" + (b.state === "stale" ? " pt-stale" : ""), 20);
    li.style.setProperty("--lc", color);
    const card = h("div", "pt-card" + (open ? " open" : "") + (review ? " pt-attn" : "") + (fresh.has(b.name) ? " gv-new" : ""));
    card.dataset.branch = b.name; card.tabIndex = 0; card.setAttribute("role", "button");
    card.setAttribute("aria-expanded", String(open)); card.title = T("tree.br.expandTip", { name: b.name });
    const l1 = h("div", "pt-c1");
    l1.append(h("span", "pt-bname", b.name));
    if ((b.groups || []).length > 1) {   // touches several 工程: one dot per 工程, the card edge keeps the home colour
      const gs = new Map((graph.groups || []).map((g) => [g.id, g])), gd = h("span", "gv-gdots");
      for (const gid of b.groups) { const i = h("i"); i.style.setProperty("--c", (gs.get(gid) || {}).color || "#8b949e"); i.title = (gs.get(gid) || {}).name || gid; gd.append(i); }
      l1.append(gd);
    }
    if (e.extra.length) {
      const names = e.extra.map((id) => ((state.modules || []).find((x) => x.id === id) || {}).name || id);
      const c = h("span", "pt-more", T("tree.br.moreMods", { n: e.extra.length }));
      c.title = T("tree.br.moreModsTip", { names: names.join("、") });
      l1.append(c);
    }
    const head = (b.commits || [])[0];
    l1.append(h("span", "pt-age", head ? rel(ms(head.date)) : ""));
    const chev = h("span", "pt-tw" + (open ? " open" : ""));
    chev.append(icon(IC2.chev));
    l1.append(chev);
    const l2 = h("div", "pt-c2");
    l2.append(who(b.person, [b.agent, ...(b.agents || [])], false));
    if (b.ahead || b.behind) {
      const ab = badge2("gv-ab", null, T("graph.aheadBehind.tip", { base: graph.defaultBranch || "main", ahead: b.ahead || 0, behind: b.behind || 0 }));
      ab.append(h("span", "gv-up", "↑" + (b.ahead || 0)));
      if (b.behind) ab.append(h("span", "gv-down", "↓" + b.behind));
      l2.append(ab);
    }
    if (b.pr) {
      const st = TS("graph.pr.", b.pr.state), pr = badge2("gv-pr gv-pr-" + b.pr.state, null, st);
      pr.append(icon(IC.pr), h("span", null, T("graph.pr.badge", { n: b.pr.number, state: st })));
      l2.append(pr);
      if (b.pr.ci) l2.append(ciBadge(b.pr.ci, T("graph.ci.label")));
    }
    if (b.run && (b.run.status === "running" || b.run.status === "failed")) {
      const rb = badge2("gv-run gv-run-" + b.run.status, null, T("graph.run.tip", { id: b.run.runId, time: rel(ms(b.run.startedAt)) }));
      if (b.run.status === "running") rb.append(h("i", "gv-pulse"));
      rb.append(h("span", null, T("graph.run." + b.run.status, { runner: P(b.run.runner).display || b.run.runner })));
      l2.append(rb);
    }
    const full = taskOf(task);
    if (task && !review) {
      const tb = taskBtn(task, null), ti = full && typeEl(full.type, "");
      if (ti) { tb.append(ti, h("span", null, TS("graph.task.", task.status))); tb.title = `${TS("tf.type.", full.type)} · ${full.title} — ${tb.title}`; }
      else tb.textContent = T("graph.task.badge", { status: TS("graph.task.", task.status) });
      l2.append(tb);
    }
    if (b.state === "stale") l2.append(badge2("gv-stale", T("graph.state.stale", { days: Math.max(14, Math.floor((now() - (head ? ms(head.date) : ms(b.baseDate))) / 86400e3)) })));
    card.append(l1, l2);
    if (review) {
      const l3 = h("div", "pt-c3"), tb = taskBtn(task, null);
      tb.append(icon(IC.attn), h("span", null, T("graph.task.review")));
      const ti = full && typeIcon(full.type, full.title);
      if (ti) l3.append(ti);
      l3.append(tb, h("span", "pt-hint", full ? T("tree.br.reviewHintTitle", { title: full.title }) : T("tree.br.reviewHint", { module: task.moduleId, task: task.taskId })));
      card.append(l3);
    }
    if (open) card.append(expandedPart(b, color));
    li.append(card);
    return li;
  }
  function expandedPart(b, color) {
    const box = h("div", "pt-exp"), cs = b.commits || [];
    if (!cs.length) box.append(h("div", "pt-none", T("tree.br.noCommits")));
    for (const c of cs.slice(0, MAX_COMMITS)) {
      const r = h("div", "pt-crow");
      r.dataset.csha = c.sha; r.title = c.subject;
      const dot = h("i", "pt-cdot");
      dot.style.background = color;
      r.append(dot, h("span", "pt-csubj", c.subject), who(c.person, [c.agent], true), h("span", "gv-sha", c.short || String(c.sha).slice(0, 7)), h("span", "pt-ctime", rel(ms(c.date))));
      box.append(r);
    }
    if (cs.length > MAX_COMMITS) box.append(h("div", "pt-none", T("tree.br.moreCommits", { n: cs.length - MAX_COMMITS })));
    const acts = h("div", "pt-acts");
    if (cs[0]) { const a = h("button", "pt-btn", T("tree.act.commit")); a.type = "button"; a.dataset.commitOpen = cs[0].sha; acts.append(a); }
    if (b.task) {
      const a = taskBtn(b.task, null), full = taskOf(b.task), ti = full && typeIcon(full.type, full.title);
      a.className = "pt-btn";
      if (ti) a.append(ti);
      a.append(h("span", null, T("tree.act.task")));
      acts.append(a);
    }
    if (b.pr && b.pr.url) {
      const a = document.createElement("a");
      a.className = "pt-btn"; a.href = b.pr.url; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.append(h("span", null, T("tree.act.pr") + " #" + b.pr.number), icon(IC2.ext));
      acts.append(a);
    }
    box.append(acts);
    return box;
  }
  function footer() {
    const cut = now() - MERGED_DAYS * 86400e3, items = [], seen = new Set();
    const mods = state.modules || [], mainBy = new Map((graph.main || []).map((c) => [c.sha, c]));
    const inFilter = (gs) => !view.groups.size || (gs || []).some((g) => view.groups.has(g));
    for (const b of graph.branches || []) {
      if (b.state !== "merged" || ms(b.mergedAt) < cut || !inFilter(b.groups)) continue;
      const mod = mods.find((m) => m.id === ((b.task && b.task.moduleId) || (b.modules || [])[0]));
      const tk = mod && b.task && (mod.tasks || []).find((t) => t.id === b.task.taskId);
      const label = mod ? (tk ? `${mod.name} · ${tk.title}` : mod.name) : b.name.split("/").pop();
      items.push({ sha: b.mergeSha, n: (b.pr && b.pr.number) || (mainBy.get(b.mergeSha) || {}).mergedPr, label, date: ms(b.mergedAt), branch: b.name, type: tk && tk.type });
      if (b.mergeSha) seen.add(b.mergeSha);
    }
    for (const c of graph.main || []) {
      if (!c.mergedPr || seen.has(c.sha) || ms(c.date) < cut || !inFilter(c.groups)) continue;
      const label = c.isMerge ? String(c.mergedBranch || c.subject).split("/").pop() : c.subject.replace(/\s*\(#\d+\)\s*$/, "");
      items.push({ sha: c.sha, n: c.mergedPr, label, date: ms(c.date), branch: c.mergedBranch || c.subject });
    }
    items.sort((a, b) => b.date - a.date);
    const f = h("div", "pt-foot");
    f.append(h("span", "pt-flabel", T("tree.merged.title")));
    if (!items.length) f.append(h("span", "pt-meta", T("tree.merged.none")));
    for (const it of items.slice(0, MERGED_MAX)) {
      const c = h("button", "pt-mchip");
      c.type = "button";
      if (it.sha) c.dataset.commitOpen = it.sha;
      c.title = T("tree.merged.tip", { branch: it.branch, date: md(it.date) });
      if (it.n) c.append(h("span", "pt-mn", "#" + it.n));
      const ti = it.type && typeIcon(it.type);
      if (ti) c.append(ti);
      c.append(h("span", null, it.label));
      f.append(c);
    }
    if (items.length > MERGED_MAX) f.append(h("span", "pt-meta", T("tree.merged.more", { n: items.length - MERGED_MAX })));
    return f;
  }

  // ---------- render ----------
  const headSha = (b) => b.sha || ((b.commits || [])[0] || {}).sha || "";
  function render() {
    const st = scroller.scrollTop, M = model(), V = visible(M);
    refreshBar(M);
    const tree = h("div", "pt-tree");
    const ul = kids("pt-l1", 9);
    V.groups.forEach((G) => ul.append(groupNode(G)));
    if (V.top.length) ul.append(uncatNode(V.top, "#8b949e", true));
    tree.append(mainRow());
    if (ul.children.length) tree.append(ul);
    else tree.append(h("div", "pt-empty", T("tree.empty")));
    canvas.replaceChildren(tree, footer());
    scroller.scrollTop = st;
    known = new Map((graph.branches || []).map((b) => [b.name, headSha(b)]));
    fresh = new Set();
  }
  function emit() {
    if (ctx.onViewChange) ctx.onViewChange({ groups: [...view.groups], activeOnly: view.activeOnly, collapsed: { ...view.collapsed }, expanded: [...view.expanded] });
  }

  // ---------- events ----------
  function onClick(e) {
    const t = e.target;
    const act = t.closest("[data-act]");
    if (act && bar.contains(act)) {
      const a = act.dataset.act;
      if (a === "all") view.groups.clear();
      else if (a === "group") { const g = act.dataset.group; if (view.groups.has(g)) view.groups.delete(g); else view.groups.add(g); }
      else if (a === "active") view.activeOnly = !view.activeOnly;
      render(); emit();
      return;
    }
    if (t.closest("a[href]")) return;   // 打开 PR: the browser follows the link
    const task = t.closest("[data-task-id]");
    if (task) { if (ctx.openTask) ctx.openTask(task.dataset.taskModule, task.dataset.taskId); return; }
    const co = t.closest("[data-commit-open],[data-csha]");
    if (co) { if (ctx.openCommit) ctx.openCommit(co.dataset.commitOpen || co.dataset.csha); return; }
    const mo = t.closest("[data-mod-open]");
    if (mo) { if (ctx.openModule) ctx.openModule(mo.dataset.modOpen); return; }
    const bo = t.closest("[data-branch-open]");
    if (bo) { if (ctx.openBranch) ctx.openBranch(bo.dataset.branchOpen); return; }
    const gt = t.closest("[data-gtoggle]");
    if (gt) { view.collapsed[gt.dataset.gtoggle] = gt.getAttribute("aria-expanded") === "true"; render(); emit(); return; }
    const card = t.closest(".pt-card[data-branch]");
    if (card) {
      const n = card.dataset.branch;
      if (view.expanded.has(n)) view.expanded.delete(n); else view.expanded.add(n);
      render(); emit();
    }
  }
  function onKey(e) {
    if (e.target === qIn) { if (e.key === "Escape" && qIn.value) { qIn.value = ""; view.q = ""; render(); } return; }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".pt-card, .pt-ghead[data-gtoggle]")) { e.preventDefault(); e.target.click(); }
  }
  const onInput = () => { view.q = qIn.value; render(); };
  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKey);
  qIn.addEventListener("input", onInput);
  render();

  return {
    update(next) {
      const prev = known;
      setData(next);
      if (prev) fresh = new Set((graph.branches || []).filter((b) => b.state !== "merged" && prev.get(b.name) !== headSha(b)).map((b) => b.name));
      render();
    },
    destroy() {
      root.removeEventListener("click", onClick);
      root.removeEventListener("keydown", onKey);
      qIn.removeEventListener("input", onInput);
      root.remove();
    },
  };
}

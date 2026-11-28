// 工程视图 (contract v5): git-graph style tree of main + branches, which mods (groups) they touch, and their status.
//   renderProjectGraph(container, graph, ctx) -> { update(graph), destroy() }
//   ctx = { people, t(key, vars), openBranch(name), openCommit(sha), openTask(moduleId, taskId),
//           filter?: { groups?: string[], showMerged?: boolean, showStale?: boolean },   // optional initial filter
//           onFilterChange?(filter), now?: number | () => number }                    // optional
// Pure SVG + DOM. Data only ever goes through textContent / setAttribute. Styles: css/graph.css (gv- prefix).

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
  "graph.task.badge": "任务{status}",
  "graph.task.tip": "任务 {module}/{task}：{status}（点击查看）",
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
    return r == null || r === "" || r === key ? fill(GRAPH_STRINGS[key] ?? key, vars) : String(r);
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

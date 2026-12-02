// Central client store: the last State snapshot, UI state (persisted per viewer), logs/ops and an event bus.
const LS = (k, d) => { try { const v = localStorage.getItem("dc." + k); return v == null ? d : JSON.parse(v); } catch { return d; } };

const defaults = {
  view: "modules", sidebarOpen: true, sidebarW: 300,
  panelOpen: true, panelH: 190, panelTab: "output", panelMax: false,
  tabs: [{ id: "dashboard", kind: "dashboard", title: "", params: {}, preview: false }], active: "dashboard",
  expanded: {}, scmAgent: "", outFilter: "", assetFilter: { module: "", q: "" },
};

export const app = {
  state: null,
  prev: null,
  mock: false,
  conn: "connecting",        // connecting | open | reconnecting
  api: null,                 // transport (real or mock)
  ui: { ...defaults, ...LS("ui", {}) },
  scmMsg: "",                // half-typed commit message (kept out of persisted ui on purpose: drafts live in memory)
  logs: [],
  ops: new Map(),
  pending: new Map(),        // in-flight POSTs (status bar "GitHub 请求中")
  assets: null,              // AssetIndex, fetched lazily
  local: null,               // v13 GET /api/local payload (agent-reported work), kept live by SSE `local`
  update: null,              // v13 self-update state (GET /api/update / SSE `update`; State.update wins when present)
  assetsErr: null,
  lastSnapshotAt: 0,
  _l: {},
  on(evt, fn) { (this._l[evt] ||= []).push(fn); },
  emit(evt, data) { for (const fn of this._l[evt] || []) { try { fn(data); } catch (e) { console.error(e); } } },
  mod(id) { return this.state && this.state.modules.find((m) => m.id === id); },
  group(id) { return this.state && this.state.groups.find((g) => g.id === id); },
  saveUi() {
    try {
      const { tabs, ...rest } = this.ui;
      const keep = tabs.filter((t) => !t.preview && t.kind !== "push").map((t) => ({ id: t.id, kind: t.kind, title: t.title || "", params: t.params || {}, preview: false }));
      localStorage.setItem("dc.ui", JSON.stringify({ ...rest, tabs: keep.length ? keep : defaults.tabs }));
    } catch { /* storage blocked: UI still works, just not remembered */ }
  },
};
if (!app.ui.tabs.some((t) => t.id === app.ui.active)) app.ui.active = app.ui.tabs[0]?.id || "dashboard";
app.ui.tabs = app.ui.tabs.filter((t) => t && t.id && t.kind).map((t) => ({ id: t.id, kind: t.kind, title: t.title || "", params: t.params || {}, preview: false }));

export function log(level, source, message) {
  const e = { ts: new Date().toISOString(), level, source, message };
  pushLog(e);
}
export function pushLog(e) {
  app.logs.push(e);
  if (app.logs.length > 1000) app.logs.splice(0, app.logs.length - 1000);
  app.emit("log", e);
}
export function upsertOp(op) {
  const old = app.ops.get(op.id) || {};
  const merged = { startedAt: old.startedAt || new Date().toISOString(), ...old, ...op, updatedAt: new Date().toISOString() };
  app.ops.set(op.id, merged);
  if (app.ops.size > 200) app.ops.delete(app.ops.keys().next().value);
  app.emit("op", merged);
  return merged;
}

/** Diff two snapshots by id and return the keys of things that visibly changed (for the highlight pulse). */
export function computeFlashes(prev, next) {
  const f = new Set();
  if (!prev || !next || prev.version === next.version) return f;
  const pm = new Map(prev.modules.map((m) => [m.id, m]));
  for (const m of next.modules) {
    const o = pm.get(m.id);
    if (!o) { f.add("mod:" + m.id); continue; }
    if (o.progress.done !== m.progress.done || o.progress.total !== m.progress.total || o.status !== m.status ||
        o.localChanges !== m.localChanges || o.activeBranches.join() !== m.activeBranches.join() ||
        o.owners.join() !== m.owners.join()) f.add("mod:" + m.id);
    const ot = new Map(o.tasks.map((t) => [t.id, t]));
    for (const t of m.tasks) {
      const x = ot.get(t.id);
      if (!x || x.status !== t.status || x.owner !== t.owner || x.agent !== t.agent) f.add(`task:${m.id}/${t.id}`);
    }
  }
  const pg = new Map(prev.groups.map((g) => [g.id, g]));
  for (const g of next.groups) { const o = pg.get(g.id); if (!o || o.progress.done !== g.progress.done) f.add("grp:" + g.id); }
  const pa = new Set(prev.activity.map((a) => a.id));
  for (const a of next.activity) if (!pa.has(a.id)) f.add("act:" + a.id);
  const pb = new Map(prev.branches.map((b) => [b.name, b]));
  for (const b of next.branches) { const o = pb.get(b.name); if (!o || o.sha !== b.sha || o.merged !== b.merged) f.add("br:" + b.name); }
  for (const [k, p] of Object.entries(next.people)) {
    const o = prev.people[k];
    if (!o || o.current.lastActiveAt !== p.current.lastActiveAt || o.current.tasks.join() !== p.current.tasks.join()) f.add("p:" + k);
  }
  const pc = new Set(prev.commits.map((c) => c.sha));
  for (const c of next.commits) if (!pc.has(c.sha)) f.add("c:" + c.sha);
  const pch = new Map(prev.local.changes.map((c) => [c.path, c.x + c.y]));
  for (const c of next.local.changes) if (pch.get(c.path) !== c.x + c.y) f.add("chg:" + c.path);
  if (prev.local.ahead !== next.local.ahead || prev.local.behind !== next.local.behind) f.add("sync-ab");
  if (prev.summary.pct !== next.summary.pct || prev.summary.tasksDone !== next.summary.tasksDone) f.add("sum");
  if (prev.sync.remoteHead !== next.sync.remoteHead) f.add("remote");
  const pp = new Map(prev.pulls.map((p) => [p.number, p.state + p.updatedAt]));
  for (const p of next.pulls) if (pp.get(p.number) !== p.state + p.updatedAt) f.add("pr:" + p.number);
  return f;
}

export function applyFlashes(keys) {
  for (const key of keys) {
    const isNew = key.startsWith("act:") || key.startsWith("c:");
    document.querySelectorAll(`[data-fx="${CSS.escape(key)}"]`).forEach((el) => {
      const cls = isNew ? "fx-new" : "fx-flash";
      el.classList.remove("fx-flash", "fx-new");
      void el.offsetWidth; // restart the animation
      el.classList.add(cls);
      el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
    });
  }
}

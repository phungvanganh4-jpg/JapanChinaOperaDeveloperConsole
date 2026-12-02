// Project view ("工程视图", contract v5): an activity-bar view that opens a full editor tab with two modes from graph-view.js:
//   结构树 (default)  renderProjectTree(host, { graph, state }, ctx)  — re-rendered on every snapshot
//   提交历史          renderProjectGraph(host, graph, ctx)
// The graph comes from GET /api/graph?limit=80 and is refetched when branches/PRs/runs/remote move.
// Mode and per-mode view state persist in app.ui (graphMode, graphTree, graphFilter).
import { app } from "./store.js";
import { registerView } from "./layout.js";
import { registerKind, openTab } from "./tabs.js";
import { registerActions, requestRender } from "./core.js";
import { showView } from "./layout.js";
import { icon } from "./icons.js";
import { esc } from "./util.js";
import { t, th } from "./t.js";
import { openCommit, openModule } from "./commands.js";
import { openTaskPanel } from "./taskflow.js";

let modP = null;
const loadGraphView = () => (modP ||= import("./graph-view.js").catch((e) => { modP = null; throw e; }));
export const openGraph = () => openTab({ id: "graph", kind: "graph", params: {} });
const sig = (s) => [s.sync.remoteHead, s.branches.map((b) => b.name + b.sha + b.merged).join(","), (s.pulls || []).map((p) => p.number + p.state).join(","),
  (s.runs || []).map((r) => r.runId + r.status).join(","),
  ((s.refs && s.refs.local) || []).map((b) => b.name + b.sha).join(",")].join("|");   // v13: local branches are graph nodes too
const graphMode = () => (app.ui.graphMode === "history" ? "history" : "tree");

function pushData(tab) {
  if (!tab.gv || !tab.data) return;
  if (tab.gvMode === "tree") tab.gv.update({ graph: tab.data, state: app.state });
  else tab.gv.update(tab.data);
}
function fetchGraph(tab) {
  tab.sig = sig(app.state);
  tab.loading = true;
  app.api.get("/api/graph", { limit: 80 }).then((g) => { tab.data = g; tab.err = null; pushData(tab); })
    .catch((e) => { tab.err = e.message || String(e); })
    .finally(() => { tab.loading = false; tab._last = null; requestRender(); });
}
function destroyView(tab) {
  if (tab.gv) { try { tab.gv.destroy(); } catch { /* ignore */ } }
  tab.gv = null;
}
function mountView(tab, host) {
  const mode = graphMode();
  loadGraphView().then((m) => {
    if (!host.isConnected || tab.gvHost !== host) return;
    destroyView(tab);
    const common = {
      people: app.state.people,
      t: (k, v) => t(k, v),
      openBranch: (name) => { const b = app.state.branches.find((x) => x.name === name); if (b) openCommit(b.sha); else showView("branches"); },
      openCommit: (sha) => openCommit(sha),
      openTask: (mid, tid) => { openModule(mid, false); setTimeout(() => openTaskPanel(mid, tid), 50); },
      onModeChange: (next) => { app.ui.graphMode = next; app.saveUi(); mountView(tab, host); },
    };
    if (mode === "tree") {
      tab.gv = m.renderProjectTree(host, { graph: tab.data, state: app.state }, {
        ...common,
        openModule: (id) => openModule(id, false),
        view: app.ui.graphTree || undefined,
        onViewChange: (v) => { app.ui.graphTree = v; app.saveUi(); },
      });
    } else {
      tab.gv = m.renderProjectGraph(host, tab.data, {
        ...common,
        filter: app.ui.graphFilter || undefined,
        onFilterChange: (f) => { app.ui.graphFilter = f; app.saveUi(); },
      });
    }
    tab.gvMode = mode;
  }).catch((e) => { host.textContent = t("common.loadFailed", { error: e.message || e }); });
}

registerKind("graph", {
  icon: "branch", iconCls: "c-blue",
  title: () => t("graph.title"), crumbs: () => [t("graph.title")],
  load: fetchGraph,
  onSnapshot(tab, prev, next) {
    if (sig(next) !== tab.sig && !tab.loading) fetchGraph(tab);
    else if (tab.gv && tab.gvMode === "tree" && tab.data) tab.gv.update({ graph: tab.data, state: next });   // modules/tasks moved
  },
  render(tab) {
    if (tab.err && !tab.data) return `<div class="empty" style="padding:40px">${esc(t("common.loadFailed", { error: tab.err }))}</div>`;
    if (!tab.data) return `<div class="empty" style="padding:40px">${esc(t("common.loading"))}</div>`;
    return `<div class="graph-host" data-preserve data-key="graph-host"></div>`;
  },
  mount(tab, pane) {
    const host = pane.querySelector(".graph-host");
    if (!host || !tab.data) return;
    if (tab.gvHost === host && (tab.gv || tab.gvPending === host)) return;
    destroyView(tab);
    tab.gvHost = host;
    tab.gvPending = host;
    mountView(tab, host);
  },
  dispose(tab) { destroyView(tab); tab.gvHost = null; tab.gvPending = null; },
});

registerView("graph", {
  title: t("graph.title"), icon: "branch", tabOnly: "graph",
  onShow: () => openGraph(),
  render() {
    const s = app.state;
    const active = s.branches.filter((b) => !b.isDefault && !b.merged).length;
    return `<div class="empty">${th("graph.side.hint")}<div style="margin-top:10px"><button class="btn" data-action="open-graph">${icon("branch")}${esc(t("graph.side.open"))}</button></div>
      <div class="faint" style="margin-top:10px">${esc(t("graph.summary", { branches: s.branches.length, active }))}</div></div>`;
  },
});
registerActions({ "open-graph": () => openGraph() });

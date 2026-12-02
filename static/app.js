// Entry point: picks the transport (real backend or mock), wires snapshots/logs/ops into the store and boots the UI.
import { app, pushLog, upsertOp, computeFlashes } from "./js/store.js";
import { requestRender, tickRelTimes } from "./js/core.js";
import { realTransport } from "./js/transport.js";
import { mockTransport } from "./js/mock.js";
import { t } from "./js/t.js";
import "./js/layout.js";
import "./js/tabs.js";
import "./js/statusbar.js";
import "./js/panel.js";
import "./js/commands.js";
import "./js/side-modules.js";
import "./js/side-people.js";
import "./js/side-assets.js";
import "./js/dashboard.js";
import "./js/module-tab.js";
import "./js/diff.js";
import "./js/commit-push.js";
import "./js/asset-tab.js";
import "./js/account.js";
import "./js/game.js";
import "./js/taskflow.js";
import "./js/graph-tab.js";
import "./js/mechanics-tab.js";
import "./js/contextmenu.js";
import "./js/side-localrefs.js";
import "./js/side-assets-v13.js";
import { setLocal, setUpdate, onRestart, initV13 } from "./js/localwork.js";

function setState(next) {
  const prev = app.state;
  app.prev = prev;
  app.state = next;
  app.lastSnapshotAt = Date.now();
  if (prev) {
    const f = computeFlashes(prev, next);
    if (f.size) app.pendingFlashes = new Set([...(app.pendingFlashes || []), ...f]);
  }
  document.title = t("common.appTitle", { repo: next.repo.name });
  app.emit("snapshot", { prev, next });
  requestRender();
}
app.on("state", setState);

async function boot() {
  document.querySelector('[data-sash="sidebar"]').title = t("common.sash.sidebar");
  document.querySelector('[data-sash="panel"]').title = t("common.sash.panel");
  const params = new URLSearchParams(location.search);
  let api = null;
  let reason = null;
  let first = null;
  if (params.get("mock") !== "1") {
    const real = realTransport();
    try { first = await real.getState(); api = real; } catch (e) { reason = t("common.demo.fallback", { error: e.message || String(e) }); }
  }
  if (!api) api = await mockTransport({ reason });
  app.api = api;
  app.mock = api.kind === "mock";
  setState(first || (await api.getState()));
  api.connect({
    // Snapshots may arrive out of order: drop stale ones, except the first one after a reconnect.
    snapshot: (next) => {
      if (app.state && next.version <= app.state.version && !app.reconnected) return;
      app.reconnected = false;
      setState(next);
    },
    log: pushLog,
    op: (op) => upsertOp(op),
    local: (p) => setLocal(p),
    update: (u) => setUpdate(u),
    restart: (r) => onRestart(r),
    assets: (a) => app.emit("sse-assets", a),   // v13 §13.4: asset source rebuilt ({current, ready, error?})
    conn: (c) => {
      if (c === "open" && app.conn === "reconnecting") app.reconnected = true;
      app.conn = c;
      requestRender();
    },
  });
  initV13();   // first GET of /api/local, /api/update, /api/health (SSE keeps them fresh)
  setInterval(() => { tickRelTimes(); requestRender(); }, 1000);
}

boot().catch((e) => {
  console.error(e);
  document.getElementById("ed-stack").innerHTML = `<div class="empty" style="padding:40px">${String(e && e.message || e).replace(/</g, "&lt;")}</div>`;
});

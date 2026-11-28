// Gameplay mechanics view (contract v6): activity-bar view + editor tab rendering mechanics-view.js from
// GET /api/mechanics, refetched when the working tree touches src/main/** or the remote HEAD moves.
// Also a read-only source viewer tab (raw working-tree file, jump to line) for ctx.openFile.
import { app } from "./store.js";
import { registerView } from "./layout.js";
import { registerKind, openTab } from "./tabs.js";
import { registerActions, requestRender } from "./core.js";
import { icon } from "./icons.js";
import { esc, basename } from "./util.js";
import { t, th } from "./t.js";
import { S } from "./strings.js";
import { itemIcon, itemName } from "./mcctx.js";
import { openAsset } from "./commands.js";
import { openRecipe } from "./game.js";

let modP = null;
const loadView = () => (modP ||= import("./mechanics-view.js").catch((e) => { modP = null; throw e; }));
export const openMechanics = () => openTab({ id: "mechanics", kind: "mechanics", params: {} });
export const openFile = (path, line = 1) => openTab({ id: "file:" + path, kind: "file", params: { path, line } }, { preview: true });
const sig = (s) => s.sync.remoteHead + "|" + s.local.changes.filter((c) => /(^|\/)src\/main\//.test(c.path)).map((c) => c.path + c.x + c.y).join(",");

function fetchMechanics(tab) {
  tab.sig = sig(app.state); tab.loading = true;
  app.api.get("/api/mechanics", { v: app.state.version }).then((d) => { tab.data = d; tab.err = null; if (tab.mx) tab.mx.update(d); })
    .catch((e) => { tab.err = e.message || String(e); })
    .finally(() => { tab.loading = false; tab._last = null; requestRender(); });
}

registerKind("mechanics", {
  icon: "gear", iconCls: "c-purple",
  title: () => t("mechanics.title"), crumbs: () => [t("mechanics.title")],
  load: fetchMechanics,
  onSnapshot(tab, prev, next) { if (sig(next) !== tab.sig && !tab.loading) fetchMechanics(tab); },
  render(tab) {
    if (tab.err && !tab.data) return `<div class="empty" style="padding:40px">${esc(t("common.loadFailed", { error: tab.err }))}</div>`;
    if (!tab.data) return `<div class="empty" style="padding:40px">${esc(t("common.loading"))}</div>`;
    return `<div class="mx-host" data-preserve data-key="mx-host"></div>`;
  },
  mount(tab, pane) {
    const host = pane.querySelector(".mx-host");
    if (!host || !tab.data || (tab.mx && tab.mxHost === host)) return;
    if (tab.mx) { try { tab.mx.destroy(); } catch { /* ignore */ } tab.mx = null; }
    tab.mxHost = host;
    loadView().then((m) => {
      if (!host.isConnected || tab.mxHost !== host) return;
      tab.mx = m.renderMechanics(host, tab.data, {
        t: (k, v) => (k in S ? t(k, v) : null), itemIcon, itemName, // data-derived keys fall back inside the view
        openFile: (path, line) => openFile(path, line),
        openEntity: (id) => openAsset("entity", id, false),
        openRecipe: (id) => openRecipe(id, false),
      });
    }).catch((e) => { host.textContent = t("common.loadFailed", { error: e.message || e }); });
  },
  dispose(tab) { if (tab.mx) { try { tab.mx.destroy(); } catch { /* ignore */ } } tab.mx = null; },
});

// ---------- read-only source viewer ----------
function loadFile(tab) {
  tab.err = null; tab.text = null;
  if (app.mock) { tab.err = t("mechanics.fileDemo"); tab._last = null; requestRender(); return; }
  fetch(app.api.rawUrl(tab.params.path, "work", app.state.version), { cache: "no-store" })
    .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
    .then((txt) => { tab.text = txt; })
    .catch((e) => { tab.err = e.message || String(e); })
    .finally(() => { tab._last = null; tab.jumped = false; requestRender(); });
}
registerKind("file", {
  icon: "file", title: (tab) => basename(tab.params.path), desc: (tab) => `:${tab.params.line || 1}`,
  tooltip: (tab) => `${tab.params.path}:${tab.params.line || 1}`,
  crumbs: (tab) => tab.params.path.split("/").slice(-4),
  load: loadFile,
  render(tab) {
    const head = `<div class="doc-head">${icon("file")}<span class="dh-path" title="${esc(tab.params.path)}">${esc(tab.params.path)}</span><span class="badge plain">${esc(t("mechanics.fileLine", { n: tab.params.line || 1 }))}</span>
      <span class="grow"></span><span class="faint">${esc(t("mechanics.fileReadOnly"))}</span></div>`;
    if (tab.err) return `<div class="doc">${head}<div class="diff-note warn">${icon("warning")}${esc(t("mechanics.fileMissing", { error: tab.err }))}</div></div>`;
    if (tab.text == null) return `<div class="doc">${head}<div class="diff-note">${esc(t("common.loading"))}</div></div>`;
    const lines = tab.text.split("\n").slice(0, 8000);
    const L = tab.params.line || 1;
    return `<div class="doc">${head}<div class="diff-wrap"><div class="diff src">${lines.map((l, i) => `<div class="dl ${i + 1 === L ? "hit" : ""}" data-ln="${i + 1}"><span class="n">${i + 1}</span><span class="m"></span><span>${esc(l)}</span></div>`).join("")}</div></div></div>`;
  },
  mount(tab, pane) {
    if (tab.jumped || tab.text == null) return;
    const el = pane.querySelector(`.dl[data-ln="${tab.params.line || 1}"]`);
    if (el) { el.scrollIntoView({ block: "center" }); tab.jumped = true; }
  },
});

registerView("mechanics", {
  title: t("mechanics.title"), icon: "gear", tabOnly: "mechanics",
  onShow: () => openMechanics(),
  render: () => `<div class="empty">${th("mechanics.side.hint")}<div style="margin-top:10px"><button class="btn" data-action="open-mechanics">${icon("gear")}${esc(t("mechanics.side.open"))}</button></div></div>`,
});
registerActions({ "open-mechanics": () => openMechanics() });

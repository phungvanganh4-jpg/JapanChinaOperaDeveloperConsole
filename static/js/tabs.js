// Editor group: VS Code-style tabs (preview tabs in italics, pin on double-click / edit), breadcrumbs and per-tab panes.
// Each tab keeps its own pane element, so scroll position and canvases survive tab switches and live snapshots.
import { app } from "./store.js";
import { addRegion, requestRender, registerActions, onAfterRender, openMenu } from "./core.js";
import { morph } from "./morph.js";
import { icon } from "./icons.js";
import { esc } from "./util.js";
import { t as tr, th } from "./t.js";

export const kinds = {};
export function registerKind(name, def) { kinds[name] = def; }

export const activeTab = () => app.ui.tabs.find((t) => t.id === app.ui.active) || null;
const panes = new Map(); // tab id -> element

export function openTab(spec, { preview = false } = {}) {
  const tabs = app.ui.tabs;
  let t = tabs.find((x) => x.id === spec.id);
  if (t) {
    if (!preview) t.preview = false;
    if (spec.params) t.params = { ...t.params, ...spec.params };
  } else {
    t = { params: {}, ...spec, preview };
    const ai = tabs.findIndex((x) => x.id === app.ui.active);
    const pi = preview ? tabs.findIndex((x) => x.preview) : -1;
    if (pi >= 0) { disposePane(tabs[pi]); tabs.splice(pi, 1, t); }
    else tabs.splice(ai >= 0 ? ai + 1 : tabs.length, 0, t);
    const k = kinds[t.kind];
    if (k && k.load) k.load(t);
  }
  app.ui.active = t.id;
  app.saveUi();
  requestRender();
  return t;
}
export function pinTab(id) { const t = app.ui.tabs.find((x) => x.id === id); if (t && t.preview) { t.preview = false; app.saveUi(); requestRender(); } }
export function closeTab(id) {
  const tabs = app.ui.tabs;
  const i = tabs.findIndex((x) => x.id === id);
  if (i < 0) return;
  disposePane(tabs[i]);
  tabs.splice(i, 1);
  if (app.ui.active === id) app.ui.active = (tabs[i] || tabs[i - 1] || {}).id || null;
  app.saveUi();
  requestRender();
}
export function activateTab(id) { if (app.ui.tabs.some((t) => t.id === id)) { app.ui.active = id; app.saveUi(); requestRender(); } }
export function reloadTab(t) { const k = kinds[t.kind]; if (k && k.load) k.load(t); }

function disposePane(t) {
  const k = kinds[t.kind];
  if (k && k.dispose) { try { k.dispose(t); } catch (e) { console.error(e); } }
  const el = panes.get(t.id);
  if (el) el.remove();
  panes.delete(t.id);
}

function tabHtml(t) {
  const k = kinds[t.kind] || {};
  const active = t.id === app.ui.active;
  const ic = typeof k.icon === "function" ? k.icon(t) : k.icon || "file";
  const cls = typeof k.iconCls === "function" ? k.iconCls(t) : k.iconCls || "";
  const title = typeof k.title === "function" ? k.title(t) : t.title;
  const desc = k.desc ? k.desc(t) : "";
  const tip = k.tooltip ? k.tooltip(t) : title;
  return `<div class="tab ${active ? "active" : ""} ${t.preview ? "preview" : ""}" data-key="${esc(t.id)}" role="tab" aria-selected="${active}" tabindex="0"
    data-action="tab-activate" data-id="${esc(t.id)}" data-dbl="tab-pin" data-mid="tab-close" data-ctx="tab-menu" title="${esc(t.preview ? tr("common.tab.previewTip", { title: tip }) : tip)}">
    <span class="ticon ${cls}">${icon(ic)}</span><span class="tlabel">${esc(title)}</span>${desc ? `<span class="tdesc">${esc(desc)}</span>` : ""}
    <button class="tclose" data-action="tab-close" data-id="${esc(t.id)}" aria-label="${esc(tr("common.tab.closeAria", { title }))}" title="${esc(tr("common.tab.close"))}">${icon("close")}</button></div>`;
}

addRegion({ name: "tabs", el: () => document.getElementById("tabs"), html: () => app.ui.tabs.map(tabHtml).join("") });
addRegion({
  name: "crumbs", el: () => document.getElementById("crumbs"),
  html: () => {
    const t = activeTab();
    if (!t) return "";
    const k = kinds[t.kind] || {};
    const parts = k.crumbs ? k.crumbs(t) : [t.title];
    return [`<span class="c">${esc(app.state.repo.name)}</span>`, ...parts.map((p) => `<span class="c">${esc(p)}</span>`)].join(`<span class="sep">${icon("chevR")}</span>`);
  },
});

/** Render the active pane after every region pass. Inactive panes stay as they were (hidden). */
onAfterRender(() => {
  const stack = document.getElementById("ed-stack");
  if (!stack) return;
  const t = activeTab();
  for (const [id, el] of panes) el.hidden = !t || id !== t.id;
  let empty = stack.querySelector(".ed-empty");
  if (!t) {
    if (!empty) {
      empty = document.createElement("div"); empty.className = "ed-empty";
      empty.innerHTML = `<div><div class="big">${icon("dashboard")}</div><div>${th("common.editor.empty")}</div><div style="margin-top:8px"><button class="btn secondary" data-action="open-dashboard">${th("common.editor.openDashboard")}</button>&nbsp;&nbsp;${th("common.editor.paletteHint", { keys: '<span class="kbd">Ctrl</span>+<span class="kbd">Shift</span>+<span class="kbd">P</span>' })}</div></div>`;
      stack.appendChild(empty);
    }
    return;
  }
  if (empty) empty.remove();
  let pane = panes.get(t.id);
  if (!pane) {
    pane = document.createElement("div");
    pane.className = "ed-pane";
    pane.dataset.tab = t.id;
    stack.appendChild(pane);
    panes.set(t.id, pane);
    t._last = null;
  }
  pane.hidden = false;
  const k = kinds[t.kind];
  if (!k) { pane.textContent = tr("common.editor.unknownKind", { kind: t.kind }); return; }
  let html;
  try { html = k.render(t); } catch (e) { console.error(e); html = `<div class="empty">${esc(tr("common.editor.renderFailed", { error: e.message }))}</div>`; }
  if (html !== t._last) { morph(pane, html); t._last = html; }
  if (k.mount) { try { k.mount(t, pane); } catch (e) { console.error(e); } }
});

app.on("snapshot", ({ prev, next }) => {
  if (!prev) { for (const t of app.ui.tabs) { const k = kinds[t.kind]; if (k && k.load && !t.data) k.load(t); } return; }
  for (const t of app.ui.tabs) { const k = kinds[t.kind]; if (k && k.onSnapshot) { try { k.onSnapshot(t, prev, next); } catch (e) { console.error(e); } } }
});

registerActions({
  "tab-activate": (el, ev) => { if (ev.target.closest(".tclose")) return; activateTab(el.dataset.id); },
  "tab-close": (el, ev) => { ev.stopPropagation(); closeTab(el.dataset.id); },
  "tab-pin": (el) => pinTab(el.dataset.id),
  "tab-menu": (el, ev) => {
    const id = el.dataset.id;
    openMenu(ev.clientX, ev.clientY, [
      { label: tr("common.tab.close"), icon: "close", run: () => closeTab(id) },
      { label: tr("common.tab.closeOthers"), run: () => app.ui.tabs.filter((t) => t.id !== id).map((t) => t.id).forEach(closeTab) },
      { label: tr("common.tab.closeRight"), run: () => { const i = app.ui.tabs.findIndex((t) => t.id === id); app.ui.tabs.slice(i + 1).map((t) => t.id).forEach(closeTab); } },
      { sep: true },
      { label: tr("common.tab.pin"), icon: "pin", run: () => pinTab(id) },
    ]);
  },
});

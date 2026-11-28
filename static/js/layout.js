// Workbench chrome: title bar, activity bar, side bar host, resizable sashes, layout toggles.
import { app } from "./store.js";
import { addRegion, requestRender, registerActions, onAfterRender } from "./core.js";
import { icon } from "./icons.js";
import { esc } from "./util.js";
import { t, th } from "./t.js";

export const views = {};   // id -> { title, icon, order, badge?(), actions?(), render() }
export function registerView(id, def) { views[id] = { id, ...def }; }
const ICON_OVERRIDE = { graph: "hierarchy", assets: "palette", game: "creative" }; // keep every activity icon distinct (材质 vs 游戏内容 were both grids)
const ORDER = ["modules", "scm", "team", "branches", "graph", "activity", "assets", "game", "mechanics", "github"];

export function showView(id, { toggle = false } = {}) {
  if (toggle && app.ui.view === id && app.ui.sidebarOpen) app.ui.sidebarOpen = false;
  else { app.ui.view = id; app.ui.sidebarOpen = true; }
  app.saveUi();
  requestRender();
  if (views[id] && views[id].onShow) views[id].onShow();
}
export function togglePanel(force) {
  app.ui.panelOpen = force ?? !app.ui.panelOpen;
  app.saveUi(); requestRender();
}
export function showPanel(tab) { app.ui.panelTab = tab; app.ui.panelOpen = true; app.saveUi(); requestRender(); }

addRegion({
  name: "titlebar", el: () => document.getElementById("titlebar"),
  html: () => {
    const s = app.state;
    return `<div class="tb-brand"><span class="tb-logo">${esc((s.repo.name || "?")[0].toUpperCase())}</span><span>${esc(s.repo.owner)} / <b style="color:var(--fg)">${esc(s.repo.name)}</b></span><span class="faint">${th("common.appName")}</span></div>
      <div class="tb-center"><button class="cmd-center" data-action="palette" title="${esc(t("palette.tip"))}">${icon("search")}<span>${th("palette.centerLabel", { repo: esc(s.repo.name) })}</span></button></div>
      <div class="tb-right">
        ${app.mock ? `<span class="demo-badge" title="${esc(t("common.demo.tip"))}">${icon("info")}${th("common.demo.badge")}</span>` : ""}
        <button class="icon-btn ${app.ui.sidebarOpen ? "on" : ""}" data-action="toggle-sidebar" title="${esc(t("common.toggleSidebar"))}" aria-pressed="${app.ui.sidebarOpen}">${icon("sidebar")}</button>
        <button class="icon-btn ${app.ui.panelOpen ? "on" : ""}" data-action="toggle-panel" title="${esc(t("common.togglePanel"))}" aria-pressed="${app.ui.panelOpen}">${icon("panel")}</button>
      </div>`;
  },
});

addRegion({
  name: "activitybar", el: () => document.getElementById("activitybar"),
  html: () => {
    const cur = views[app.ui.view] && !views[app.ui.view].tabOnly ? app.ui.view : "modules"; // a stored tab-only view falls back to 模块
    const items = ORDER.filter((id) => views[id]).map((id) => {
      const v = views[id];
      const b = v.badge ? v.badge() : null;
      const active = v.tabOnly ? app.ui.active === v.tabOnly : cur === id && app.ui.sidebarOpen;
      return `<button class="ab-item ${active ? "active" : ""}" data-action="show-view" data-id="${id}" title="${esc(v.title)}${v.kbd ? ` (${v.kbd})` : ""}" aria-label="${esc(v.title)}" aria-pressed="${active}">
        ${icon(ICON_OVERRIDE[id] || v.icon)}${b ? `<span class="ab-badge ${b.warn ? "warn" : ""}">${esc(b.text)}</span>` : ""}</button>`;
    }).join("");
    return `<div class="ab-group">${items}</div><div class="ab-group">
      <button class="ab-item" data-action="open-dashboard" title="${esc(t("activity.dashboard"))}" aria-label="${esc(t("activity.dashboard"))}">${icon("dashboard")}</button>
      <button class="ab-item" data-action="palette" title="${esc(t("palette.tip"))}" aria-label="${esc(t("activity.palette"))}">${icon("keyboard")}</button></div>`;
  },
});

addRegion({
  name: "sidebar", el: () => document.getElementById("sidebar-content"),
  html: () => {
    const v = views[app.ui.view] && !views[app.ui.view].tabOnly ? views[app.ui.view] : views.modules;
    if (!v) return "";
    return `<div class="sb-head"><span class="title">${esc(v.title)}</span><div class="actions">${v.actions ? v.actions() : ""}</div></div>
      <div class="sb-body" data-key="sb-${esc(v.id)}">${v.render()}</div>`;
  },
});

onAfterRender(() => {
  const sb = document.getElementById("sidebar");
  sb.classList.toggle("hidden", !app.ui.sidebarOpen);
  sb.style.width = app.ui.sidebarW + "px";
  const panel = document.getElementById("panel");
  panel.classList.toggle("hidden", !app.ui.panelOpen);
  const mainH = document.getElementById("main").clientHeight;
  panel.style.height = (app.ui.panelMax ? Math.max(120, mainH - 70) : Math.min(app.ui.panelH, Math.max(80, mainH - 120))) + "px";
});

// ---------- sashes ----------
document.addEventListener("pointerdown", (ev) => {
  const sash = ev.target.closest("[data-sash]");
  if (!sash) return;
  ev.preventDefault();
  sash.classList.add("dragging");
  sash.setPointerCapture(ev.pointerId);
  const which = sash.dataset.sash;
  const start = { x: ev.clientX, y: ev.clientY, w: app.ui.sidebarW, h: app.ui.panelH };
  const move = (e) => {
    if (which === "sidebar") app.ui.sidebarW = Math.max(180, Math.min(innerWidth * 0.6, start.w + e.clientX - start.x));
    else { app.ui.panelMax = false; app.ui.panelH = Math.max(80, Math.min(innerHeight - 160, start.h - (e.clientY - start.y))); }
    requestRender();
  };
  const up = () => { sash.classList.remove("dragging"); sash.removeEventListener("pointermove", move); app.saveUi(); };
  sash.addEventListener("pointermove", move);
  sash.addEventListener("pointerup", up, { once: true });
  sash.addEventListener("pointercancel", up, { once: true });
});
document.addEventListener("dblclick", (ev) => {
  const sash = ev.target.closest("[data-sash]");
  if (!sash) return;
  if (sash.dataset.sash === "sidebar") app.ui.sidebarW = 300; else app.ui.panelH = 190;
  app.saveUi(); requestRender();
});

registerActions({
  "show-view": (el) => { const v = views[el.dataset.id]; if (v && v.tabOnly) { v.onShow(); requestRender(); return; } showView(el.dataset.id, { toggle: true }); },
  "toggle-sidebar": () => { app.ui.sidebarOpen = !app.ui.sidebarOpen; app.saveUi(); requestRender(); },
  "toggle-panel": () => togglePanel(),
  "toggle-pane": (el) => { const k = el.dataset.id; app.ui.expanded[k] = !(app.ui.expanded[k] ?? el.dataset.def !== "0"); app.saveUi(); requestRender(); },
});

/** Collapsible sidebar section (VS Code "pane"). Expansion state lives in ui.expanded so it survives snapshots. */
export function pane(key, title, body, { count = null, actions = "", open: def = true } = {}) {
  const open = app.ui.expanded[key] ?? def;
  return `<div class="pane" data-key="pane-${esc(key)}"><div class="pane-head" data-action="toggle-pane" data-id="${esc(key)}" data-def="${def ? 1 : 0}" tabindex="0" role="button" aria-expanded="${open}">
    <span class="chev twist ${open ? "open" : ""}">${icon("chevR")}</span><span class="title">${esc(title)}${count != null ? `<span class="count">${esc(count)}</span>` : ""}</span>
    <div class="actions">${actions}</div></div>${open ? `<div class="pane-body">${body}</div>` : ""}</div>`;
}

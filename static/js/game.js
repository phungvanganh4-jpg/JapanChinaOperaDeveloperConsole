// In-game previews built on mcgui.js: the "game content" side view (creative tabs + recipes), recipe tabs
// (renderCrafting / renderCooking), the creative inventory tab (renderCreative) and item tooltips on hover.
import { app } from "./store.js";
import { registerView, pane } from "./layout.js";
import { registerKind, openTab } from "./tabs.js";
import { registerActions, requestRender, onAfterRender } from "./core.js";
import { icon } from "./icons.js";
import { esc, basename, moduleChip } from "./util.js";
import { t, th } from "./t.js";
import { mc, ctx, loadAll, loadItems, itemIcon, itemName, loadMcgui } from "./mcctx.js";

const COOKING = new Set(["minecraft:smelting", "minecraft:blasting", "minecraft:smoking", "minecraft:campfire_cooking"]);
const TYPE_KEY = { "minecraft:crafting_shaped": "shaped", "minecraft:crafting_shapeless": "shapeless", "minecraft:smelting": "smelting",
  "minecraft:blasting": "blasting", "minecraft:smoking": "smoking", "minecraft:campfire_cooking": "campfire" };
export const recipeType = (r) => t("game.type." + (r.special ? "special" : TYPE_KEY[r.type] || "other"));
const EMPTY_PX = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const iconUrls = new Map();

/** Item icon <img>; the actual pixels are filled in asynchronously (and cached as data URLs). */
export function itemImg(id, size = 16) {
  const u = iconUrls.get(id);
  return `<img class="mc-icon ${u === EMPTY_PX ? "none" : ""}" width="${size}" height="${size}" alt="" data-icon="${esc(id)}" src="${u || EMPTY_PX}">`;
}
onAfterRender(() => {
  document.querySelectorAll("img[data-icon]").forEach((im) => {
    const id = im.dataset.icon;
    if (iconUrls.has(id)) return;
    iconUrls.set(id, EMPTY_PX);
    itemIcon(id).then((c) => { if (c) { iconUrls.set(id, c.toDataURL()); requestRender(); } });
  });
});
app.on("mcdata", (k) => { if (k === "reset") iconUrls.clear(); requestRender(); });

const orderedTabs = () => (mc.tabs ? [...mc.tabs].sort((a, b) => (a.kind === "mod" ? 0 : 1) - (b.kind === "mod" ? 0 : 1)) : []);
export const openRecipe = (id, preview = true) => openTab({ id: "recipe:" + id, kind: "recipe", params: { id } }, { preview });
export const openCreative = (selected) => openTab({ id: "creative", kind: "creative", params: { selected: selected || (orderedTabs()[0] || {}).id || null } });

registerView("game", {
  title: t("game.title"), icon: "craft",
  onShow: () => loadAll(),
  actions: () => `<button class="icon-btn" data-action="open-mechanics" title="${esc(t("mechanics.title"))}">${icon("gear")}</button><button class="icon-btn" data-action="open-creative" title="${esc(t("game.openCreative"))}">${icon("creative")}</button>`,
  render() {
    loadAll();
    if (!mc.recipes && !mc.tabs) return `<div class="empty">${esc(mc.err ? t("common.loadFailed", { error: mc.err }) : t("common.loading"))}</div>`;
    const tabsHtml = orderedTabs().map((tb) => `<div class="row tree-row" style="--d:0" data-key="ct-${esc(tb.id)}" data-action="open-creative" data-id="${esc(tb.id)}" tabindex="0" title="${esc(`${tb.id}\n${tb.source}`)}">
        <span class="indent"></span>${tb.icon ? itemImg(tb.icon) : `<span class="ficon">${icon("creative")}</span>`}<span class="label">${esc(tb.title)}</span>
        <span class="end"><span class="badge ${tb.kind === "mod" ? "default" : "plain"}">${esc(t("game.tabKind." + (tb.kind === "mod" ? "mod" : "inject")))}</span><span class="faint" style="font-size:11px">${tb.items.length}</span></span></div>`).join("");
    const recs = (mc.recipes || []).map((r) => {
      const out = r.result && r.result.id;
      const sel = app.ui.active === "recipe:" + r.id;
      return `<div class="row tree-row ${sel ? "selected" : ""}" style="--d:0" data-key="r-${esc(r.id)}" data-action="open-recipe" data-dbl="open-recipe-pin" data-id="${esc(r.id)}" ${out ? `data-item="${esc(out)}"` : ""} tabindex="0" title="${esc(`${r.id}\n${r.path}`)}">
        <span class="indent"></span>${out ? itemImg(out) : `<span class="ficon">${icon("craft")}</span>`}<span class="label">${esc(out ? itemName(out) : basename(r.id.split(":")[1] || r.id))}</span>
        <span class="end">${r.changed ? `<span class="dirty-ind" title="${esc(t("assets.changed"))}"></span>` : ""}<span class="badge ${r.special ? "merged" : "plain"}">${esc(recipeType(r))}</span></span></div>`;
    }).join("");
    return pane("game-tabs", t("game.creative"), tabsHtml || `<div class="empty">${esc(t("game.noTabs"))}</div>`, { count: (mc.tabs || []).length })
      + pane("game-recipes", t("game.recipes"), recs || `<div class="empty">${esc(t("game.noRecipes"))}</div>`, { count: (mc.recipes || []).length });
  },
});

// ---------- recipe tab ----------
function recipeText(r) {
  const ing = (i) => (!i ? null : i.tag ? `#${i.tag}` : i.items && i.items.length ? (i.items.length > 1 ? t("game.anyOf", { first: itemName(i.items[0]), n: i.items.length }) : itemName(i.items[0])) : "?");
  const list = (r.shaped ? r.shaped.grid : r.ingredients || []).map(ing).filter(Boolean);
  const counts = new Map(); for (const x of list) counts.set(x, (counts.get(x) || 0) + 1);
  const inputs = [...counts].map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join(t("common.listSep"));
  const out = r.result ? `${itemName(r.result.id)}${r.result.count > 1 ? " ×" + r.result.count : ""}` : "?";
  return inputs ? t("game.summary", { inputs, output: out }) : "";
}
registerKind("recipe", {
  icon: "craft", iconCls: "c-orange",
  title: (tab) => { const r = (mc.recipes || []).find((x) => x.id === tab.params.id); return r && r.result ? itemName(r.result.id) : basename(tab.params.id.split(":")[1] || tab.params.id); },
  desc: () => t("game.recipeTab"),
  crumbs: (tab) => [t("game.recipes"), tab.params.id],
  load() { loadAll(); },
  render(tab) {
    const r = (mc.recipes || []).find((x) => x.id === tab.params.id);
    if (!r) return `<div class="doc"><div class="diff-note">${esc(mc.recipes ? t("game.recipeMissing", { id: tab.params.id }) : t("common.loading"))}</div></div>`;
    const sc = tab.scale || 3;
    return `<div class="doc mcdoc"><div class="doc-head">${icon("craft")}<span class="dh-path" title="${esc(r.path)}">${esc(r.id)}</span><span class="badge ${r.special ? "merged" : "plain"}">${esc(recipeType(r))}</span>
        ${r.changed ? `<span class="dirty-ind">${esc(t("assets.changed"))}</span>` : ""}${r.modules.map(moduleChip).join("")}<span class="grow"></span>
        <div class="seg">${[2, 3, 4].map((n) => `<button class="${sc === n ? "on" : ""}" data-action="mc-scale" data-id="${n}">${n}×</button>`).join("")}</div></div>
      <div class="mc-stage" data-preserve data-key="mcs-${esc(r.id)}"></div>
      <div class="mc-meta">${r.special ? `<div class="banner info">${icon("info")}<div class="b-body"><b>${esc(t("game.special"))}</b>${r.description ? `<br>${esc(r.description)}` : ""}</div></div>` : ""}
        ${recipeText(r) ? `<div>${esc(recipeText(r))}</div>` : ""}
        ${r.cookingTime != null ? `<div class="faint">${esc(t("game.cooking", { s: (r.cookingTime / 20).toFixed(1), xp: r.experience ?? 0 }))}</div>` : ""}
        <div class="faint mono">${esc(r.path)}</div></div></div>`;
  },
  mount(tab, pane) {
    const host = pane.querySelector(".mc-stage");
    const r = (mc.recipes || []).find((x) => x.id === tab.params.id);
    if (!host || !r) return;
    const key = `${mc.ver}|${tab.scale || 3}`;
    if (tab.gui && tab.guiHost === host && tab.guiKey === key) return;
    if (tab.gui) { try { tab.gui.destroy(); } catch { /* ignore */ } tab.gui = null; }
    tab.guiHost = host; tab.guiKey = key;
    loadMcgui().then((m) => {
      if (tab.guiKey !== key || !host.isConnected) return;
      tab.gui = (COOKING.has(r.type) ? m.renderCooking : m.renderCrafting)(host, r, { ...ctx, scale: tab.scale || 3 }, { scale: tab.scale || 3 });
    }).catch((e) => { host.textContent = t("game.guiFailed", { error: e.message || e }); });
  },
  dispose(tab) { if (tab.gui) { try { tab.gui.destroy(); } catch { /* ignore */ } } tab.gui = null; },
});

// ---------- creative inventory tab ----------
registerKind("creative", {
  icon: "creative", iconCls: "c-green",
  title: () => t("game.creative"), crumbs: () => [t("game.title"), t("game.creative")],
  load() { loadAll(); },
  render(tab) {
    if (!mc.tabs) return `<div class="doc"><div class="diff-note">${esc(mc.err ? t("common.loadFailed", { error: mc.err }) : t("common.loading"))}</div></div>`;
    const sc = tab.scale || 3;
    return `<div class="doc mcdoc"><div class="doc-head">${icon("creative")}<span class="dh-path">${esc(t("game.creative"))}</span><span class="faint">${esc(t("game.creativeHint"))}</span><span class="grow"></span>
      <div class="seg">${[2, 3, 4].map((n) => `<button class="${sc === n ? "on" : ""}" data-action="mc-scale" data-id="${n}">${n}×</button>`).join("")}</div></div>
      <div class="mc-stage" data-preserve data-key="mcs-creative"></div></div>`;
  },
  mount(tab, pane) {
    const host = pane.querySelector(".mc-stage");
    if (!host || !mc.tabs) return;
    const key = `${mc.ver}|${tab.scale || 3}|${tab.params.selected}`;
    if (tab.gui && tab.guiHost === host && tab.guiKey === key) return;
    if (tab.gui) { try { tab.gui.destroy(); } catch { /* ignore */ } tab.gui = null; }
    tab.guiHost = host; tab.guiKey = key;
    loadItems().catch(() => null).then(() => loadMcgui()).then((m) => {
      if (tab.guiKey !== key || !host.isConnected) return;
      tab.gui = m.renderCreative(host, orderedTabs(), { ...ctx, scale: tab.scale || 3 }, { selected: tab.params.selected, scale: tab.scale || 3 });
    }).catch((e) => { host.textContent = t("game.guiFailed", { error: e.message || e }); });
  },
  dispose(tab) { if (tab.gui) { try { tab.gui.destroy(); } catch { /* ignore */ } } tab.gui = null; },
});

// ---------- item tooltip on hover (asset browser, recipe list) ----------
let tipTimer = 0, tipEl = null, tipHandle = null, tipFor = null;
function hideTip() {
  clearTimeout(tipTimer); tipFor = null;
  if (tipHandle) { try { tipHandle.destroy(); } catch { /* ignore */ } tipHandle = null; }
  if (tipEl) tipEl.hidden = true;
}
document.addEventListener("mouseover", (e) => {
  const row = e.target.closest && e.target.closest("#sidebar [data-item]");
  if (!row) { if (tipFor) hideTip(); return; }
  const id = row.dataset.item;
  if (tipFor === id) return;
  hideTip(); tipFor = id;
  tipTimer = setTimeout(async () => {
    const m = await loadMcgui().catch(() => null);
    await loadItems().catch(() => null);
    if (!m || tipFor !== id || !row.isConnected) return;
    if (!tipEl) { tipEl = document.createElement("div"); tipEl.id = "mc-tip"; document.body.appendChild(tipEl); }
    const r = row.getBoundingClientRect();
    tipEl.style.left = Math.min(r.right + 8, innerWidth - 260) + "px";
    tipEl.style.top = Math.max(4, Math.min(r.top - 6, innerHeight - 140)) + "px";
    tipEl.hidden = false;
    const item = (mc.items && mc.items.get(id)) || id;
    tipHandle = m.renderTooltip(tipEl, item, { ...ctx, scale: 2 }, { scale: 2 });
  }, 350);
});
document.addEventListener("scroll", hideTip, true);

registerActions({
  "open-recipe": (el) => openRecipe(el.dataset.id, true),
  "open-recipe-pin": (el) => openRecipe(el.dataset.id, false),
  "open-creative": (el) => openCreative(el && el.dataset ? el.dataset.id : null),
  "mc-scale": (el) => {
    const tb = app.ui.tabs.find((x) => x.id === app.ui.active); if (!tb) return;
    tb.scale = +el.dataset.id;
    if (tb.gui && tb.gui.setScale) { tb.gui.setScale(tb.scale); tb.guiKey = tb.guiKey.replace(/\|\d+(\||$)/, `|${tb.scale}$1`); }
    tb._last = null; requestRender();
  },
});
export { th };

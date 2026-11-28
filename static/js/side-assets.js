// Textures view: asset browser tree (namespace -> category -> assets, plus models / item definitions / blockstates),
// pixelated thumbnails, dirty markers, module filter and search. Also owns the lazily fetched AssetIndex.
import { app } from "./store.js";
import { registerView } from "./layout.js";
import { registerActions, requestRender, openDialog, runOp } from "./core.js";
import { icon } from "./icons.js";
import { esc, basename } from "./util.js";
import { t, th } from "./t.js";
import { mc, loadItems, loadEntities } from "./mcctx.js";

let loading = false;
export function ensureAssets(force = false) {
  if (!app.api || loading || (!force && (app.assets || app.assetsErr))) return;
  loading = true;
  app.api.get("/api/assets", { v: app.state.version })
    .then((a) => { app.assets = a; app.assetsVersion = app.state.version; app.assetsErr = null; app.emit("assets"); })
    .catch((e) => { app.assetsErr = e.message || String(e); })
    .finally(() => { loading = false; requestRender(); });
}
app.on("need-assets", () => ensureAssets());
const assetSig = (s) => s.local.changes.filter((c) => /\/assets\/|\.png$/.test(c.path)).map((c) => c.path + c.x + c.y).join("|");
app.on("snapshot", ({ prev, next }) => { if (app.assets && prev && assetSig(prev) !== assetSig(next)) ensureAssets(true); });

export const texUrl = (id) => app.api.textureUrl(id, app.assetsVersion || app.state.version);
/** Square pixelated thumbnail; animated strips show their first frame. */
export function pix(tex, size = 16) {
  const anim = tex.animated || tex.height > tex.width;
  return `<span class="pix ${anim ? "anim" : ""}" style="width:${size}px;height:${size}px;background-image:url('${esc(texUrl(tex.id))}')"></span>`;
}
export function thumb(tex) {
  return `<div class="tex-thumb" data-key="th-${esc(tex.id)}" data-action="open-asset" data-dbl="open-asset-pinned" data-type="texture" data-id="${esc(tex.id)}" tabindex="0"
    title="${esc(`${tex.id}\n${tex.width}×${tex.height}${tex.animated ? " · " + t("assets.animated") : ""}${tex.changed ? "\n" + t("assets.changed") : ""}`)}">
    <span class="tt-img checker">${pix(tex, 48)}</span><span class="tt-name">${esc(basename(tex.id))}</span>${tex.changed ? `<span class="dirty-ind"></span>` : ""}</div>`;
}

const CATS = ["item", "block", "entity", "particle", "gui", "other"];
/** Item id a texture / item definition stands for (only when /api/items knows it), for the hover tooltip. */
function itemFor(type, id) {
  if (!mc.items) return null;
  const [ns, p] = id.split(":");
  const cand = type === "item" ? id : type === "texture" && p.startsWith("item/") ? `${ns}:${p.slice(5)}` : type === "model" && p.startsWith("item/") ? `${ns}:${p.slice(5)}` : null;
  return cand && mc.items.has(cand) ? cand : null;
}
function row(depth, type, id, label, lead, extra = "", tip = "") {
  const sel = app.ui.active === `asset:${type}:${id}`;
  const item = itemFor(type, id);
  return `<div class="row tree-row ${sel ? "selected" : ""}" style="--d:${depth}" data-key="a-${type}-${esc(id)}" data-action="open-asset" data-dbl="open-asset-pinned" data-type="${type}" data-id="${esc(id)}" ${item ? `data-item="${esc(item)}"` : ""} tabindex="0" role="treeitem" title="${item ? "" : esc(tip || id)}">
    <span class="indent"></span><span class="twist"></span>${lead}<span class="label">${esc(label)}</span><span class="end">${extra}</span></div>`;
}
function folder(depth, key, label, count, body, def = true, lead = "") {
  const open = app.ui.expanded[key] ?? def;
  return `<div class="row tree-row group" style="--d:${depth}" data-key="${esc(key)}" data-action="asset-toggle" data-id="${esc(key)}" data-def="${def ? 1 : 0}" tabindex="0" role="treeitem" aria-expanded="${open}">
    <span class="indent"></span><span class="twist ${open ? "open" : ""}">${icon("chevR")}</span>${lead}<span class="label">${esc(label)}</span><span class="end"><span class="faint" style="font-size:11px">${count}</span></span></div>${open ? body : ""}`;
}
const dirty = (x) => (x.changed ? `<span class="dirty-ind" title="${esc(t("assets.changed"))}"></span>` : "");

registerView("assets", {
  title: t("assets.title"), icon: "texture",
  onShow: () => { ensureAssets(); loadItems().catch(() => null); loadEntities().catch(() => null); },
  actions: () => `<button class="icon-btn" data-action="assets-reload" title="${esc(t("common.refresh"))}">${icon("refresh")}</button>`,
  render() {
    ensureAssets();
    if (!mc.items) loadItems().catch(() => null);
    if (!mc.entities) loadEntities().catch(() => null);
    const a = app.assets;
    if (!a) return `<div class="empty">${esc(app.assetsErr ? t("common.loadFailed", { error: app.assetsErr }) : t("common.loading"))}</div>`;
    const f = app.ui.assetFilter || { module: "", q: "" };
    const q = (f.q || "").toLowerCase();
    const keep = (x) => (!f.module || x.modules.includes(f.module)) && (!q || x.id.toLowerCase().includes(q) || x.path.toLowerCase().includes(q));
    const mods = [...new Set([...a.textures, ...a.models, ...a.items, ...a.blockstates].flatMap((x) => x.modules))];
    const filters = `<div class="sb-filter" style="flex-direction:column"><input class="input" type="search" placeholder="${esc(t("assets.search"))}" value="${esc(f.q || "")}" data-input="assets-q" aria-label="${esc(t("assets.search"))}">
      <select class="select" data-change="assets-module" aria-label="${esc(t("assets.moduleFilter"))}"><option value="" ${!f.module ? "selected" : ""}>${esc(t("assets.allModules"))}</option>
      ${mods.map((id) => `<option value="${esc(id)}" ${f.module === id ? "selected" : ""}>${esc(app.mod(id)?.name || id)}</option>`).join("")}</select></div>`;
    const ents = (mc.entities || []).map((e) => ({ ...e, path: e.renderer || e.id })).filter(keep);
    const nss = [...new Set([...a.textures.map((x) => x.namespace), ...[...a.models, ...a.items, ...a.blockstates, ...ents].map((x) => x.id.split(":")[0])])].sort();
    let total = 0;
    const tree = nss.map((ns) => {
      const inNs = (x) => x.id.split(":")[0] === ns && keep(x);
      const tex = a.textures.filter(inNs), models = a.models.filter(inNs), items = a.items.filter(inNs), bss = a.blockstates.filter(inNs);
      const ens = ents.filter((e) => e.id.split(":")[0] === ns);
      const n = tex.length + models.length + items.length + bss.length + ens.length;
      total += n;
      if (!n) return "";
      const cats = CATS.map((c) => {
        const list = tex.filter((x) => x.category === c);
        if (!list.length) return "";
        return folder(1, `as:${ns}:${c}`, t("assets.cat." + c), list.length, list.map((x) => row(2, "texture", x.id, x.id.split(":")[1].split("/").slice(1).join("/") || x.id, pix(x),
          `${dirty(x)}<span class="faint" style="font-size:11px">${x.width}×${x.height}${x.animated ? " ▶" : ""}</span>`, `${x.path}\n${x.width}×${x.height}`)).join(""));
      }).join("");
      const mrows = models.length ? folder(1, `as:${ns}:models`, t("assets.models"), models.length, models.map((x) => row(2, "model", x.id, x.id.split(":")[1], `<span class="ficon">${icon("cube")}</span>`, dirty(x), `${x.path}${x.parent ? "\nparent: " + x.parent : ""}`)).join(""), false) : "";
      const irows = items.length ? folder(1, `as:${ns}:items`, t("assets.items"), items.length, items.map((x) => row(2, "item", x.id, x.id.split(":")[1], `<span class="ficon">${icon("symbolColor")}</span>`, dirty(x), `${x.path}\n→ ${x.model || "—"}`)).join(""), false) : "";
      const brows = bss.length ? folder(1, `as:${ns}:bs`, t("assets.blockstates"), bss.length, bss.map((x) => row(2, "blockstate", x.id, x.id.split(":")[1], `<span class="ficon">${icon("layers")}</span>`, `${dirty(x)}<span class="faint" style="font-size:11px">${esc(t("assets.variants", { n: x.variants.length }))}</span>`, x.path)).join(""), false) : "";
      const erows = ens.length ? folder(1, `as:${ns}:entities`, t("assets.entities"), ens.length, ens.map((e) => row(2, "entity", e.id, e.name || e.id.split(":")[1], `<span class="ficon">${icon("entity")}</span>`, `<span class="faint" style="font-size:11px">${esc(e.id.split(":")[1])}</span>`, `${e.id}${e.renderer ? "\n" + e.renderer : ""}`)).join(""), true) : "";
      return folder(0, `as:${ns}`, ns, n, erows + cats + mrows + irows + brows, true, `<span class="ficon">${icon("repo")}</span>`);
    }).join("");
    const v = a.vanilla;
    const foot = `<div class="sb-foot">${v.available ? esc(t("assets.vanillaOk", { version: v.version })) : `${esc(t("assets.vanillaMissing", { version: v.version }))}${v.downloadable ? ` <a href="#" data-action="vanilla-download">${esc(t("assets.vanillaDownload"))}</a>` : ""}`}</div>`;
    return filters + (total ? `<div role="tree">${tree}</div>` : `<div class="empty">${esc(t("assets.noMatch"))}</div>`) + foot;
  },
});

/** Explicit, confirmed download of the vanilla client jar (only ever started by this user click). */
export function confirmVanillaDownload() {
  const v = app.assets && app.assets.vanilla;
  openDialog(`<h3>${esc(t("assets.vanillaDlgTitle", { version: v ? v.version : "" }))}</h3><div class="note">${th("assets.vanillaDlgBody", { version: esc(v ? v.version : "") })}</div>
    <div class="btns"><button class="btn secondary" data-k="cancel">${esc(t("common.cancel"))}</button><button class="btn" data-k="ok">${icon("download")}${esc(t("assets.vanillaDlgOk"))}</button></div>`, (dlg, close) => {
    dlg.querySelector('[data-k="cancel"]').onclick = close;
    dlg.querySelector('[data-k="ok"]').onclick = async () => { close(); const r = await runOp("vanilla", "/api/vanilla/download", {}, t("assets.vanillaOp", { version: v ? v.version : "" })); if (r && r.ok) ensureAssets(true); };
    dlg.querySelector('[data-k="ok"]').focus();
  });
}

registerActions({
  "asset-toggle": (el) => { const k = el.dataset.id; app.ui.expanded[k] = !(app.ui.expanded[k] ?? el.dataset.def === "1"); app.saveUi(); requestRender(); },
  "assets-q": (el) => { app.ui.assetFilter = { ...(app.ui.assetFilter || {}), q: el.value }; requestRender(); },
  "assets-module": (el) => { app.ui.assetFilter = { ...(app.ui.assetFilter || {}), module: el.value }; app.saveUi(); requestRender(); },
  "assets-filter-module": (el) => { app.ui.assetFilter = { q: "", module: el.dataset.id }; app.ui.view = "assets"; app.ui.sidebarOpen = true; app.saveUi(); requestRender(); },
  "assets-reload": () => ensureAssets(true),
  "vanilla-download": (el, ev) => { if (ev) ev.preventDefault(); confirmVanillaDownload(); },
});

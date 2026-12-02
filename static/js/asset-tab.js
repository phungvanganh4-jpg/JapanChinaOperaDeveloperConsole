// Asset preview tab: textures (2D inspector + the 3D model that uses them), models, item definitions and blockstates
// (variant picker -> showModels), entity skins (showEntity humanoid). Layouts: 2D / 3D / split.
import { app } from "./store.js";
import { registerKind } from "./tabs.js";
import { registerActions, requestRender } from "./core.js";
import { icon } from "./icons.js";
import { esc, basename, moduleChip } from "./util.js";
import { t, th } from "./t.js";
import { ensureAssets, texUrl, confirmVanillaDownload } from "./side-assets.js";
import { TexView, ZOOMS } from "./texview.js";
import { createViewer } from "./mcrender-loader.js";
import { ctx as mcctx, loadEntities, loadMcgui } from "./mcctx.js";
import { geoModelsFor, isSkinPath, getGeoModel } from "./side-assets-v13.js";   // v13: geo / bbmodel models that wear a texture

const PRESETS = ["gui", "iso", "front", "side", "top"];
const modelCache = new Map();
function getModel(id) {
  const key = `${id}@${app.assetsVersion || 0}`;
  if (!modelCache.has(key)) modelCache.set(key, app.api.get("/api/model", { id, v: app.assetsVersion || app.state.version }).catch((e) => { modelCache.delete(key); throw e; }));
  return modelCache.get(key);
}
function assetsReady() {
  if (app.assets) return Promise.resolve(app.assets);
  return new Promise((res, rej) => {
    const done = () => (app.assets ? res(app.assets) : rej(new Error(app.assetsErr || "assets")));
    app.on("assets", done);
    ensureAssets();
    setTimeout(() => (app.assets ? res(app.assets) : app.assetsErr && rej(new Error(app.assetsErr))), 8000);
  });
}
const active = () => app.ui.tabs.find((x) => x.id === app.ui.active);
const has2d = (tab) => tab.layout === "tex" || tab.layout === "split";
const isGuiTex = (x) => x.category === "gui" || /(^|[:/])gui\//.test(x.id);
const getEntityModel = (id) => app.api.get("/api/entity-model", { id, v: app.assetsVersion || app.state.version });
/** In-game height (blocks) of an entity part tree: y extent of all cubes (pivots summed, rotations ignored) x scale. */
function entityHeight(tree, scale) {
  let lo = Infinity, hi = -Infinity;
  const walk = (part, py) => { const y0 = py + part.pivot[1]; for (const c of part.cubes) { lo = Math.min(lo, y0 + c.origin[1]); hi = Math.max(hi, y0 + c.origin[1] + c.size[1]); } for (const ch of part.children || []) walk(ch, y0); };
  for (const p of tree.parts || []) walk(p, 0);
  return isFinite(lo) ? ((hi - lo) / 16) * (scale || 1) : null;
}
const has3d = (tab) => tab.layout === "3d" || tab.layout === "split";
const hasGui = (tab) => tab.layout === "gui";

async function modelsUsing(texId) {
  const A = app.assets;
  const [ns, p] = texId.split(":");
  const base = p.split("/").pop();
  const same = A.models.filter((m) => m.id.startsWith(ns + ":"));
  const near = same.filter((m) => { const mb = m.id.split("/").pop(); return base.startsWith(mb) || mb.startsWith(base); });
  const pool = [...near, ...same.filter((m) => !near.includes(m))].slice(0, 24);
  const found = [];
  for (const m of pool) {
    try { const r = await getModel(m.id); if (r.textures && r.textures[texId]) found.push(m.id); } catch { /* skip unresolvable */ }
    if (found.length >= 6) break;
  }
  return found;
}

async function load(tab) {
  tab.err = null; tab.loading = true; tab._last = null; requestRender();
  try {
    const A = await assetsReady();
    const { type, id } = tab.params;
    tab.sig = assetSig();
    if (type === "texture") {
      const x = A.textures.find((r) => r.id === id);
      if (!x) throw new Error(t("assets.notFound", { id }));
      tab.rec = x;
      let anim = null;
      if (x.animated) { try { anim = (await app.api.rawJson(x.path + ".mcmeta", "work", app.state.version)).animation || {}; } catch { anim = { frametime: 1 }; } }
      tab.tex = { id, url: texUrl(id), animation: anim, source: "repo" };
      tab.entity = x.category === "entity";
      tab.guiTex = isGuiTex(x);
      tab.candidates = tab.entity ? [] : Array.isArray(x.usedBy) ? x.usedBy.filter((m) => A.models.some((r) => r.id === m)).slice(0, 12) : await modelsUsing(id);
      if (tab.entity) {
        const ents = await loadEntities().catch(() => []);
        tab.entityRec = (ents || []).find((e) => e.texture === id) || null;
        tab.tree = tab.entityRec ? await getEntityModel(tab.entityRec.id).catch(() => null) : null;
      }
      if (!tab.modelId || !tab.candidates.includes(tab.modelId)) tab.modelId = tab.candidates[0] || null;
      tab.models = tab.modelId ? [await getModel(tab.modelId)] : [];
      // v13: a geo / bbmodel model that uses this texture wins; the humanoid layout is only for real skins
      tab.skin = !!(tab.entity && ((await isSkinPath(x.path).catch(() => false)) || (x.width === 64 && (x.height === 64 || x.height === 32))));
      tab.geos = tab.candidates.length ? [] : await geoModelsFor(x.path, tab.skin).catch(() => []);
      if (tab.geos.length && !tab.geos.some((g) => g.path === tab.geoPath)) tab.geoPath = tab.geos[0].path;
      tab.geoModel = tab.geos.length ? await getGeoModel(tab.geoPath).catch(() => null) : null;
      tab.no3d = !tab.candidates.length && !tab.geos.length && !(tab.entity && (tab.skin || tab.tree));
      if (tab.no3d && has3d(tab)) tab.layout = "tex";
      tab.layout ||= tab.guiTex ? "gui" : tab.no3d ? "tex" : "split";
    } else if (type === "model" || type === "item") {
      let mid = id;
      if (type === "item") { tab.rec = A.items.find((r) => r.id === id); mid = tab.rec && tab.rec.model; if (!mid) throw new Error(t("assets.itemNoModel", { id })); }
      else tab.rec = A.models.find((r) => r.id === id);
      tab.modelId = mid;
      tab.models = [await getModel(mid)];
      tab.layout ||= "3d";
    } else if (type === "entity") {
      const ents = await loadEntities();
      const e = (ents || []).find((r) => r.id === id);
      if (!e) throw new Error(t("assets.notFound", { id }));
      tab.entityRec = e; tab.entity = true;
      tab.rec = { id: e.id, path: e.renderer || e.id, modules: e.modules || [], changed: !!e.changed };
      tab.tree = await getEntityModel(id);
      const tx = e.texture && A.textures.find((r) => r.id === e.texture);
      tab.tex = e.texture ? { id: e.texture, url: texUrl(e.texture), animation: null, source: tx ? "repo" : "vanilla" } : null;
      tab.layout ||= tab.tex ? "split" : "3d";
    } else if (type === "blockstate") {
      const bs = await app.api.get("/api/blockstate", { id, v: app.assetsVersion || app.state.version });
      tab.rec = A.blockstates.find((r) => r.id === id);
      tab.variants = bs.variants || [];
      if (tab.vi == null || tab.vi >= tab.variants.length) tab.vi = Math.max(0, tab.variants.findIndex((v) => v.models.length > 1));
      await loadVariant(tab);
      tab.layout ||= "3d";
    }
    if (type !== "texture" && type !== "entity") {
      const refs = texRefs(tab);
      if (!tab.tex || !refs.some((r) => r.id === tab.tex.id)) { const r = refs.find((x) => x.url); tab.tex = r ? { id: r.id, url: r.url, animation: r.animation, source: r.source } : null; }
    }
  } catch (e) { tab.err = e.message || String(e); }
  tab.loading = false; tab._last = null; requestRender();
  show3d(tab);
}
async function loadVariant(tab) {
  const v = tab.variants[tab.vi];
  tab.models = v ? await Promise.all(v.models.map((m) => getModel(m))) : [];
}
function texRefs(tab) {
  const seen = new Map();
  for (const m of tab.models || []) for (const r of Object.values(m.textures || {})) if (!seen.has(r.id)) seen.set(r.id, r);
  return [...seen.values()];
}
function missingOf(tab) { return [...new Set((tab.models || []).flatMap((m) => m.missing || []))]; }
function assetSig() { return app.state.local.changes.filter((c) => /\/assets\/|\.png$/.test(c.path)).map((c) => c.path + c.x + c.y).join("|"); }

function show3d(tab) {
  const v = tab.viewer;
  if (!v || !has3d(tab)) return;
  const p = tab.geoModel && tab.tex && v.showGeoModel ? v.showGeoModel(tab.geoModel, tab.tex.url)
    : tab.entity && tab.tex && tab.tree && v.showEntityModel ? v.showEntityModel(tab.tree, tab.tex.url)
    : tab.entity && tab.tex && (tab.skin || tab.params.type === "entity") ? v.showEntity(tab.tex.url, { layout: "humanoid" }) : v.showModels(tab.models || []);
  Promise.resolve(p).catch((e) => { tab.err3d = e.message || String(e); tab._last = null; requestRender(); });
}

function texTools(tab) {
  const tv = tab.tv;
  const z = tv ? tv.zoom : 0;
  const anim = tv && tv.frames.length > 1;
  return `<div class="panel-tools"><span class="pt-title">${icon("texture")}${esc(tab.tex ? tab.tex.id : "—")}</span><span class="grow"></span>
    <button class="icon-btn" data-action="tex-zoom" data-id="-1" title="${esc(t("assets.tex.zoomOut"))}">${icon("zoomOut")}</button>
    <select class="select" data-change="tex-zoom-set" title="${esc(t("assets.tex.zoom"))}" style="height:22px">${ZOOMS.map((n) => `<option value="${n}" ${n === z ? "selected" : ""}>${n}×</option>`).join("")}</select>
    <button class="icon-btn" data-action="tex-zoom" data-id="1" title="${esc(t("assets.tex.zoomIn"))}">${icon("zoomIn")}</button>
    <button class="icon-btn" data-action="tex-fit" title="${esc(t("assets.tex.fit"))}">${icon("fit")}</button>
    <button class="icon-btn ${tv && tv.grid ? "on" : ""}" data-action="tex-toggle" data-id="grid" aria-pressed="${!!(tv && tv.grid)}" title="${esc(t("assets.tex.grid"))}">${icon("grid")}</button>
    <button class="icon-btn ${tv && tv.checker ? "on" : ""}" data-action="tex-toggle" data-id="checker" aria-pressed="${!!(tv && tv.checker)}" title="${esc(t("assets.tex.checker"))}">${icon("checker")}</button></div>
    ${anim ? `<div class="panel-tools anim-tools"><button class="icon-btn" data-action="tex-play" title="${esc(t(tv.playing ? "assets.tex.pause" : "assets.tex.play"))}">${icon(tv.playing ? "pause" : "play")}</button>
      <button class="icon-btn" data-action="tex-step" data-id="-1" title="${esc(t("assets.tex.prev"))}">${icon("stepB")}</button>
      <input type="range" class="tex-scrub" min="0" max="${tv.frames.length - 1}" value="${tv.frame}" data-input="tex-frame" aria-label="${esc(t("assets.tex.scrub"))}">
      <button class="icon-btn" data-action="tex-step" data-id="1" title="${esc(t("assets.tex.next"))}">${icon("stepF")}</button>
      <span class="faint tex-frame-label">${esc(t("assets.tex.frame", { i: tv.frame + 1, n: tv.frames.length, index: tv.frames[tv.frame] }))}</span></div>` : ""}`;
}
function v3dTools(tab) {
  const o = tab.v3 || (tab.v3 = { preset: tab.entity && !(tab.geos || []).length ? "front" : "iso", grid: true, animate: true });
  return `<div class="panel-tools"><div class="seg">${PRESETS.map((p) => `<button class="${o.preset === p ? "on" : ""}" data-action="v3-preset" data-id="${p}">${esc(t("assets.view." + p))}</button>`).join("")}</div><span class="grow"></span>
    <button class="icon-btn ${o.grid ? "on" : ""}" data-action="v3-toggle" data-id="grid" aria-pressed="${o.grid}" title="${esc(t("assets.view.grid"))}">${icon("grid")}</button>
    <button class="icon-btn ${o.animate ? "on" : ""}" data-action="v3-toggle" data-id="animate" aria-pressed="${o.animate}" title="${esc(t("assets.view.animate"))}">${icon("play")}</button>
    <button class="icon-btn" data-action="v3-shot" title="${esc(t("assets.view.shot"))}">${icon("camera")}</button></div>`;
}

function render(tab) {
  const { type, id } = tab.params;
  const rec = tab.rec;
  const typeLabel = t("assets.type." + type);
  const head = `<div class="doc-head">${icon(type === "texture" ? "texture" : type === "blockstate" ? "layers" : type === "item" ? "symbolColor" : type === "entity" ? "entity" : "cube")}
    <span class="dh-path" title="${esc(rec ? rec.path : id)}">${esc(id)}</span><span class="badge plain">${esc(typeLabel)}</span>
    ${rec && rec.changed ? `<span class="dirty-ind">${esc(t("assets.changed"))}</span>` : ""}${rec ? rec.modules.map(moduleChip).join("") : ""}<span class="grow"></span>
    <div class="seg">${[...(tab.guiTex ? [["gui", "creative", "assets.layout.gui"]] : []), ["tex", "texture", "assets.layout.tex"], ["3d", "cube", "assets.layout.3d"], ["split", "split", "assets.layout.split"]].map(([k, ic, key]) =>
      `<button class="${tab.layout === k ? "on" : ""}" data-action="asset-layout" data-id="${k}" ${k !== "3d" && !tab.tex ? "disabled" : ""} ${(k === "3d" || k === "split") && type === "texture" && (tab.no3d || (!tab.entity && !(tab.candidates || []).length && !(tab.geos || []).length)) ? "disabled" : ""}>${icon(ic)}${esc(t(key))}</button>`).join("")}</div>
    <button class="icon-btn" data-action="asset-reload" title="${esc(t("common.refresh"))}">${icon("refresh")}</button></div>`;
  if (tab.err) return `<div class="asset">${head}<div class="banner error" style="margin:14px">${icon("error")}<div class="b-body">${esc(tab.err)}</div></div></div>`;
  if (!tab.layout) return `<div class="asset">${head}<div class="diff-note">${esc(t("common.loading"))}</div></div>`;
  const miss = missingOf(tab);
  const vanilla = app.assets && app.assets.vanilla;
  const missStrip = miss.length ? `<div class="banner warn asset-miss">${icon("warning")}<div class="b-body"><b>${esc(t("assets.missing", { n: miss.length }))}</b> <span class="mono miss-list">${miss.map(esc).join(", ")}</span>
      ${vanilla && !vanilla.available ? `<div class="faint" style="margin-top:4px">${esc(t("assets.missingVanilla", { version: vanilla.version }))}</div>` : ""}</div>
      ${vanilla && !vanilla.available && vanilla.downloadable ? `<button class="btn secondary sm" data-action="vanilla-download">${icon("download")}${esc(t("assets.vanillaButton"))}</button>` : ""}</div>` : "";
  let pickers = "";
  if (type === "blockstate" && tab.variants) pickers = `<div class="asset-pick"><span class="faint">${esc(t("assets.variant"))}</span><div class="seg wrap">${tab.variants.map((v, i) =>
    `<button class="${i === tab.vi ? "on" : ""}" data-action="bs-variant" data-id="${i}" title="${esc(v.models.join("\n"))}">${esc(v.name || t("assets.variantDefault"))}</button>`).join("")}</div></div>`;
  if (type === "texture" && (tab.candidates || []).length) pickers = `<div class="asset-pick"><span class="faint">${esc(t("assets.usedBy"))}</span><div class="seg wrap">${tab.candidates.map((m) =>
    `<button class="${m === tab.modelId ? "on" : ""}" data-action="tex-model" data-id="${esc(m)}">${esc(m)}</button>`).join("")}</div></div>`;
  if (tab.entity) {
    const e = tab.entityRec;
    const h = tab.tree && e ? entityHeight(tab.tree, e.scale) : null;
    pickers = `<div class="asset-pick">${e ? `<span class="chip" data-action="open-asset" data-type="entity" data-id="${esc(e.id)}" title="${esc(e.renderer || "")}">${icon("entity", "inline-ic")}${esc(e.name || e.id)}</span>
      <span class="faint">${esc(t("assets.entity.model", { kind: e.model.kind === "builtin" ? e.model.name : e.model.kind === "java" ? e.model.className : "?" }))}</span>
      <span class="badge plain" title="${esc(t("assets.entity.scaleTip"))}">${esc(t("assets.entity.scale", { scale: e.scale }))}</span>${h ? `<span class="faint">${esc(t("assets.entity.height", { h: h.toFixed(2) }))}</span>` : ""}`
      : `<span class="faint">${esc(t(tab.skin || type === "entity" ? "assets.entityNote" : "assets.noModel"))}</span>`}</div>`;
  }
  if (type === "texture" && (tab.geos || []).length) {   // v13: rendered on the geo / bbmodel model that wears it
    const g = tab.geos.find((x) => x.path === tab.geoPath) || tab.geos[0];
    pickers = `<div class="asset-pick"><span class="faint" title="${esc(g.path)}">${esc(t("assets.geoNote", { name: g.name }))}</span>${tab.geos.length > 1 ? `<div class="seg wrap">${tab.geos.map((x) =>
      `<button class="${x.path === g.path ? "on" : ""}" data-action="tex-geo" data-id="${esc(x.path)}" title="${esc(x.path)}">${esc(tab.geos.filter((y) => y.name === x.name).length > 1 ? `${x.name} · ${x.kind}` : x.name)}</button>`).join("")}</div>` : ""}</div>`;
  }
  const refs = type === "texture" ? [] : texRefs(tab);
  const strip = refs.length ? `<div class="asset-strip"><span class="faint">${esc(t("assets.modelTextures"))}</span>${refs.map((r) => `<button class="tex-chip ${tab.tex && tab.tex.id === r.id ? "on" : ""} src-${esc(r.source)}" data-action="asset-pick-tex" data-id="${esc(r.id)}" ${r.url ? "" : "disabled"} title="${esc(`${r.id} · ${t("assets.source." + r.source)}`)}">
      <span class="pix checker" style="width:20px;height:20px;${r.url ? `background-image:url('${esc(r.url)}')` : ""}">${r.url ? "" : `<i class="miss-px"></i>`}</span><span>${esc(basename(r.id))}</span></button>`).join("")}</div>` : "";
  const chain = (tab.models || []).length && type !== "texture" ? `<div class="asset-chain faint">${esc(t("assets.chain"))} ${(tab.models || []).map((m) => m.chain.map((c) => `<code class="${(m.missing || []).includes(c) ? "miss" : ""}">${esc(c)}</code>`).join(" → ")).join("<br>")}</div>` : "";
  const isStub = tab.viewer && tab.viewer.isStub;
  return `<div class="asset">${head}${missStrip}${pickers}${strip}
    <div class="asset-body layout-${esc(tab.layout)}">
      ${hasGui(tab) ? `<section class="gui-panel" data-key="guipanel"><div class="mc-stage" data-preserve data-key="guistage"></div></section>` : ""}
      ${has2d(tab) ? `<section class="tex-panel" data-key="texpanel">${texTools(tab)}<div class="tex-host" data-preserve data-key="texhost"></div><div class="tex-info" data-preserve data-key="texinfo"></div></section>` : ""}
      ${has3d(tab) ? `<section class="v3d-panel" data-key="v3dpanel">${v3dTools(tab)}<div class="view3d-host" data-preserve data-key="v3d"><canvas class="view3d-canvas" aria-label="${esc(t("assets.view.canvas"))}"></canvas></div>
        <div class="v3d-foot faint">${esc(t(isStub ? "assets.view.stub" : "assets.view.hint"))}${tab.err3d ? ` · <span style="color:var(--err)">${esc(tab.err3d)}</span>` : ""}</div></section>` : ""}
    </div>${chain}</div>`;
}

function mount(tab, pane) {
  if (has2d(tab)) {
    const host = pane.querySelector(".tex-host"), info = pane.querySelector(".tex-info");
    if (!tab.tv) tab.tv = new TexView((kind) => {
      if (kind === "frame") {
        const p = document.querySelector(`.ed-pane[data-tab="${CSS.escape(tab.id)}"]`);
        const r = p && p.querySelector(".tex-scrub"), l = p && p.querySelector(".tex-frame-label");
        if (r && document.activeElement !== r) r.value = tab.tv.frame;
        if (l) l.textContent = t("assets.tex.frame", { i: tab.tv.frame + 1, n: tab.tv.frames.length, index: tab.tv.frames[tab.tv.frame] });
      } else { tab._last = null; requestRender(); }
    });
    if (host) {
      tab.tv.attach(host, info);
      if (tab.tex && tab.tex.url) tab.tv.setTexture(tab.tex.url, tab.tex.animation);
    }
  }
  const gstage = hasGui(tab) && pane.querySelector(".gui-panel .mc-stage");
  if (tab.guiH && (!gstage || tab.guiHost !== gstage || tab.guiUrl !== (tab.tex && tab.tex.url))) { try { tab.guiH.destroy(); } catch { /* ignore */ } tab.guiH = null; }
  if (gstage && !tab.guiH && !tab.guiLoading && tab.tex) {
    tab.guiLoading = true; tab.guiHost = gstage; tab.guiUrl = tab.tex.url;
    loadMcgui().then((m) => { tab.guiLoading = false; if (gstage.isConnected) tab.guiH = m.renderGuiTexture(gstage, tab.tex.url, { ...mcctx, scale: 3 }, { scale: 3 }); })
      .catch((e) => { tab.guiLoading = false; gstage.textContent = t("game.guiFailed", { error: e.message || e }); });
  }
  const canvas = has3d(tab) && pane.querySelector("canvas.view3d-canvas");
  if (tab.viewer && (!canvas || tab.viewerCanvas !== canvas)) { tab.viewer.dispose(); tab.viewer = null; }
  if (canvas && !tab.viewer && !tab.creating && tab.layout) {
    tab.creating = true;
    createViewer(canvas, { background: "#1e1e1e" }).then((v) => {
      tab.creating = false;
      if (!canvas.isConnected) { v.dispose(); return; }
      tab.viewer = v; tab.viewerCanvas = canvas;
      const o = tab.v3 || { preset: "iso", grid: true, animate: true };
      v.setView(o.preset); v.setOptions({ grid: o.grid, animate: o.animate });
      show3d(tab);
      tab._last = null; requestRender();
    }).catch((e) => { tab.creating = false; tab.err3d = e.message || String(e); tab._last = null; requestRender(); });
  }
}

registerKind("asset", {
  icon: (tab) => (tab.params.type === "texture" ? "texture" : tab.params.type === "blockstate" ? "layers" : tab.params.type === "entity" ? "entity" : "cube"), iconCls: "c-purple",
  title: (tab) => basename(tab.params.id.split(":")[1] || tab.params.id),
  desc: (tab) => t("assets.type." + tab.params.type),
  tooltip: (tab) => `${tab.params.id} · ${t("assets.type." + tab.params.type)}`,
  crumbs: (tab) => [t("assets.title"), ...tab.params.id.split(/[:/]/)],
  load, render, mount,
  onSnapshot(tab) { if (app.assets && tab.sig != null && assetSig() !== tab.sig) { const w = () => load(tab); app.assets ? setTimeout(w, 300) : w(); } },
  dispose(tab) { if (tab.viewer) tab.viewer.dispose(); if (tab.tv) tab.tv.dispose(); if (tab.guiH) { try { tab.guiH.destroy(); } catch { /* ignore */ } } tab.viewer = null; tab.tv = null; tab.guiH = null; },
});

registerActions({
  "asset-layout": (el) => { const tb = active(); if (tb) { tb.layout = el.dataset.id; tb._last = null; requestRender(); } },
  "asset-reload": () => { const tb = active(); if (tb) { modelCache.clear(); load(tb); } },
  "asset-pick-tex": (el) => {
    const tb = active(); if (!tb) return;
    const r = texRefs(tb).find((x) => x.id === el.dataset.id);
    if (r && r.url) { tb.tex = { id: r.id, url: r.url, animation: r.animation, source: r.source }; if (tb.layout === "3d") tb.layout = "split"; tb._last = null; requestRender(); }
  },
  "bs-variant": async (el) => { const tb = active(); if (!tb) return; tb.vi = +el.dataset.id; await loadVariant(tb); tb._last = null; requestRender(); show3d(tb); },
  "tex-geo": async (el) => { const tb = active(); if (!tb) return; tb.geoPath = el.dataset.id; tb.geoModel = await getGeoModel(tb.geoPath).catch(() => null); tb._last = null; requestRender(); show3d(tb); },
  "tex-model": async (el) => { const tb = active(); if (!tb) return; tb.modelId = el.dataset.id; tb.models = [await getModel(tb.modelId)]; tb._last = null; requestRender(); show3d(tb); },
  "tex-zoom": (el) => { const tv = active()?.tv; if (!tv) return; const i = ZOOMS.indexOf(tv.zoom); tv.setZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + +el.dataset.id))]); },
  "tex-zoom-set": (el) => { const tv = active()?.tv; if (tv) tv.setZoom(+el.value); },
  "tex-fit": () => { const tv = active()?.tv; if (tv && tv.img) tv.setZoom(tv.fitZoom()); },
  "tex-toggle": (el) => { const tv = active()?.tv; if (tv) tv.toggle(el.dataset.id); },
  "tex-play": () => { const tv = active()?.tv; if (tv) tv.setPlaying(!tv.playing); },
  "tex-step": (el) => { const tv = active()?.tv; if (tv) { tv.setPlaying(false); tv.setFrame((tv.frame + +el.dataset.id + tv.frames.length) % tv.frames.length); } },
  "tex-frame": (el) => { const tv = active()?.tv; if (tv) { if (tv.playing) tv.setPlaying(false); tv.setFrame(+el.value); } },
  "v3-preset": (el) => { const tb = active(); if (!tb) return; tb.v3.preset = el.dataset.id; if (tb.viewer) tb.viewer.setView(el.dataset.id); tb._last = null; requestRender(); },
  "v3-toggle": (el) => { const tb = active(); if (!tb) return; const k = el.dataset.id; tb.v3[k] = !tb.v3[k]; if (tb.viewer) tb.viewer.setOptions({ [k]: tb.v3[k] }); tb._last = null; requestRender(); },
  "v3-shot": () => {
    const tb = active(); if (!tb || !tb.viewer) return;
    const a = document.createElement("a");
    a.href = tb.viewer.snapshot();
    a.download = `${tb.params.id.replace(/[:/]/g, "_")}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  },
  "vanilla-download": (el, ev) => { if (ev) ev.preventDefault(); confirmVanillaDownload(); },
});
export { th };

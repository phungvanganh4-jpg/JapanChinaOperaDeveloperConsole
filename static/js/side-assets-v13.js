// v13 §13.4–13.5, added to the existing 材质 side view (side-assets.js owns it; this module wraps actions()/render()):
//   header: compact 「来源：<label>」 picker (GET /api/sources, POST /api/sources/select, rebuilding state until SSE `assets`)
//   tree:   皮肤 (groups → skins tab with 3D player cards), 3D 模型 (geo / bbmodel → viewer tab), 实体贴图 and 画 (gallery tabs)
// 3D uses renderPlayer / renderGeoModel from mcrender.js when present (feature-detected); otherwise the 2D texture is shown.
import { app } from "./store.js";
import "./side-assets.js";   // defines views.assets, which this module extends
import { views } from "./layout.js";
import { registerKind, openTab, reloadTab } from "./tabs.js";
import { registerActions, requestRender, toast, openMenu } from "./core.js";
import { icon } from "./icons.js";
import { esc, basename, copyText } from "./util.js";
import { t } from "./t.js";
import { ensureAssets } from "./side-assets.js";
import { mc } from "./mcctx.js";
import { loadRenderer } from "./mcrender-loader.js";
import { openAsset } from "./commands.js";

// ---------- data ----------
const EP = { skins: "/api/skins", models3d: "/api/models3d", paintings: "/api/paintings", entTex: "/api/entity-textures" };
export const X = { sources: null, pending: null, skins: undefined, models3d: undefined, paintings: undefined, entTex: undefined, err: {}, gen: 0 };
let srcLoading = false, extrasLoaded = false, pendTimer = 0;
const v = () => X.gen || "";
/** PNG by repo path, read from the selected asset source. */
export const srcTex = (path) => (path ? (app.api.sourceTexUrl ? app.api.sourceTexUrl(path, v()) : `/api/sources/texture?path=${encodeURIComponent(path)}&v=${v()}`) : null);

function loadSources() {
  if (!app.api || srcLoading) return;
  srcLoading = true;
  app.api.get("/api/sources").then((s) => { X.sources = s; }).catch(() => { X.sources = X.sources || false; })
    .finally(() => { srcLoading = false; requestRender(); });
}
function loadExtras(force = false) {
  if (!app.api || (extrasLoaded && !force)) return;
  extrasLoaded = true;
  for (const [k, path] of Object.entries(EP)) {
    app.api.get(path).then((d) => { X[k] = d; delete X.err[k]; })
      .catch((e) => { if (e && e.status === 404) X[k] = null; else X.err[k] = e.message || String(e); })   // 404 = older backend: hide the group
      .finally(() => { app.emit("as13-data", k); requestRender(); });
  }
}
// ---------- used by asset-tab.js: which geo / bbmodel model wears a texture, and is it a real player skin ----------
async function need(k) { if (X[k] === undefined) { try { X[k] = await app.api.get(EP[k]); } catch { X[k] = null; } } return X[k]; }
const stem = (p) => basename(String(p || "")).replace(/\.png$/i, "").toLowerCase();
/** Models whose texture is this repo path first; then models offering it as a candidate with a related name (never for skins). */
export async function geoModelsFor(path, skin = false) {
  const list = (await need("models3d")) || [];
  if (!Array.isArray(list)) return [];
  const exact = list.filter((m) => m.texture === path);
  if (exact.length || skin) return exact;
  const s = stem(path);
  return list.filter((m) => (m.candidates || []).includes(path) && ((m.candidates || []).length <= 4 || s.includes(String(m.name).toLowerCase()) || String(m.name).toLowerCase().includes(s))).slice(0, 8);
}
export async function isSkinPath(path) {
  const sk = await need("skins");
  return !!(sk && sk.groups && sk.groups.some((g) => !isEquip(g) && g.skins.some((s) => s.path === path)));
}
export const getGeoModel = (path) => app.api.get("/api/models3d/model", { path, v: v() });

app.on("assets", () => { if (extrasLoaded) loadExtras(true); });   // the asset index was rebuilt (local edits): skins etc. may have changed too
app.on("sse-assets", (d) => {
  clearTimeout(pendTimer);
  const mine = X.pending, label = mine ? mine.label : "";
  X.pending = null;
  if (d && d.ready === false) { if (mine) toast("error", t("as13.src.failed"), (d && d.error) || "", 0); }
  else {
    X.gen++;
    if (mine) toast("ok", t("as13.src.done", { label }), "", 3000);   // only for a switch started on this page
    Object.assign(mc, { items: null, lang: null, recipes: null, tabs: null, entities: null, err: null }); mc.ver++; app.emit("mcdata", "reset");
    ensureAssets(true); loadExtras(true);
    for (const tb of app.ui.tabs) if (tb.kind === "as13model") reloadTab(tb);   // re-read the model from the new source
  }
  loadSources();
});

// ---------- 「来源：」 picker ----------
const GRP = (o) => (o.kind === "folder" ? "folder" : o.kind === "worktree" ? "worktree" : String(o.ref || o.label).startsWith("origin/") || String(o.id).includes("refs/remotes/") ? "remote" : "local");
function srcPicker() {
  const s = X.sources;
  if (!s || !s.options || !s.options.length) return "";
  const cur = X.pending ? X.pending.id : s.current;
  const groups = { folder: [], worktree: [], local: [], remote: [] };
  for (const o of s.options) groups[GRP(o)].push(o);
  const opt = (o) => `<option value="${esc(o.id)}" ${o.id === cur ? "selected" : ""} title="${esc([o.path || o.ref || "", o.sha ? o.sha.slice(0, 7) : ""].filter(Boolean).join(" · "))}">${esc(o.label + (o.id === s.default ? " · " + t("as13.src.default") : ""))}</option>`;
  const body = Object.entries(groups).filter(([, l]) => l.length).map(([g, l]) => `<optgroup label="${esc(t("as13.src.grp." + g))}">${l.map(opt).join("")}</optgroup>`).join("");
  return `<label class="as13-src" title="${esc(t("as13.srcTip"))}">${X.pending ? icon("sync", "spin") : ""}<span>${esc(t("as13.src"))}</span><select class="select" data-change="as13-src" ${X.pending ? "disabled" : ""} aria-label="${esc(t("as13.srcTip"))}">${body}</select></label>`;
}
async function selectSource(el) {
  const s = X.sources, id = el.value;
  if (!s || id === s.current) return;
  const o = s.options.find((x) => x.id === id);
  X.pending = { id, label: o ? o.label : id };
  requestRender();
  const r = await app.api.post("/api/sources/select", { id });
  if (!r || r.ok === false) {
    X.pending = null;
    toast("error", t("as13.src.failed"), (r && (r.message || r.error)) || "", 0);
    requestRender();
    return;
  }
  clearTimeout(pendTimer);
  pendTimer = setTimeout(() => { if (X.pending) { X.pending = null; loadSources(); requestRender(); } }, 120000);   // never stay stuck without the SSE event
}

// ---------- tree groups (same row markup as side-assets.js) ----------
const sel = (id) => (app.ui.active === id ? "selected" : "");
function folder(key, label, count, body, lead) {
  const open = app.ui.expanded[key] ?? false;
  return `<div class="row tree-row group" style="--d:0" data-key="${esc(key)}" data-action="asset-toggle" data-id="${esc(key)}" data-def="0" tabindex="0" role="treeitem" aria-expanded="${open}">
    <span class="indent"></span><span class="twist ${open ? "open" : ""}">${icon("chevR")}</span>${lead}<span class="label">${esc(label)}</span><span class="end"><span class="faint" style="font-size:11px">${count}</span></span></div>${open ? body : ""}`;
}
function leaf(depth, tabId, kind, id, label, lead, extra, tip) {
  return `<div class="row tree-row ${sel(tabId)}" style="--d:${depth}" data-key="as13-${esc(tabId)}" data-action="as13-open" data-dbl="as13-open-pin" data-ctx="as13-ctx" data-kind="${kind}" data-id="${esc(id)}" ${kind === "model" ? `data-path="${esc(id)}"` : ""} tabindex="0" role="treeitem" title="${esc(tip)}">
    <span class="indent"></span><span class="twist"></span>${lead}<span class="label">${esc(label)}</span><span class="end">${extra}</span></div>`;
}
/** Head-front crop (8,8)-(16,16) of a skin as a 16 px pixelated thumbnail. */
export const headPix = (s, size = 16) => `<span class="pix as13-head" style="width:${size}px;height:${size}px;background-image:url('${esc(srcTex(s.path))}');background-size:${size * 8}px ${size * (s.h === 32 ? 4 : 8)}px;background-position:-${size}px -${size}px"></span>`;
const isEquip = (g) => /(^|[:/])equipment$/.test(g.id) || g.label === "equipment";
function treeHtml() {
  const f = app.ui.assetFilter || {}, q = (f.q || "").toLowerCase();
  const hit = (...xs) => !q || xs.some((x) => x && String(x).toLowerCase().includes(q));
  let out = "";
  if (X.skins && X.skins.groups) {
    const gs = X.skins.groups.map((g) => ({ g, list: g.skins.filter((s) => hit(g.label, s.name, s.path)) })).filter((x) => x.list.length);
    const n = gs.reduce((a, x) => a + x.list.length, 0);
    if (n) out += folder("as13:skins", t("as13.skins"), n, gs.map(({ g, list }) => leaf(1, "as13skins:" + g.id, "skins", g.id, g.label,
      isEquip(g) ? `<span class="ficon">${icon("layers")}</span>` : headPix(list[0]), `<span class="faint" style="font-size:11px">${list.length}</span>`, g.id)).join(""), `<span class="ficon">${icon("person")}</span>`);
  }
  if (Array.isArray(X.models3d)) {
    const list = X.models3d.filter((m) => hit(m.name, m.path));
    if (list.length) out += folder("as13:models3d", t("as13.models3d"), list.length, list.map((m) => leaf(1, "as13model:" + m.path, "model", m.path, m.name, `<span class="ficon">${icon("cube")}</span>`,
      `${!m.texture && !(m.candidates || []).length && m.kind !== "bbmodel" ? `<span class="badge plain">${esc(t("as13.noTexture"))}</span>` : ""}<span class="faint" style="font-size:11px">${esc(m.kind)}</span>`, `${m.path}${m.texture ? "\n→ " + m.texture : ""}`)).join(""), `<span class="ficon">${icon("cube")}</span>`);
  }
  if (Array.isArray(X.entTex) && X.entTex.length && hit(t("as13.entTex"), ...X.entTex.map((e) => e.path)))
    out += leaf(0, "as13gallery:entTex", "entTex", "entTex", t("as13.entTex"), `<span class="ficon">${icon("entity")}</span>`, `<span class="faint" style="font-size:11px">${X.entTex.length}</span>`, t("as13.entTex"));
  if (Array.isArray(X.paintings) && X.paintings.length && hit(t("as13.paintings"), ...X.paintings.map((p) => p.name)))
    out += leaf(0, "as13gallery:paintings", "paintings", "paintings", t("as13.paintings"), `<span class="ficon">${icon("texture")}</span>`, `<span class="faint" style="font-size:11px">${X.paintings.length}</span>`, t("as13.paintings"));
  return out ? `<div role="tree" class="as13-tree">${out}</div>` : "";
}

const base = views.assets;
if (base) {
  views.assets = { ...base,
    onShow() { if (base.onShow) base.onShow(); loadSources(); loadExtras(); },
    actions: () => srcPicker() + (base.actions ? base.actions() : ""),
    render() {
      if (X.sources === null) loadSources();
      loadExtras();
      let html = base.render();
      if (!app.assets) return html;
      const extra = treeHtml();
      const note = X.pending ? `<div class="as13-rebuild">${icon("sync", "spin")}<span>${esc(t("as13.src.rebuilding", { label: X.pending.label }))}</span></div>` : "";
      if (extra) { const i = html.lastIndexOf('<div class="sb-foot">'); html = i < 0 ? html + extra : html.slice(0, i) + extra + html.slice(i); }
      return note + html;
    } };
}

export const openV13 = (kind, id, preview = true) => {
  if (kind === "skins") return openTab({ id: "as13skins:" + id, kind: "as13skins", params: { id } }, { preview });
  if (kind === "model") return openTab({ id: "as13model:" + id, kind: "as13model", params: { path: id } }, { preview });
  return openTab({ id: "as13gallery:" + kind, kind: "as13gallery", params: { which: kind } }, { preview });
};
registerActions({
  "as13-src": (el) => selectSource(el),
  "as13-open": (el) => openV13(el.dataset.kind, el.dataset.id, true),
  "as13-open-pin": (el) => openV13(el.dataset.kind, el.dataset.id, false),
});

// ---------- 3D helpers (feature-detected) ----------
async function r3d(fn) { const { mod, real } = await loadRenderer(); return real && typeof mod[fn] === "function" ? mod[fn] : null; }
const snaps = new Map();   // card snapshot cache: key -> PNG data URL
let shotCanvas = null, shotQueue = Promise.resolve(null);
function shotHost() {
  if (!shotCanvas || !shotCanvas.isConnected) { shotCanvas = document.createElement("canvas"); shotCanvas.className = "as13-shot"; shotCanvas.setAttribute("aria-hidden", "true"); document.body.appendChild(shotCanvas); }
  return shotCanvas;
}
/** Render one skin on a shared off-screen viewer and keep a PNG of it for the card (one WebGL context for all cards). */
function snapPlayer(key, url, opts) {
  if (snaps.has(key)) return Promise.resolve(snaps.get(key));
  const p = shotQueue.then(async () => {
    if (snaps.has(key)) return snaps.get(key);
    const fn = await r3d("renderPlayer"); if (!fn) return null;
    const vw = await fn(shotHost(), url, opts);
    const png = vw && vw.snapshot ? vw.snapshot() : null;
    if (png) snaps.set(key, png);
    return png;
  });
  shotQueue = p.catch(() => null);
  return p;
}
const stageCanvas = (host) => { let c = host.querySelector("canvas.as13-cv"); if (!c) { host.innerHTML = ""; c = document.createElement("canvas"); c.className = "as13-cv"; host.appendChild(c); } return c; };
const flat2d = (host, url) => { host.innerHTML = `${url ? `<img class="as13-flat" alt="" src="${esc(url)}">` : ""}<div class="as13-note">${esc(t("as13.fallback2d"))}</div>`; };
const curTab = () => app.ui.tabs.find((x) => x.id === app.ui.active);
const loading = (err) => `<div class="doc"><div class="diff-note">${esc(err ? t("as13.loadErr", { error: err }) : t("common.loading"))}</div></div>`;

// ---------- 皮肤 tab: big player preview + cards ----------
const groupOf = (tab) => (X.skins && X.skins.groups || []).find((g) => g.id === tab.params.id) || null;
const equipGroup = () => (X.skins && X.skins.groups || []).find(isEquip) || null;
const firstPlayer = () => { for (const g of (X.skins && X.skins.groups) || []) if (!isEquip(g) && g.skins.length) return g.skins[0]; return null; };
function fieldsHtml(s, max = 4) {
  const f = (s.refs && s.refs[0] && s.refs[0].fields) || {};
  const e = Object.entries(f).filter(([, x]) => x !== null && typeof x !== "object").slice(0, max);
  return e.length ? `<div class="as13-fields">${e.map(([k, x]) => `<span><b>${esc(k)}</b> ${esc(String(x))}</span>`).join("")}</div>` : "";
}
function skinView(tab) {
  const g = groupOf(tab); if (!g || !g.skins.length) return null;
  const equip = isEquip(g), sel = g.skins.find((s) => s.id === tab.sel) || g.skins[0];
  const armorList = equip ? [] : (equipGroup() || { skins: [] }).skins;
  const armor = equip ? sel : armorList.find((a) => a.id === tab.armor) || null;
  const body = equip ? firstPlayer() : sel;
  return { g, equip, sel, armorList, armor, body, overlay: tab.overlay !== false };
}
const pkey = (s, o, armor) => `${X.gen}|${s.path}|${!!s.slim}|${o}|${armor ? armor.path : ""}`;
registerKind("as13skins", {
  icon: "person", iconCls: "c-orange",
  title: (tab) => (groupOf(tab) || { label: basename(tab.params.id) }).label, desc: () => t("as13.skins"),
  crumbs: (tab) => [t("assets.title"), t("as13.skins"), (groupOf(tab) || { label: tab.params.id }).label],
  load() { loadExtras(); },
  render(tab) {
    if (!X.skins) return loading(X.err.skins);
    const V = skinView(tab); if (!V) return loading(t("as13.empty"));
    const { g, equip, sel, armorList, armor, body, overlay } = V;
    const card = (s) => {
      const k = pkey(s, overlay, armor), img = !equip && snaps.get(k);
      const tip = [s.name, s.path, `${s.w}×${s.h}`, ...(s.refs || []).map((r) => t("as13.refFrom", { file: r.file }))].join("\n");
      return `<div class="as13-card ${s.id === sel.id ? "selected" : ""}" data-key="as13c-${esc(s.id)}" data-action="as13-pick" data-ctx="as13-ctx" data-path="${esc(s.path)}" data-id="${esc(s.id)}" tabindex="0" title="${esc(tip)}">
        <div class="as13-thumb ${equip ? "checker" : ""}" ${equip ? "" : `data-snap="${esc(k)}" data-path="${esc(s.path)}" data-slim="${s.slim ? 1 : 0}"`}>${img ? `<img alt="" src="${img}">` : equip ? `<span class="pix" style="width:96px;height:48px;background-image:url('${esc(srcTex(s.path))}')"></span>` : headPix(s, 40)}</div>
        <div class="as13-name"><span>${esc(s.name)}</span>${s.slim ? `<span class="badge plain" title="${esc(t("as13.slimTip"))}">${esc(t("as13.slim"))}</span>` : ""}</div>${fieldsHtml(s)}</div>`;
    };
    const armorSel = armorList.length ? `<label class="as13-ctl">${esc(t("as13.armor"))}<select class="select" data-change="as13-armor"><option value="">${esc(t("as13.armorNone"))}</option>${armorList.map((a) => `<option value="${esc(a.id)}" ${armor && armor.id === a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>` : "";
    const refs = (sel.refs || []).map((r) => `<div class="as13-ref"><span class="mono faint">${esc(r.file)}</span>${Object.keys(r.fields || {}).length ? fieldsHtml({ refs: [r] }, 12) : ""}</div>`).join("");
    return `<div class="doc as13-doc"><div class="doc-head">${icon("person")}<span class="dh-path">${esc(g.label)}</span><span class="faint">${esc(t("as13.count", { n: g.skins.length }))}</span><span class="grow"></span>
        ${armorSel}${equip ? "" : `<label class="as13-ctl"><input type="checkbox" data-change="as13-overlay" ${overlay ? "checked" : ""}>${esc(t("as13.overlay"))}</label>`}</div>
      <div class="as13-main"><div class="as13-stage" data-preserve data-key="as13st-${esc(g.id)}"></div>
        <div class="as13-info"><div class="as13-iname">${esc(sel.name)}${sel.slim ? ` <span class="badge plain">${esc(t("as13.slim"))}</span>` : ""}</div>
          <div class="mono faint as13-ipath">${esc(sel.path)}</div><div class="faint">${sel.w}×${sel.h}</div>${refs}
          <div class="as13-itex checker"><span class="pix" style="width:128px;height:${sel.h === 32 ? 64 : 128}px;background-image:url('${esc(srcTex(sel.path))}')"></span></div></div></div>
      <div class="as13-cards">${g.skins.map(card).join("")}</div></div>`;
  },
  mount(tab, pane) {
    const V = X.skins && skinView(tab), host = pane.querySelector(".as13-stage");
    if (!V || !host || !V.body) return;
    const url = srcTex(V.body.path), opts = { slim: !!V.body.slim, overlay: V.overlay, armor: V.armor ? srcTex(V.armor.path) : undefined };
    const key = pkey(V.body, V.overlay, V.armor);
    if (tab.stageKey !== key || !host.firstChild) {
      tab.stageKey = key;
      r3d("renderPlayer").then((fn) => {
        if (tab.stageKey !== key || !host.isConnected) return;
        if (!fn) return flat2d(host, url);
        return fn(stageCanvas(host), url, opts).then((vw) => { tab.viewer = vw; });
      }).catch((e) => { console.warn("[as13] renderPlayer:", e); flat2d(host, url); });
    }
    pane.querySelectorAll(".as13-thumb[data-snap]").forEach((th) => {
      if (th.querySelector("img")) return;
      const k = th.dataset.snap;
      snapPlayer(k, srcTex(th.dataset.path), { slim: th.dataset.slim === "1", overlay: V.overlay, armor: opts.armor }).then((png) => {
        if (png && th.isConnected && th.dataset.snap === k) th.innerHTML = `<img alt="" src="${png}">`;
      }).catch(() => null);
    });
  },
  dispose(tab) { if (tab.viewer && tab.viewer.dispose) { try { tab.viewer.dispose(); } catch { /* ignore */ } } tab.viewer = null; tab.stageKey = null; },
});

// ---------- 3D 模型 tab: geo / bbmodel viewer + texture candidates ----------
const modelOf = (tab) => (Array.isArray(X.models3d) ? X.models3d.find((m) => m.path === tab.params.path) : null) || null;
const EMB = "__embedded";
function texChoice(tab, m) {
  if (tab.tex != null) return tab.tex;
  return m.texture || (m.kind === "bbmodel" ? EMB : (m.candidates || [])[0] || "");
}
registerKind("as13model", {
  icon: "cube", iconCls: "c-blue",
  title: (tab) => (modelOf(tab) || { name: basename(tab.params.path) }).name, desc: () => t("as13.models3d"),
  crumbs: (tab) => [t("assets.title"), t("as13.models3d"), tab.params.path],
  load(tab) {
    loadExtras();
    tab.model = null; tab.modelErr = null;
    app.api.get("/api/models3d/model", { path: tab.params.path, v: v() }).then((d) => { tab.model = d; tab.mkey = null; })
      .catch((e) => { tab.modelErr = e.message || String(e); }).finally(() => { tab._last = null; requestRender(); });
  },
  render(tab) {
    const m = modelOf(tab);
    if (!m) return loading(X.err.models3d);
    const cur = texChoice(tab, m), cands = [...new Set([m.texture, ...(m.candidates || [])].filter(Boolean))];
    const opts = [...(m.kind === "bbmodel" ? [[EMB, t("as13.embedded")]] : []), ...cands.map((p) => [p, basename(p)]), ["", t("as13.noTexture")]];
    const texUrl = cur && cur !== EMB ? srcTex(cur) : null;
    return `<div class="doc as13-doc"><div class="doc-head">${icon("cube")}<span class="dh-path" title="${esc(m.path)}">${esc(m.name)}</span><span class="badge plain">${esc(m.kind)}</span>
        ${!m.texture && m.kind !== "bbmodel" ? `<span class="badge plain">${esc(t("as13.noTexture"))}</span>` : ""}<span class="grow"></span>
        <label class="as13-ctl">${esc(t("as13.texture"))}<select class="select" data-change="as13-tex">${opts.map(([val, lab]) => `<option value="${esc(val)}" ${val === cur ? "selected" : ""} title="${esc(val)}">${esc(lab)}</option>`).join("")}</select></label></div>
      ${tab.modelErr ? `<div class="diff-note">${esc(t("as13.loadErr", { error: tab.modelErr }))}</div>` : ""}
      <div class="as13-main"><div class="as13-stage" data-preserve data-key="as13mst-${esc(m.path)}"></div>
        <div class="as13-info"><div class="mono faint as13-ipath">${esc(m.path)}</div>${texUrl ? `<div class="mono faint as13-ipath">${esc(cur)}</div><div class="as13-itex checker"><img class="as13-flat" alt="" src="${esc(texUrl)}"></div>` : cur === EMB ? `<div class="faint">${esc(t("as13.embedded"))}</div>` : `<div class="faint">${esc(t("as13.missingTex"))}</div>`}</div></div></div>`;
  },
  mount(tab, pane) {
    const m = modelOf(tab), host = pane.querySelector(".as13-stage");
    if (!m || !host || !tab.model) return;
    const cur = texChoice(tab, m), texUrl = cur && cur !== EMB ? srcTex(cur) : null, key = `${X.gen}|${cur}`;
    if (tab.mkey === key && host.firstChild) return;
    tab.mkey = key;
    r3d("renderGeoModel").then((fn) => {
      if (tab.mkey !== key || !host.isConnected) return;
      if (!fn) return flat2d(host, texUrl);
      return fn(stageCanvas(host), tab.model, texUrl).then((vw) => { tab.viewer = vw; });
    }).catch((e) => { console.warn("[as13] renderGeoModel:", e); flat2d(host, texUrl); });
  },
  dispose(tab) { if (tab.viewer && tab.viewer.dispose) { try { tab.viewer.dispose(); } catch { /* ignore */ } } tab.viewer = null; tab.mkey = null; },
});

// ---------- 实体贴图 / 画 galleries ----------
/** ns:path texture id for a repo path under assets/<ns>/textures/, when the asset index knows it (opens the existing texture tab). */
function texIdOf(path) {
  const m = /assets\/([^/]+)\/textures\/(.+)\.png$/.exec(path || ""); if (!m) return null;
  const id = `${m[1]}:${m[2]}`;
  return app.assets && app.assets.textures.some((x) => x.id === id) ? id : null;
}
registerKind("as13gallery", {
  icon: "texture", iconCls: "c-purple",
  title: (tab) => t(tab.params.which === "paintings" ? "as13.paintings" : "as13.entTex"), desc: () => t("assets.title"),
  crumbs: (tab) => [t("assets.title"), t(tab.params.which === "paintings" ? "as13.paintings" : "as13.entTex")],
  load() { loadExtras(); },
  render(tab) {
    const paint = tab.params.which === "paintings", list = paint ? X.paintings : X.entTex;
    if (!Array.isArray(list)) return loading(X.err[paint ? "paintings" : "entTex"]);
    const head = `<div class="doc-head">${icon(paint ? "texture" : "entity")}<span class="dh-path">${esc(t(paint ? "as13.paintings" : "as13.entTex"))}</span><span class="faint">${esc(t("as13.count", { n: list.length }))}</span></div>`;
    if (!list.length) return `<div class="doc as13-doc">${head}<div class="diff-note">${esc(t("as13.empty"))}</div></div>`;
    if (paint) {
      const cards = list.map((p) => {
        const w = Math.max(1, +p.width || 1), h = Math.max(1, +p.height || 1), unit = Math.min(48, Math.floor(192 / Math.max(w, h)));
        const id = texIdOf(p.texture);
        return `<div class="as13-pcard" data-key="as13p-${esc(p.id || p.path)}" data-ctx="as13-ctx" data-path="${esc(p.texture || p.path)}" ${id ? `data-action="open-asset" data-type="texture" data-id="${esc(id)}"` : ""} tabindex="0" title="${esc([p.id || p.name, p.path, p.texture || t("as13.missingTex")].join("\n"))}">
          <div class="as13-pframe ${p.texture ? "" : "as13-missing"}" style="width:${w * unit}px;height:${h * unit}px;${p.texture ? `background-image:url('${esc(srcTex(p.texture))}')` : ""}"></div>
          <div class="as13-name"><span>${esc(p.name)}</span></div><div class="faint as13-sz">${esc(t("as13.blocks", { w, h }))}</div></div>`;
      }).join("");
      return `<div class="doc as13-doc">${head}<div class="as13-pgrid">${cards}</div></div>`;
    }
    const thumbs = [...list].sort((a, b) => a.path.localeCompare(b.path)).map((e) => {
      const id = texIdOf(e.path);
      return `<div class="tex-thumb as13-et" data-key="as13e-${esc(e.path)}" data-ctx="as13-ctx" data-path="${esc(e.path)}" ${id ? `data-action="open-asset" data-dbl="open-asset-pinned" data-type="texture" data-id="${esc(id)}"` : ""} tabindex="0" title="${esc(`${e.path}\n${e.w}×${e.h}`)}">
        <span class="tt-img checker"><span class="pix" style="width:48px;height:48px;background-image:url('${esc(srcTex(e.path))}')"></span></span><span class="tt-name">${esc(basename(e.path).replace(/\.png$/, ""))}</span><span class="faint as13-sz">${e.w}×${e.h}</span></div>`;
    }).join("");
    return `<div class="doc as13-doc">${head}<div class="as13-grid">${thumbs}</div></div>`;
  },
});

app.on("as13-data", () => { for (const tb of app.ui.tabs) if (/^as13/.test(tb.kind)) tb._last = null; });
registerActions({
  "as13-pick": (el) => { const tb = curTab(); if (!tb) return; tb.sel = el.dataset.id; tb._last = null; requestRender(); },
  "as13-armor": (el) => { const tb = curTab(); if (!tb) return; tb.armor = el.value || null; tb._last = null; requestRender(); },
  "as13-overlay": (el) => { const tb = curTab(); if (!tb) return; tb.overlay = !!el.checked; tb._last = null; requestRender(); },
  "as13-ctx": (el, ev) => {
    const d = el.dataset, items = [];
    if (d.kind) items.push({ label: t("ctx.preview"), icon: "eye", run: () => openV13(d.kind, d.id, false) });
    else if (d.type === "texture" && d.id) items.push({ label: t("ctx.preview"), icon: "texture", run: () => openAsset("texture", d.id, false) });
    if (d.path) items.push({ label: t("ctx.copyPath"), icon: "copy", run: () => { copyText(d.path); toast("ok", t("ctx.copied", { what: t("ctx.path") }), d.path, 2500); } });
    if (items.length && ev) openMenu(ev.clientX, ev.clientY, items);
  },
  "as13-tex": (el) => { const tb = curTab(); if (!tb) return; tb.tex = el.value; tb._last = null; requestRender(); },
});
export { openAsset };

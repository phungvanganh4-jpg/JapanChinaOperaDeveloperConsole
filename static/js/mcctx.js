// Shared mcgui context: item names (from /api/items, then /api/lang), vanilla sprite URLs, and item icons.
// Generated items are composited from their layer textures; block/model items are rendered once with an offscreen
// mcrender viewer at the "gui" view and cached. Caches are dropped when the working tree touches a texture.
import { app } from "./store.js";
import { loadRenderer } from "./mcrender-loader.js";
let guiP = null;
/** mcgui.js is loaded lazily so a broken or missing module only disables the previews. */
export const loadMcgui = () => (guiP ||= import("./mcgui.js").catch((e) => { guiP = null; throw e; }));

const mc = { items: null, lang: null, recipes: null, tabs: null, entities: null, err: null, ver: 0 };
const pending = {};
const icons = new Map();
export { mc };

function fetchOnce(key, path, map) {
  if (mc[key] || pending[key]) return pending[key] || Promise.resolve(mc[key]);
  pending[key] = app.api.get(path, { v: app.state.version })
    .then((d) => { mc[key] = map ? map(d) : d; mc.ver++; app.emit("mcdata", key); return mc[key]; })
    .catch((e) => { mc.err = e.message || String(e); throw e; })
    .finally(() => { delete pending[key]; });
  return pending[key];
}
export const loadItems = () => fetchOnce("items", "/api/items", (a) => new Map(a.map((i) => [i.id, i])));
export const loadLang = () => fetchOnce("lang", "/api/lang").catch(() => (mc.lang = {}));
export const loadRecipes = () => fetchOnce("recipes", "/api/recipes");
export const loadTabs = () => fetchOnce("tabs", "/api/tabs");
export const loadEntities = () => fetchOnce("entities", "/api/entities");
export function loadAll() { return Promise.allSettled([loadItems(), loadLang(), loadRecipes(), loadTabs(), loadEntities()]); }

export const itemName = (id) => {
  const it = mc.items && mc.items.get(id);
  if (it && it.name) return it.name;
  const [ns, p] = String(id).split(":");
  return (mc.lang && (mc.lang[`item.${ns}.${p}`] || mc.lang[`block.${ns}.${p}`])) || id;
};

const loadImg = (url) => new Promise((res) => { if (!url) return res(null); const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
async function composite(layers) {
  const imgs = (await Promise.all(layers.map((l) => loadImg(app.api.textureUrl(l, app.state.version))))).filter(Boolean);
  if (!imgs.length) return null;
  const w = imgs[0].naturalWidth || 16;
  const c = document.createElement("canvas"); c.width = c.height = w;
  const x = c.getContext("2d"); x.imageSmoothingEnabled = false;
  for (const im of imgs) x.drawImage(im, 0, 0, im.naturalWidth, Math.min(im.naturalHeight, im.naturalWidth), 0, 0, w, w); // first frame of animated strips
  return c;
}

// one shared batched icon renderer (mcrender.createIconRenderer: a single offscreen WebGL context, drained in rAF batches)
let iconsP = null;
const iconRenderer = () => (iconsP ||= loadRenderer().then(({ mod, real }) => (real && mod.createIconRenderer ? mod.createIconRenderer({ size: 64 }) : null)).catch(() => null));
export const iconStats = { opaque: 0, transparent: 0 };
async function renderModelIcon(modelId) {
  const r = await iconRenderer();
  if (!r) return null;
  const model = await app.api.get("/api/model", { id: modelId, v: app.state.version });
  const bmp = await r.render([model]);
  if (!bmp) return null;
  const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext("2d"); x.drawImage(bmp, 0, 0);
  try { iconStats[x.getImageData(0, 0, 1, 1).data[3] === 0 ? "transparent" : "opaque"]++; } catch { /* ignore */ }
  return c;
}

export function itemIcon(id) {
  if (icons.has(id)) return icons.get(id);
  const p = (async () => {
    await loadItems().catch(() => null);
    const it = mc.items && mc.items.get(id);
    if (!it || !it.icon) return null;
    if (it.icon.kind === "generated") return composite(it.icon.layers || []);
    if (it.icon.kind === "model" && it.icon.model) return renderModelIcon(it.icon.model);
    return null;
  })().catch(() => null);
  icons.set(id, p);
  return p;
}

export const ctx = {
  scale: 3,
  itemName,
  itemIcon,
  lang: (key) => (mc.lang && mc.lang[key]) || null,
  vanillaTexture: (id) => (app.api && app.api.vanillaUrl ? app.api.vanillaUrl(id) : null),
};

/** Drop every icon/texture cache (mcgui's too) when the working tree touches a texture or model. */
const texSig = (s) => s.local.changes.filter((c) => /\/assets\/|\.png$/.test(c.path)).map((c) => c.path + c.x + c.y).join("|");
app.on("snapshot", ({ prev, next }) => {
  if (!prev || texSig(prev) === texSig(next)) return;
  icons.clear();
  if (guiP) guiP.then((m) => m.clearTextureCache && m.clearTextureCache()).catch(() => {});
  mc.items = null; mc.recipes = null; mc.tabs = null;
  mc.ver++;
  app.emit("mcdata", "reset");
});

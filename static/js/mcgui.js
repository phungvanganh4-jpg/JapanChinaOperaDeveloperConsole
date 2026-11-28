// mcgui.js: Minecraft-style GUI screens (crafting, cooking, creative, tooltip, hotbar, texture inspector).
// Dependency-free ES module. Everything is drawn on canvases in GUI pixels times an integer scale (1-6).
// Real vanilla sprites are used when ctx.vanillaTexture(id) returns a URL; otherwise a procedural vanilla look.

const C = {
  panel: '#C6C6C6', light: '#FFFFFF', dark: '#555555', edge: '#000000',
  slotDark: '#373737', slotFill: '#8B8B8B', title: '#404040', white: '#FFFFFF',
  gray: '#AAAAAA', darkGray: '#555555', blue: '#5555FF', yellow: '#FFFF55',
  tipBg: 'rgba(16,0,16,0.94)', tipTop: 'rgba(80,0,255,0.314)', tipBottom: 'rgba(40,0,127,0.314)',
};
const ZH = { // zh_cn fallbacks when ctx.lang has no value
  'container.crafting': '合成', 'container.inventory': '物品栏', 'container.furnace': '熔炉',
  'container.smoker': '烟熏炉', 'container.blast_furnace': '高炉', 'block.minecraft.campfire': '营火',
  'container.creative': '创造模式物品栏',
};

// ---------- bitmap font (Minecraft ascii.png look; rows 0-6 above baseline, row 7 descender) ----------
const FONT_CHARS = "!\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~";
const FONT_DATA = "1111110103550000005::O:O::054?@>1N405AB2489A054:4=BB=0111000000412444210484222480500B<B0005044O44001000000115000O00001000000105122488@05>ACEIA>054<4444O05>A168AO05>A161A>05359AO1105O@N11A>0568@NAA>05OA1244405>AA>AA>05>AA?12<0100100010100100011412484210500O00O004842124805>A1240406NQ]]_PN05>AOAAAA05NANAAAN05>A@@@A>05NAAAAAN05O@L@@@O05O@L@@@@05?@CAAA>05AAOAAAA0372222270511111A>05ABLBAAA05@@@@@@O05AKEAAAA05AIECAAA05>AAAAA>05NAN@@@@05>AAAAB=05NANAAAA05?@>11A>05O44444405AAAAAA>05AAAA::405AAAAEKA05A:4:AAA05A:4444405O1248@O03744444705@884221037111117054:A0000050000000O221000000500>1?A?05@@FIAAN0500>A@A>0511=CAA?0500>AO@?0434?44440500?AA?1N5@@FIAAA0110111110510111AA>4889:<:90222222210500JEEAA0500NAAAA0500>AAA>0500FIAN@@500=CA?11500FI@@@0500?@>1N0322722210500AAAA?0500AAA:40500AAEE?0500A:4:A0500AAA?1N500O248O04344844301111111114<22122<05=F000000";
const GLYPHS = new Map([...FONT_CHARS].map((ch, i) => {
  const s = FONT_DATA.slice(i * 9, i * 9 + 9);
  return [ch, { w: +s[0], rows: [...s.slice(1)].map(c => c.charCodeAt(0) - 48) }];
}));
const SYS_FONT = '"Unifont", "GNU Unifont", "Zpix", "Fusion Pixel 12px Proportional SC", "SimSun", "NSimSun", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
const isWide = cp => cp >= 0x2E80 && cp <= 0xFFEF;
const sysCache = new Map(), SYS_MAX = 2000;   // LRU: Map keeps insertion order
function sysGet(key) { const v = sysCache.get(key); if (v) { sysCache.delete(key); sysCache.set(key, v); } return v; }
function sysPut(key, v) { sysCache.set(key, v); if (sysCache.size > SYS_MAX) sysCache.delete(sysCache.keys().next().value); return v; }

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}

// System-font glyph rasterised at the target device size, then hard-thresholded so edges stay pixel-crisp.
function sysGlyph(ch, s) {
  const key = ch + '\u0000' + s;
  let gl = sysGet(key);
  if (gl) return gl;
  if (s > 2) { // Unifont-like: raster at 2 sub-pixels per GUI pixel, upscale nearest-neighbour (as Minecraft does)
    const base = sysGlyph(ch, 2), k = s / 2, cv = makeCanvas(base.cv.width * k, base.cv.height * k), g = cv.getContext('2d');
    g.imageSmoothingEnabled = false; g.drawImage(base.cv, 0, 0, cv.width, cv.height);
    return sysPut(key, { cv, oy: Math.round(base.oy * k), adv: base.adv, tint: new Map() });
  }
  const px = 8 * s, W = Math.ceil(px * 1.5) + 2, H = Math.ceil(px * 1.5);
  const cv = makeCanvas(W, H), g = cv.getContext('2d', { willReadFrequently: true });
  g.font = `${px}px ${SYS_FONT}`; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  const m = g.measureText(ch);
  g.fillText(ch, 0, Math.round(H / 2));
  const d = g.getImageData(0, 0, W, H), a = d.data;
  for (let i = 3; i < a.length; i += 4) a[i] = a[i] >= 100 ? 255 : 0;
  g.putImageData(d, 0, 0);
  const wide = isWide(ch.codePointAt(0));
  return sysPut(key, { cv, oy: Math.round(H / 2) - Math.round(3.5 * s), adv: wide ? 9 : Math.max(2, Math.round(m.width / s) + 1), tint: new Map() });
}
function tinted(gl, color) {
  let t = gl.tint.get(color);
  if (!t) {
    t = makeCanvas(gl.cv.width, gl.cv.height);
    const g = t.getContext('2d');
    g.drawImage(gl.cv, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, t.width, t.height);
    gl.tint.set(color, t);
  }
  return t;
}
const advance = (ch, s) => ch === ' ' ? 4 : GLYPHS.has(ch) ? GLYPHS.get(ch).w + 1 : sysGlyph(ch, s).adv;
export function textWidth(str, s = 3) { let w = 0; for (const ch of String(str)) w += advance(ch, s); return w; }
// Vanilla shadow: each channel divided by 4.
const shadows = new Map();
let probe = null;
function shadowOf(color) {
  let out = shadows.get(color);
  if (out) return out;
  let hex = /^#[0-9a-f]{6}$/i.test(color) ? color.slice(1) : /^#[0-9a-f]{3}$/i.test(color) ? [...color.slice(1)].map(c => c + c).join('') : null;
  if (!hex) { // named / rgb() colours: let the canvas parse them
    probe = probe || makeCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#000'; probe.fillStyle = color; probe.fillRect(0, 0, 1, 1);
    hex = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => v.toString(16).padStart(2, '0')).join('');
  }
  out = '#' + (((parseInt(hex, 16) & 0xFCFCFC) >> 2).toString(16).padStart(6, '0'));
  shadows.set(color, out);
  return out;
}

// ---------- Gfx: GUI-pixel drawing on a scaled 2D context ----------
class Gfx {
  constructor(canvas, s) { this.cv = canvas; this.s = s; this.g = canvas.getContext('2d'); this.g.imageSmoothingEnabled = false; }
  rect(x, y, w, h, color) { const s = this.s; this.g.fillStyle = color; this.g.fillRect(x * s, y * s, w * s, h * s); }
  px(x, y, color) { this.rect(x, y, 1, 1, color); }
  clear() { this.g.clearRect(0, 0, this.cv.width, this.cv.height); }
  img(src, x, y, w, h, sx, sy, sw, sh) {
    const s = this.s, g = this.g;
    g.imageSmoothingEnabled = (sw ?? src.width) > w * s;
    if (sx === undefined) g.drawImage(src, x * s, y * s, w * s, h * s);
    else g.drawImage(src, sx, sy, sw, sh, x * s, y * s, w * s, h * s);
    g.imageSmoothingEnabled = false;
  }
  // Text at GUI (x, y) = top of the cap height. Returns the advance width.
  text(str, x, y, color = C.white, shadow = true) {
    if (shadow) this.textRaw(str, x + 1, y + 1, shadowOf(color));
    return this.textRaw(str, x, y, color);
  }
  textRaw(str, x, y, color) {
    const s = this.s, g = this.g; let cx = x;
    g.fillStyle = color;
    for (const ch of String(str)) {
      const gl = GLYPHS.get(ch);
      if (gl) {
        gl.rows.forEach((bits, r) => { for (let c = 0; c < gl.w; c++) if (bits & (1 << (gl.w - 1 - c))) g.fillRect((cx + c) * s, (y + r) * s, s, s); });
        cx += gl.w + 1;
      } else if (ch === ' ') cx += 4;
      else { const sg = sysGlyph(ch, s); g.drawImage(tinted(sg, color), cx * s, y * s - sg.oy); g.fillStyle = color; cx += sg.adv; }
    }
    return cx - x;
  }
}

// ---------- procedural vanilla primitives ----------
// Panel with the 1 px black rounded outline, 2 px white/dark bevel and #C6C6C6 fill (container texture style).
// Corner radius is 2 at top-left/bottom-right and 3 at top-right/bottom-left, as in the vanilla textures.
function panel(gx, x, y, w, h) {
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const m = Math.min(i + j - 2, (w - 1 - i) + j - 3, i + (h - 1 - j) - 3, (w - 1 - i) + (h - 1 - j) - 2);
      if (m < 0) continue;
      let col;
      if (m === 0 || i === 0 || j === 0 || i === w - 1 || j === h - 1) col = C.edge;
      else {
        const lit = i <= 2 || j <= 2 || (i === 3 && j === 3);
        const shade = i >= w - 3 || j >= h - 3 || (i === w - 4 && j === h - 4);
        col = lit && shade ? C.panel : lit ? C.light : shade ? C.dark : C.panel;
      }
      gx.px(x + i, y + j, col);
    }
  }
}
// Inset box: dark top/left, white bottom/right, fill; the two off-corners take the fill colour (vanilla slot).
function inset(gx, x, y, w, h, fill = C.slotFill) {
  gx.rect(x, y, w, h, fill);
  gx.rect(x, y, w - 1, 1, C.slotDark); gx.rect(x, y, 1, h - 1, C.slotDark);
  gx.rect(x + 1, y + h - 1, w - 1, 1, C.light); gx.rect(x + w - 1, y + 1, 1, h - 1, C.light);
}
const slot = (gx, x, y) => inset(gx, x, y, 18, 18);
// The 22x15 container arrow: 3 px shaft (rows 6-8), head with a vertical back at x=14 widening to the tip.
const arrowOn = (i, j) => (i < 14 && j >= 6 && j <= 8) || (i >= 14 && i - 14 < 8 - Math.abs(j - 7));
function arrow(gx, x, y, color = C.slotFill, fillTo = 0, fillColor = C.white) {
  for (let i = 0; i < 22; i++) for (let j = 0; j < 15; j++) if (arrowOn(i, j)) gx.px(x + i, y + j, i < fillTo ? fillColor : color);
}
const FLAME = [
  '......#.......', '......##......', '.....###......', '.....####.....', '..#..####.....', '..#.######..#.', '.##.######.##.',
  '.###########..', '.############.', '##############', '##############', '.############.', '.############.', '..##########..'];
// Furnace flame: empty silhouette in slot grey, lit part (from `litFrom` row down) in fire colours.
function flame(gx, x, y, litFrom = 14) {
  const on = (i, j) => FLAME[j]?.[i] === '#';
  const fire = ['#C83200', '#F07800', '#FFC800', '#FFF5A0'];
  for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) {
    if (!on(i, j)) continue;
    if (j < litFrom) { gx.px(x + i, y + j, C.slotFill); continue; }
    let d = 0;
    while (d < 3 && on(i - d - 1, j) && on(i + d + 1, j) && on(i, j - d - 1) && on(i, j + d + 1)) d++;
    gx.px(x + i, y + j, fire[d]);
  }
}
// Small "shapeless" marker: two thin arrows pointing opposite ways.
function shapelessIcon(gx, x, y, color = C.darkGray) {
  const A = ['......#..', '......##.', '#########', '......##.', '......#..'];
  A.forEach((r, j) => [...r].forEach((c, i) => {
    if (c === '#') { gx.px(x + i, y + j, color); gx.px(x + 8 - i, y + 5 + j, color); }
  }));
}
function missingTexture() {
  const c = makeCanvas(16, 16), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#F800F8'; g.fillRect(8, 0, 8, 8); g.fillRect(0, 8, 8, 8);
  return c;
}
const MISSING = typeof document !== 'undefined' ? missingTexture() : null;

// ---------- items, icons, names ----------
const iconCaches = new WeakMap();
let cacheGen = 0;   // bumped by clearTextureCache() to drop every icon cache
function iconStore(ctx) {
  let m = iconCaches.get(ctx);
  if (!m || m.gen !== cacheGen) { iconCaches.set(ctx, m = new Map()); m.gen = cacheGen; }
  return m;
}
// Successful icons are cached; a null/failed result is shown as missing but retried on the next load request.
function loadIcon(ctx, id) {
  if (!id) return Promise.resolve(null);
  const store = iconStore(ctx), e = store.get(id);
  if (e && (e.img || e.p)) return e.p || Promise.resolve(e.img);
  const p = Promise.resolve().then(() => ctx.itemIcon ? ctx.itemIcon(id) : null).catch(() => null)
    .then(img => { store.set(id, { img: img || null, done: true }); return img || null; });
  store.set(id, { img: null, done: !!e, p });
  return p;
}
function iconNow(ctx, id) { const e = iconStore(ctx).get(id); return e && e.done ? e.img || MISSING : null; }
function drawItem(gx, ctx, id, x, y, count = 1, onLoad) {
  if (!id) return;
  if (onLoad && !iconStore(ctx).has(id)) loadIcon(ctx, id).then(onLoad);   // lazy: not preloaded
  const img = iconNow(ctx, id);
  if (img) gx.img(img, x, y, 16, 16);
  if (count > 1) { const t = String(count); gx.text(t, x + 17 - textWidth(t, gx.s), y + 9); }
}
const itemName = (ctx, id) => (ctx.itemName && ctx.itemName(id)) || id;
function lang(ctx, key, fallback) {
  const v = ctx.lang ? ctx.lang(key) : null;
  return v && v !== key ? v : (ZH[key] ?? fallback ?? key);
}
const textureCache = new Map();
function loadTexture(ctx, id) {
  const url = ctx.vanillaTexture ? ctx.vanillaTexture(id) : null;
  return url ? loadImage(url) : Promise.resolve(null);
}
function loadImage(url) {
  if (!textureCache.has(url)) textureCache.set(url, new Promise(res => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => { textureCache.delete(url); res(null); };   // failures are retried next time
    im.src = url;
  }));
  return textureCache.get(url);
}
// Call when texture files change on disk: drops one URL, or every texture and item icon when called without one.
export function clearTextureCache(url) {
  if (url) { textureCache.delete(url); return; }
  textureCache.clear(); cacheGen++;
}
// Normalise an Ingredient / id / {id,count} to the item shown at time t (tags cycle every 1 s).
function shown(ing, t) {
  if (!ing) return null;
  if (typeof ing === 'string') return ing;
  const items = ing.items || (ing.id ? [ing.id] : []);
  return items.length ? items[Math.floor(t / 1000) % items.length] : null;
}
const allItems = ing => !ing ? [] : typeof ing === 'string' ? [ing] : ing.items || (ing.id ? [ing.id] : []);

// ---------- tooltips ----------
const normLines = (lines, first = C.white, rest = C.white) => [].concat(lines ?? []).filter(l => l != null && l !== '')
  .map((l, i) => typeof l === 'string' ? { text: l, color: i ? rest : first } : { text: l.text, color: l.color || (i ? rest : first) });
const TIP_WRAP = 170;   // GUI px
const wrapLines = (lines, s) => lines.flatMap(l => wrap(l.text, TIP_WRAP, s).map(text => ({ text, color: l.color })));
function tipSize(lines, s) {
  const w = Math.max(...lines.map(l => textWidth(l.text, s)));
  return { w, h: lines.length === 1 ? 8 : 10 * lines.length };
}
// Vanilla TooltipRenderUtil: #100010 body (alpha 0xF0), 1 px notched outer edge, purple gradient frame (alpha 0x50).
function drawTooltip(gx, lines, x, y) {
  const { w, h } = tipSize(lines, gx.s), s = gx.s, g = gx.g;
  const bx = x - 3, by = y - 3, bw = w + 6, bh = h + 6;
  gx.rect(bx, by - 1, bw, 1, C.tipBg); gx.rect(bx, by + bh, bw, 1, C.tipBg);
  gx.rect(bx, by, bw, bh, C.tipBg); gx.rect(bx - 1, by, 1, bh, C.tipBg); gx.rect(bx + bw, by, 1, bh, C.tipBg);
  const grad = g.createLinearGradient(0, (by + 1) * s, 0, (by + bh - 1) * s);
  grad.addColorStop(0, C.tipTop); grad.addColorStop(1, C.tipBottom);
  g.fillStyle = grad;
  g.fillRect(bx * s, (by + 1) * s, s, (bh - 2) * s); g.fillRect((bx + bw - 1) * s, (by + 1) * s, s, (bh - 2) * s);
  gx.rect(bx, by, bw, 1, C.tipTop); gx.rect(bx, by + bh - 1, bw, 1, C.tipBottom);
  let ty = y;
  lines.forEach((l, i) => { gx.text(l.text, x, ty, l.color); ty += 10 + (i === 0 ? 2 : 0); });
}
function itemTip(ctx, id, extra = []) {
  return [{ text: itemName(ctx, id), color: C.white }, ...normLines(ctx.itemLines ? ctx.itemLines(id) : []), ...extra, { text: id, color: C.darkGray }];
}
const fmt = (pattern, ...args) => { let i = 0; return pattern.replace(/%(\d\$)?s/g, () => args[i++] ?? ''); };
const tagName = tag => '#' + String(tag).replace(/^#/, '');
function wrap(text, width, s) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '', w = 0;
    for (const ch of para) {
      const a = advance(ch, s);
      if (w + a > width && line) {
        const sp = line.lastIndexOf(' ');
        if (ch !== ' ' && !isWide(ch.codePointAt(0)) && sp > 0 && !isWide(line.codePointAt(sp - 1))) {
          out.push(line.slice(0, sp)); line = line.slice(sp + 1); w = textWidth(line, s);
        } else { out.push(line); line = ''; w = 0; }
        if (ch === ' ') continue;
      }
      line += ch; w += a;
    }
    out.push(line);
  }
  return out;
}

// ---------- Screen: canvas, scaling, hit regions, hover tooltip, animation ----------
const clampScale = s => { const n = Math.round(+s); return Number.isFinite(n) ? Math.max(1, Math.min(6, n)) : 3; };
const dpr = () => (typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1);
function injectStyle() {
  if (document.getElementById('mcgui-style')) return;
  const st = document.createElement('style');
  st.id = 'mcgui-style';
  st.textContent = `.mcgui{position:relative;display:inline-block;line-height:0;user-select:none;vertical-align:top}
.mcgui canvas{image-rendering:pixelated;display:block}
.mcgui .mcgui-tip{position:absolute;left:0;top:0;pointer-events:none;z-index:50}
.mcgui-tools{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;margin:0 0 8px;font:12px/1.6 system-ui,sans-serif;line-height:1.6}
.mcgui-tools button{font:inherit;padding:1px 7px;cursor:pointer}
.mcgui-tools button[aria-pressed=true]{outline:2px solid #5a8;outline-offset:-1px}
.mcgui-info{font:12px/1.6 ui-monospace,Consolas,monospace;margin:6px 0 0;white-space:pre-wrap;line-height:1.6}`;
  document.head.append(st);
}
// One live view per container: rendering again into it destroys the previous view (stops its animation).
const live = new WeakMap();
function claim(container, destroy) {
  if (!container) return;
  const prev = live.get(container);
  if (prev) prev();
  live.set(container, destroy);
}
class Screen {
  constructor(container, ctx, opts = {}) {
    injectStyle();
    claim(container, () => this.destroy());
    this.ctx = ctx || {}; this.opts = opts;
    this.s = clampScale(opts.scale ?? this.ctx.scale ?? 3);
    this.root = document.createElement('div'); this.root.className = 'mcgui';
    this.cv = makeCanvas(1, 1); this.tipCv = makeCanvas(1, 1);
    this.tipCv.className = 'mcgui-tip'; this.tipCv.hidden = true;
    this.root.append(this.cv, this.tipCv);
    if (container) container.replaceChildren(this.root);
    this.regions = []; this.mouse = null; this.drag = null; this.bg = null; this.texN = 0;
    const cv = this.cv;
    cv.addEventListener('mousemove', e => {
      this.mouse = this.toGui(e);
      if (this.drag && e.buttons & 1) this.drag(this.mouse);
      this.render();
    });
    cv.addEventListener('mouseleave', () => { this.mouse = null; this.render(); });
    cv.addEventListener('mousedown', e => {
      const r = this.hit(this.toGui(e));
      if (!r || !r.drag) return;
      this.drag = r.drag; r.drag(this.toGui(e)); this.render();
      window.addEventListener('mouseup', () => { this.drag = null; }, { once: true });
    });
    cv.addEventListener('click', e => { const r = this.hit(this.toGui(e)); if (r && r.click) { r.click(); this.render(); } });
    cv.addEventListener('wheel', e => {
      if (this.wheel && this.wheel(Math.sign(e.deltaY), this.toGui(e))) { e.preventDefault(); this.render(); }
    }, { passive: false });
  }
  destroy() { this.dead = true; cancelAnimationFrame(this.raf); this.root.remove(); }
  toGui(e) {
    const r = this.cv.getBoundingClientRect();
    return { x: Math.floor((e.clientX - r.left) / r.width * this.W), y: Math.floor((e.clientY - r.top) / r.height * this.H) };
  }
  size(W, H) {
    const s = this.s;
    this.W = W; this.H = H; this.cv.width = W * s; this.cv.height = H * s;
    this.cv.style.width = W * s / dpr() + 'px'; this.cv.style.height = H * s / dpr() + 'px';
    this.gx = new Gfx(this.cv, s); this.bg = null;
  }
  // Cached static layer, redrawn when `key` (scale, selection...) or the number of loaded textures changes.
  background(key, paint) {
    key = `${key}|${this.texN}`;
    if (!this.bg || this.bgKey !== key) {
      const c = makeCanvas(this.W * this.s, this.H * this.s);
      paint(new Gfx(c, this.s)); this.bg = c; this.bgKey = key;
    }
    this.gx.g.drawImage(this.bg, 0, 0);
  }
  over(x, y, w, h) { const m = this.mouse; return !!m && m.x >= x && m.y >= y && m.x < x + w && m.y < y + h; }
  hit(p) {
    if (!p) return null;
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const r = this.regions[i];
      if (p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h) return r;
    }
    return null;
  }
  region(x, y, w, h, r) { this.regions.push(Object.assign({ x, y, w, h }, r)); }
  // An item in a slot: icon, count, hover highlight, tooltip region.
  item(id, x, y, count, tip) {
    drawItem(this.gx, this.ctx, id, x, y, count, () => this.soon());
    if (this.over(x - 1, y - 1, 18, 18)) this.gx.rect(x, y, 16, 16, 'rgba(255,255,255,0.5)');
    if (tip !== false) this.region(x - 1, y - 1, 18, 18, { tip: tip || (() => itemTip(this.ctx, id)) });
  }
  // Coalesced redraw for late icons / textures.
  soon() {
    if (!this.started || this.pending || this.dead) return;
    this.pending = true;
    setTimeout(() => { this.pending = false; this.render(); }, 0);
  }
  // A vanilla texture: when it arrives, `set` stores it and the cached background is rebuilt.
  tex(id, set) {
    return loadTexture(this.ctx, id).then(im => { if (im && !this.dead) { set(im); this.texN++; this.soon(); } });
  }
  render(t = performance.now()) {
    if (!this.gx || this.dead) return;
    this.t = t; this.regions = [];
    this.gx.clear(); this.draw(t);
    const r = this.hit(this.mouse);
    this.cv.style.cursor = r && (r.click || r.drag) ? 'pointer' : '';
    this.showTip(r && r.tip ? wrapLines(normLines(r.tip(t)), this.s) : null);
  }
  showTip(lines) {
    const tc = this.tipCv;
    if (!lines || !lines.length || !this.mouse) { tc.hidden = true; return; }
    const s = this.s, { w, h } = tipSize(lines, s), d = dpr();
    tc.width = (w + 8) * s; tc.height = (h + 8) * s;
    tc.style.width = (w + 8) * s / d + 'px'; tc.style.height = (h + 8) * s / d + 'px';
    const g = new Gfx(tc, s); g.clear(); drawTooltip(g, lines, 4, 4);
    const box = this.root.getBoundingClientRect(), u = s / d, tw = (w + 8) * u, th = (h + 8) * u;
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    let left = (this.mouse.x + 12 - 4) * u, top = (this.mouse.y - 12 - 4) * u;
    if (box.left + left + tw > vw) left = (this.mouse.x - 16 - w - 4) * u;
    left = Math.max(-box.left, Math.min(left, vw - box.left - tw));
    top = Math.max(-box.top, Math.min(top, vh - box.top - th));
    tc.style.left = left + 'px'; tc.style.top = top + 'px'; tc.hidden = false;
  }
  // Run after preloading; animKey(t) decides when the next frame needs a redraw.
  start(preload = []) {
    const timeout = new Promise(r => setTimeout(r, 3000));   // `ready` resolves even if a loader hangs
    preload.forEach(p => Promise.resolve(p).then(() => this.soon(), () => {}));   // late arrivals after a timeout
    this.ready = Promise.race([Promise.all(preload).catch(() => {}), timeout]).then(() => {
      if (this.dead) return;
      this.started = true; this.bg = null;   // drop any background painted before textures arrived
      this.render();
      if (this.animKey) {
        const loop = t => {
          if (this.dead) return;
          this.raf = requestAnimationFrame(loop);
          if (!this.root.isConnected) return;   // paused while detached; only destroy() ends the loop
          const k = this.animKey(t);
          if (k === this.k) return;
          this.k = k;
          try { this.render(t); } catch (e) { if (!this.failed) { this.failed = true; console.error('mcgui: render failed', e); } }
        };
        this.raf = requestAnimationFrame(loop);
      }
    });
    return this.handle();
  }
  handle() {
    return {
      root: this.root, canvas: this.cv, ready: this.ready,
      redraw: () => { this.bg = null; this.render(); },
      setScale: n => { this.s = clampScale(n); this.layout(); this.render(); },
      destroy: () => this.destroy(),
    };
  }
}
const preloadIcons = (ctx, ids) => [...new Set(ids.filter(Boolean))].map(id => loadIcon(ctx, id));
function vanillaBackground(gx, tex, w, h) {
  if (h >= 166) { gx.img(tex, 0, 0, w, 166, 0, 0, w, 166); return; }
  gx.img(tex, 0, 0, w, h - 4, 0, 0, w, h - 4); gx.img(tex, 0, h - 4, w, 4, 0, 162, w, 4);
}
function playerInventory(gx, title, vanilla) {
  gx.text(title, 8, 72, C.title, false);
  if (!vanilla) for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) slot(gx, 7 + c * 18, 83 + r * 18);
  if (!vanilla) for (let c = 0; c < 9; c++) slot(gx, 7 + c * 18, 141);
}

// ---------- crafting ----------
// Optional layouts for dynamic (custom serializer) recipes, keyed by recipe id or type; a recipe may also carry its own `hint`.
// Example: 'mymod:special': { ingredients: ['minecraft:wheat', { items: [...], label: '...' }], result: { id: 'mymod:special', count: 1 } }
export const SPECIAL_HINTS = {};
// 3x3 cell index for every ingredient. Shaped recipes keep their shape (1-wide/1-tall ones centred like JEI);
// shapeless ones fill 1x1 centre, 2x2 top-left, or 3x3.
function gridCells(r) {
  const cells = Array(9).fill(null);
  if (r.shaped) {
    const w = Math.max(1, r.shaped.width | 0), h = r.shaped.height | 0, ox = w === 1 ? 1 : 0, oy = h === 1 ? 1 : 0;
    (r.shaped.grid || []).forEach((ing, i) => {
      const row = oy + Math.floor(i / w), col = ox + (i % w);
      if (row < 3 && col < 3) cells[row * 3 + col] = ing;
    });
  } else {
    const list = r.ingredients || [], at = list.length <= 1 ? [4] : list.length <= 4 ? [0, 1, 3, 4] : [0, 1, 2, 3, 4, 5, 6, 7, 8];
    list.slice(0, 9).forEach((ing, i) => { cells[at[i]] = ing; });
  }
  return cells;
}
// "摆法：小麦 ×3 + 任意食物" — a visible summary of a hint layout (icons alone are ambiguous offline).
function hintCaption(ctx, ings) {
  const parts = [];
  for (const i of ings) {
    const n = i && (i.label || (i.tag ? tagName(i.tag) : itemName(ctx, allItems(i)[0]))), last = parts[parts.length - 1];
    if (last && last.n === n) last.c++; else parts.push({ n, c: 1 });
  }
  return '摆法：' + parts.map(p => p.c > 1 ? `${p.n} ×${p.c}` : p.n).join(' + ');
}
function ingredientTip(ctx, ing, id) {
  const items = allItems(ing), extra = [];
  if (ing && ing.label) extra.push({ text: ing.label, color: C.yellow });
  if (ing && ing.note) extra.push({ text: ing.note, color: C.gray });
  if (ing && ing.tag) extra.push({ text: '标签 ' + tagName(ing.tag), color: C.gray });
  if (items.length > 1) extra.push({ text: `${items.length} 种可选，每秒切换`, color: C.gray });
  if (id) return itemTip(ctx, id, extra);
  return [{ text: ing.tag ? tagName(ing.tag) : ing.label || '?', color: C.white },
    { text: '标签未解析（离线时没有原版标签数据）', color: C.gray }];
}
function ingredientSlot(sc, ing, x, y, t) {
  if (!ing) return;
  const id = shown(ing, t);
  if (id) { sc.item(id, x, y, 1, () => ingredientTip(sc.ctx, ing, id)); return; }
  sc.gx.rect(x, y, 16, 16, 'rgba(255,255,255,0.14)');
  sc.gx.text('#', x + 1, y + 1, C.white);
  if (sc.over(x - 1, y - 1, 18, 18)) sc.gx.rect(x, y, 16, 16, 'rgba(255,255,255,0.5)');
  sc.region(x - 1, y - 1, 18, 18, { tip: () => ingredientTip(sc.ctx, ing, null) });
}

export function renderCrafting(container, recipe, ctx = {}, opts = {}) {
  const sc = new Screen(container, ctx, opts);
  const hint = recipe.special ? recipe.hint || SPECIAL_HINTS[recipe.id] || SPECIAL_HINTS[recipe.type] : null;
  const src = hint ? { shaped: null, ingredients: hint.ingredients, result: hint.result } : recipe;
  const cells = !recipe.special || hint ? gridCells(src) : null;
  const result = src.result;
  const shapeless = cells && !src.shaped;
  const inventory = !recipe.special && opts.inventory !== false;
  const desc = recipe.special ? recipe.description || '由代码实现的特殊配方，无法静态展示。' : null;
  const caption = hint ? hint.caption || hintCaption(ctx, hint.ingredients) : null, gap = caption ? 12 : 0;
  let tex = null, lines = [];
  sc.layout = () => {
    lines = desc ? wrap(desc, 160, sc.s) : [];
    const top = cells ? 74 : 18;
    sc.size(176, inventory ? 166 : Math.max(78, desc ? top + gap + lines.length * 10 + 5 : 78));
  };
  sc.layout();
  sc.draw = t => {
    sc.background(sc.s, gx => {
      if (tex && !recipe.special) { vanillaBackground(gx, tex, 176, sc.H); if (inventory) playerInventory(gx, lang(ctx, 'container.inventory'), true); }
      else {
        panel(gx, 0, 0, 176, sc.H);
        if (cells) {
          for (let i = 0; i < 9; i++) slot(gx, 29 + (i % 3) * 18, 16 + Math.floor(i / 3) * 18);
          arrow(gx, 90, 35);
          inset(gx, 119, 30, 26, 26);
        }
        if (inventory) playerInventory(gx, lang(ctx, 'container.inventory'));
      }
      gx.text(lang(ctx, 'container.crafting'), 29, 6, C.title, false);
      if (recipe.special) gx.text('特殊配方', 168 - textWidth('特殊配方', gx.s), 6, C.slotFill, false);
      const top = cells ? 74 : 18;
      if (caption) gx.text(caption, 8, top, C.title, false);
      lines.forEach((l, i) => gx.text(l, 8, top + gap + i * 10, C.title, false));
      if (shapeless) shapelessIcon(gx, 97, 22);
    });
    if (cells) cells.forEach((ing, i) => ingredientSlot(sc, ing, 30 + (i % 3) * 18, 17 + Math.floor(i / 3) * 18, t));
    if (shapeless) sc.region(96, 21, 11, 12, { tip: () => [{ text: '无序配方', color: C.white }, { text: '材料可以放在任意格子', color: C.gray }] });
    if (cells && result) {
      sc.item(result.id, 124, 35, result.count || 1, () => {
        const extra = [];
        if (hint && hint.resultKey) {
          const fill = shown(hint.ingredients[hint.resultFrom], t);
          extra.push({ text: fmt(lang(ctx, hint.resultKey, '%s'), itemName(ctx, fill)), color: C.white });
        }
        if ((result.count || 1) > 1) extra.push({ text: `产出 ×${result.count}`, color: C.gray });
        return itemTip(ctx, result.id, extra);
      });
    }
  };
  sc.animKey = t => Math.floor(t / 1000);
  const ids = [...(cells || []).flatMap(allItems), result && result.id];
  return sc.start([...preloadIcons(ctx, ids), sc.tex('minecraft:gui/container/crafting_table', im => { tex = im; })]);
}

// ---------- cooking (furnace / blast furnace / smoker / campfire / custom stations) ----------
const COOK = {
  smelting: { kind: 'furnace', title: 'container.furnace', ticks: 200 },
  blasting: { kind: 'blast_furnace', title: 'container.blast_furnace', ticks: 100 },
  smoking: { kind: 'smoker', title: 'container.smoker', ticks: 100 },
  campfire_cooking: { kind: 'campfire', title: 'block.minecraft.campfire', ticks: 600, station: 'minecraft:campfire' },
};
const fmtNum = n => String(Math.round(n * 100) / 100);

export function renderCooking(container, recipe, ctx = {}, opts = {}) {
  const sc = new Screen(container, ctx, opts);
  const type = String(recipe.type || '').replace(/^minecraft:/, '');
  const info = COOK[type] || { kind: 'other', ticks: 200 };
  const furnaceLike = ['furnace', 'blast_furnace', 'smoker'].includes(info.kind);
  const station = recipe.station || info.station || null;
  const title = info.title ? lang(ctx, info.title) : station ? itemName(ctx, station) : recipe.type || '?';
  const ticks = recipe.cookingTime || info.ticks;
  const input = (recipe.ingredients || [])[0] || null, result = recipe.result;
  const inventory = opts.inventory !== false;
  const tex = {};
  sc.layout = () => sc.size(176, inventory ? 166 : 78);
  sc.layout();
  sc.draw = t => {
    const gx = sc.gx;
    sc.background(sc.s, b => {
      if (tex.bg && furnaceLike) { vanillaBackground(b, tex.bg, 176, sc.H); if (inventory) playerInventory(b, lang(ctx, 'container.inventory'), true); }
      else {
        panel(b, 0, 0, 176, sc.H);
        slot(b, 55, 16);
        if (furnaceLike) { slot(b, 55, 52); flame(b, 56, 36); } else if (station) slot(b, 55, 34);
        arrow(b, 80, 35);
        inset(b, 111, 30, 26, 26);
        if (inventory) playerInventory(b, lang(ctx, 'container.inventory'));
      }
      b.text(title, Math.floor((176 - textWidth(title, b.s)) / 2), 6, C.title, false);
      const sec = `${fmtNum(ticks / 20)} 秒`;
      b.text(sec, 91 - Math.floor(textWidth(sec, b.s) / 2), 53, C.title, false);
      if (recipe.experience) { const xp = `${fmtNum(recipe.experience)} 经验`; b.text(xp, 124 - Math.floor(textWidth(xp, b.s) / 2), 20, C.title, false); }
    });
    const cook = ticks * 50, frac = (t % cook) / cook, fill = Math.ceil(frac * 24);
    if (tex.burn) gx.img(tex.burn, 79, 34, fill, 16, 0, 0, fill * tex.burn.width / 24, tex.burn.height);
    else arrow(gx, 80, 35, C.slotFill, fill - 1);   // the 24x16 progress sprite sits at (79,34)
    if (furnaceLike) {
      const burn = cook * 8, lit = Math.ceil((1 - (t % burn) / burn) * 13) + 1;
      if (tex.lit) gx.img(tex.lit, 56, 36 + 14 - lit, 14, lit, 0, (14 - lit) * tex.lit.height / 14, tex.lit.width, lit * tex.lit.height / 14);
      else flame(gx, 56, 36, 14 - lit);
      sc.region(56, 36, 14, 14, { tip: () => [{ text: '燃料燃烧中', color: C.white }, { text: '任意燃料，例如煤炭', color: C.gray }] });
    } else if (station) {
      sc.item(station, 56, 35, 1, () => itemTip(ctx, station, [{ text: `加工站点：${title}`, color: C.gray }, ...(info.kind === 'other' ? [{ text: '无需燃料', color: C.gray }] : [])]));
    }
    sc.region(79, 34, 24, 16, { tip: () => [{ text: `${fmtNum(ticks / 20)} 秒（${ticks} 刻）`, color: C.white }, ...(recipe.experience ? [{ text: `${fmtNum(recipe.experience)} 经验`, color: C.gray }] : [])] });
    if (input) ingredientSlot(sc, input, 56, 17, t);
    if (result) sc.item(result.id, 116, 35, result.count || 1);
  };
  sc.animKey = t => Math.floor(t / 50);
  const dir = info.kind === 'other' || info.kind === 'campfire' ? 'furnace' : info.kind;
  return sc.start([...preloadIcons(ctx, [...allItems(input), result && result.id, station]),
    sc.tex(`minecraft:gui/container/${dir}`, im => { tex.bg = im; }),
    sc.tex(`minecraft:gui/sprites/container/${dir}/burn_progress`, im => { tex.burn = im; }),
    sc.tex(`minecraft:gui/sprites/container/${dir}/lit_progress`, im => { tex.lit = im; })]);
}

// ---------- creative inventory ----------
// Vanilla tab slots: 0-4 top row, 5-9 bottom row (CreativeModeTabs row/column). Mod tabs take the free slots.
const VTABS = { building_blocks: 0, colored_blocks: 1, natural_blocks: 2, functional_blocks: 3, redstone_blocks: 4,
  tools_and_utilities: 5, combat: 6, food_and_drinks: 7, ingredients: 8, spawn_eggs: 9 };
// Creative tab (26x32): rounded outer end, 2 px bevel. Unselected tabs are darker (#8B8B8B) and shorter
// (2 px at the top row, 4 px at the bottom row); the selected one cuts through the panel border.
function creativeTab(gx, x, y, top, selected, first) {
  const fillC = selected ? C.panel : C.slotFill, end = selected ? 0 : top ? 2 : 4;
  const rl = top ? 2 : 3, rr = top ? 3 : 2;   // corner radii, matching the panel
  for (let j = 0; j < 32; j++) {
    const k = top ? j : 31 - j, d = k - end;   // k: row counted from the outer end
    if (d < 0 || k > 30 || (!selected && k > 27)) continue;
    for (let i = 0; i < 26; i++) {
      const m = Math.min(i + d - rl, 25 - i + d - rr);
      if (m < 0) continue;
      let col;
      if (k >= 28) {                          // overlap with the panel's outline + bevel
        if (k > 28 && (i === 25 || (i === 0 && !first))) continue;
        if (k === 30 && i === (top ? 24 : 1)) col = top ? C.light : C.dark;
        else col = i === 0 || i === 25 ? C.edge : i <= 2 ? C.light : i >= 23 ? C.dark : fillC;
      } else if (m === 0 || d === 0 || i === 0 || i === 25) col = C.edge;
      else {
        const lit = i <= 2 || (top && (d <= 2 || (i === 3 && d === 3)));
        const shade = i >= 23 || (!top && (d <= 2 || (i === 22 && d === 3)));
        col = lit && shade ? fillC : lit ? C.light : shade ? C.dark : fillC;
      }
      gx.px(x + i, y + j, col);
    }
  }
  if (top && selected && first) gx.px(x + 3, y + 31, C.panel);   // hide the panel's inner corner pixel
}
function button(gx, x, y, w, h, label, hover) {
  gx.rect(x, y, w, h, C.edge);
  gx.rect(x + 1, y + 1, w - 2, h - 2, hover ? '#7E88BF' : '#6F6F6F');
  gx.rect(x + 1, y + 1, w - 2, 1, hover ? '#BCC7FF' : '#A8A8A8'); gx.rect(x + 1, y + 1, 1, h - 2, hover ? '#BCC7FF' : '#A8A8A8');
  gx.rect(x + 1, y + h - 2, w - 2, 1, '#3A3A3A'); gx.rect(x + w - 2, y + 2, 1, h - 3, '#3A3A3A');
  gx.text(label, x + Math.ceil((w - textWidth(label, gx.s)) / 2), y + Math.floor((h - 8) / 2) + 1, hover ? C.yellow : '#E0E0E0');
}

export function renderCreative(container, tabs, ctx = {}, opts = {}) {
  const sc = new Screen(container, ctx, opts);
  tabs = (tabs || []).filter(Boolean);
  const pos = new Map(), taken = new Set();
  for (const tab of tabs) {
    const m = /^minecraft:(.+)$/.exec(tab.id || ''), v = m ? VTABS[m[1]] : undefined;
    if (v !== undefined && !taken.has(v)) { pos.set(tab, v); taken.add(v); }
  }
  let next = 0;
  for (const tab of tabs) if (!pos.has(tab)) { while (taken.has(next)) next++; pos.set(tab, next); taken.add(next); }
  const pages = Math.max(1, Math.ceil((Math.max(-1, ...taken) + 1) / 10));
  const sel0 = typeof opts.selected === 'number' ? tabs[opts.selected] : tabs.find(t => t.id === opts.selected);
  let sel = sel0 || [...tabs].sort((a, b) => pos.get(a) - pos.get(b))[0] || null;
  let page = sel ? Math.floor(pos.get(sel) / 10) : 0, scroll = 0;
  const OY = pages > 1 ? 50 : 28, tex = {};
  const tabRect = tab => {
    const p = pos.get(tab) % 10, top = p < 5;
    return { x: (p % 5) * 27, y: top ? OY - 28 : OY + 132, top, col: p % 5 };
  };
  const onPage = () => tabs.filter(t => Math.floor(pos.get(t) / 10) === page);
  const items = () => (sel && sel.items) || [];
  const maxScroll = () => Math.max(0, Math.ceil(items().length / 9) - 5);
  const select = tab => { sel = tab; scroll = 0; if (opts.onSelect) opts.onSelect(tab.id); };
  sc.layout = () => sc.size(195, OY + 164);
  sc.layout();
  sc.draw = t => {
    const gx = sc.gx;
    sc.background(`${sc.s}|${sel && sel.id}|${page}`, b => {
      const drawTab = (tab, selected) => {
        const r = tabRect(tab), sprite = tex[`tab_${r.top ? 'top' : 'bottom'}_${selected ? 'selected' : 'unselected'}_${r.col + 1}`];
        if (sprite) b.img(sprite, r.x, r.y, 26, 32); else creativeTab(b, r.x, r.y, r.top, selected, r.col === 0);
      };
      onPage().filter(tab => tab !== sel).forEach(tab => drawTab(tab, false));
      if (tex.bg) b.img(tex.bg, 0, OY, 195, 136, 0, 0, 195, 136);
      else {
        panel(b, 0, OY, 195, 136);
        for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) slot(b, 8 + c * 18, OY + 17 + r * 18);
        inset(b, 174, OY + 17, 14, 112);
        for (let c = 0; c < 9; c++) slot(b, 8 + c * 18, OY + 111);
      }
      if (sel && Math.floor(pos.get(sel) / 10) === page) drawTab(sel, true);
      b.text(sel ? sel.title || sel.id : lang(ctx, 'container.creative'), 8, OY + 6, C.title, false);
      if (pages > 1) { const p = `${page + 1} / ${pages}`; b.text(p, Math.floor((195 - textWidth(p, b.s)) / 2), 6, C.white); }
    });
    for (const tab of onPage()) {
      const r = tabRect(tab), icon = tab.icon || (tab.items || [])[0];
      drawItem(gx, ctx, icon, r.x + 5, r.top ? r.y + 9 : r.y + 7, 1, () => sc.soon());
      sc.region(r.x, r.top ? r.y + (tab === sel ? 0 : 2) : r.y + 4, 26, tab === sel ? 32 : 26, {
        click: () => select(tab),
        tip: () => [{ text: tab.title || tab.id, color: C.white },
          ...(tab.kind === 'vanilla-inject' ? [{ text: '模组物品注入原版标签页', color: C.gray }] : []),
          { text: tab.id, color: C.darkGray }],
      });
    }
    if (pages > 1) [[0, -1, '<'], [175, 1, '>']].forEach(([x, dir, label]) => {
      button(gx, x, 0, 20, 20, label, sc.over(x, 0, 20, 20));
      sc.region(x, 0, 20, 20, { click: () => { page = (page + dir + pages) % pages; } });
    });
    const list = items(), max = maxScroll(), off = Math.round(scroll * max);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) {
      const id = list[(r + off) * 9 + c], x = 9 + c * 18, y = OY + 18 + r * 18;
      if (id) sc.item(id, x, y, 1);
      else if (sc.over(x - 1, y - 1, 18, 18)) gx.rect(x, y, 16, 16, 'rgba(255,255,255,0.5)');
    }
    (opts.hotbar || []).slice(0, 9).forEach((it, c) => {
      const id = typeof it === 'string' ? it : it && it.id;
      if (id) sc.item(id, 9 + c * 18, OY + 112, (it && it.count) || 1);
    });
    const sy = OY + 18 + Math.floor(95 * scroll), sprite = max ? tex.scroller : tex.scroller_disabled;
    if (sprite) gx.img(sprite, 175, sy, 12, 15);
    else {
      gx.rect(175, sy, 12, 15, max ? C.panel : C.slotFill);
      gx.rect(175, sy, 11, 1, C.light); gx.rect(175, sy, 1, 14, C.light);
      gx.rect(176, sy + 14, 11, 1, C.dark); gx.rect(186, sy + 1, 1, 14, C.dark);
      gx.px(186, sy, C.slotFill); gx.px(175, sy + 14, C.slotFill);
      for (let r = 2; r <= 12; r += 2) gx.rect(177, sy + r, 8, 1, max ? C.slotFill : C.dark);
    }
    if (max) sc.region(174, OY + 17, 14, 112, { drag: p => { scroll = Math.max(0, Math.min(1, (p.y - OY - 18 - 7) / 95)); } });
  };
  sc.wheel = (dir, p) => {
    const max = maxScroll();
    if (!max || p.y < OY || p.y > OY + 136) return false;
    const next = Math.max(0, Math.min(1, scroll + dir / max));
    if (next === scroll) return false;
    scroll = next; return true;
  };
  // Preload tab icons + what is visible now; everything else loads lazily as it is drawn.
  const icons = tabs.map(tab => tab.icon || (tab.items || [])[0]).concat(items().slice(0, 45), (opts.hotbar || []).map(it => typeof it === 'string' ? it : it && it.id));
  const base = 'minecraft:gui/sprites/container/creative_inventory/';
  const names = ['scroller', 'scroller_disabled'];
  for (const row of ['top', 'bottom']) for (const st of ['selected', 'unselected']) for (let c = 1; c <= 7; c++) names.push(`tab_${row}_${st}_${c}`);
  return sc.start([...preloadIcons(ctx, icons),
    sc.tex('minecraft:gui/container/creative_inventory/tab_items', im => { tex.bg = im; }),
    ...names.map(n => sc.tex(base + n, im => { tex[n] = im; }))]);
}

// ---------- hotbar ----------
function hotbarFrame(gx, x, y) {
  gx.rect(x, y, 182, 22, '#000');
  for (let i = 0; i < 9; i++) {
    const cx = x + 1 + i * 20, cy = y + 1;
    gx.rect(cx, cy, 20, 20, '#8B8B8B');
    gx.rect(cx + 1, cy + 1, 18, 18, '#3B3B3B');
    gx.g.clearRect((cx + 2) * gx.s, (cy + 2) * gx.s, 16 * gx.s, 16 * gx.s);   // see-through cell
    gx.rect(cx + 2, cy + 2, 16, 16, 'rgba(4,4,4,0.73)');
  }
}
function hotbarSelection(gx, x, y) {
  gx.rect(x, y, 24, 1, C.edge); gx.rect(x, y + 22, 24, 1, C.edge); gx.rect(x, y, 1, 23, C.edge); gx.rect(x + 23, y, 1, 23, C.edge);
  gx.rect(x + 1, y + 1, 22, 2, C.light); gx.rect(x + 1, y + 1, 2, 21, C.light);
  gx.rect(x + 1, y + 20, 22, 2, '#C6C6C6'); gx.rect(x + 21, y + 3, 2, 19, '#C6C6C6');
}
export function renderHotbar(container, itemIds, ctx = {}, opts = {}) {
  const sc = new Screen(container, ctx, opts);
  const list = (itemIds || []).slice(0, 9).map(it => typeof it === 'string' ? { id: it, count: 1 } : it || null);
  let sel = Math.max(0, Math.min(8, Math.round(+opts.selected) || 0));
  const tex = {}, HX = 1, HY = 14;
  sc.layout = () => sc.size(184, 37);
  sc.layout();
  sc.draw = () => {
    const gx = sc.gx;
    if (tex.hotbar) gx.img(tex.hotbar, HX, HY, 182, 22); else hotbarFrame(gx, HX, HY);
    list.forEach((it, i) => { if (it && it.id) sc.item(it.id, HX + 3 + i * 20, HY + 3, it.count || 1); });
    for (let i = 0; i < 9; i++) sc.region(HX + 1 + i * 20, HY + 1, 20, 20, { click: () => { sel = i; }, tip: list[i] && list[i].id ? () => itemTip(ctx, list[i].id) : null });
    if (tex.sel) gx.img(tex.sel, HX - 1 + sel * 20, HY - 1, 24, tex.sel.height === 24 ? 24 : 23);
    else hotbarSelection(gx, HX - 1 + sel * 20, HY - 1);
    const cur = list[sel];
    if (cur && cur.id) { const n = itemName(ctx, cur.id); gx.text(n, Math.floor((184 - textWidth(n, gx.s)) / 2), 2, C.white); }
  };
  sc.wheel = dir => { if (!dir) return false; sel = (sel + dir + 9) % 9; return true; };
  return sc.start([...preloadIcons(ctx, list.map(it => it && it.id)),
    sc.tex('minecraft:gui/sprites/hud/hotbar', im => { tex.hotbar = im; }),
    sc.tex('minecraft:gui/sprites/hud/hotbar_selection', im => { tex.sel = im; })]);
}

// ---------- standalone tooltip ----------
// item: Item object or id string. opts.lines adds lines under the name; opts.advanced=false hides the id line.
export function renderTooltip(container, item, ctx = {}, opts = {}) {
  const sc = new Screen(container, ctx, opts);
  const id = typeof item === 'string' ? item : item && item.id;
  const name = (typeof item === 'object' && item && item.name) || itemName(ctx, id);
  sc.layout = () => {
    const extra = normLines(opts.lines), more = normLines(ctx.itemLines ? ctx.itemLines(id) : []);
    sc.lines = wrapLines([{ text: name, color: opts.color || C.white }, ...more, ...extra, ...(opts.advanced === false ? [] : [{ text: id, color: C.darkGray }])], sc.s);
    const { w, h } = tipSize(sc.lines, sc.s);
    sc.size(w + 8, h + 8);
  };
  sc.layout();
  sc.draw = () => drawTooltip(sc.gx, sc.lines, 4, 4);
  return sc.start();
}

// ---------- GUI texture inspector ----------
// Finds slot insets: dark (#373737) top/left edges and white bottom/right edges, for 18 px slots and 26 px result slots.
export function detectSlots(data, w, h) {
  const near = (x, y, v) => { const i = (y * w + x) * 4; return data[i + 3] > 200 && Math.abs(data[i] - v) <= 10 && Math.abs(data[i + 1] - v) <= 10 && Math.abs(data[i + 2] - v) <= 10; };
  const out = [];
  for (const n of [18, 26]) for (let y = 0; y + n <= h; y++) for (let x = 0; x + n <= w; x++) {
    let ok = true;
    for (let i = 0; i < n - 1 && ok; i++) ok = near(x + i, y, 0x37) && near(x, y + i, 0x37) && near(x + 1 + i, y + n - 1, 255) && near(x + n - 1, y + 1 + i, 255);
    if (ok) out.push({ x, y, n });
  }
  return out;
}
// Groups 18 px slots into rectangular blocks with an 18 px pitch (e.g. 3x3 crafting grid, 9x3 inventory).
function slotBlocks(slots) {
  const rows = new Map();
  for (const s of slots.filter(s => s.n === 18)) { if (!rows.has(s.y)) rows.set(s.y, []); rows.get(s.y).push(s.x); }
  const runs = [];
  for (const [y, xs] of rows) {
    xs.sort((a, b) => a - b);
    let x0 = xs[0], n = 1;
    for (let i = 1; i <= xs.length; i++) {
      if (xs[i] === xs[i - 1] + 18) n++;
      else { runs.push({ x: x0, y, cols: n }); x0 = xs[i]; n = 1; }
    }
  }
  runs.sort((a, b) => a.y - b.y || a.x - b.x);
  const blocks = [];
  for (const r of runs) {
    const b = blocks.find(b => b.x === r.x && b.cols === r.cols && b.y + b.rows * 18 === r.y);
    if (b) b.rows++; else blocks.push({ ...r, rows: 1 });
  }
  return blocks;
}
export function renderGuiTexture(container, texture, ctx = {}, opts = {}) {
  injectStyle();
  const root = document.createElement('div'), tools = document.createElement('div'), holder = document.createElement('div');
  const cv = makeCanvas(1, 1), info = document.createElement('div'), summary = document.createElement('div');
  root.className = 'mcgui-texview'; tools.className = 'mcgui-tools'; holder.className = 'mcgui';
  info.className = 'mcgui-info'; summary.className = 'mcgui-info';
  holder.append(cv); root.append(tools, holder, info, summary);
  claim(container, () => { dead = true; root.remove(); });
  if (container) container.replaceChildren(root);
  let s = clampScale(opts.scale ?? ctx.scale ?? 3), grid = opts.grid !== false, crop = opts.crop !== false;
  let img = null, data = null, W = 0, H = 0, used = null, slots = [], hover = null, dead = false;
  const btn = (label, onClick) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = onClick; return b; };
  const scaleBtns = [1, 2, 3, 4, 5, 6].map(n => btn(`${n}×`, () => { s = n; paint(); }));
  const gridBtn = btn('槽位网格', () => { grid = !grid; paint(); });
  const cropBtn = btn('仅使用区域', () => { crop = !crop; paint(); });
  const label = document.createElement('span'); label.textContent = 'GUI 缩放';
  tools.append(label, ...scaleBtns, gridBtn, cropBtn);
  const view = () => crop && used ? used : { x: 0, y: 0, w: W, h: H };
  function paint() {
    scaleBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === s)));
    gridBtn.setAttribute('aria-pressed', String(grid)); cropBtn.setAttribute('aria-pressed', String(crop));
    if (!img) return;
    const v = view(), d = dpr();
    cv.width = v.w * s; cv.height = v.h * s; cv.style.width = v.w * s / d + 'px'; cv.style.height = v.h * s / d + 'px';
    const gx = new Gfx(cv, s), g = gx.g;
    for (let y = 0; y < v.h; y += 8) for (let x = 0; x < v.w; x += 8) gx.rect(x, y, 8, 8, ((x + y) / 8) % 2 ? '#2E2E2E' : '#383838');
    g.drawImage(img, v.x, v.y, v.w, v.h, 0, 0, v.w * s, v.h * s);
    const hs = hover && slots.find(q => hover.x >= q.x && hover.y >= q.y && hover.x < q.x + q.n && hover.y < q.y + q.n);
    if (grid) for (const q of slots) {
      const x = (q.x - v.x) * s, y = (q.y - v.y) * s, n = q.n * s, k = q.n === 18 ? 1 : 5;
      g.fillStyle = q === hs ? 'rgba(0,230,255,0.35)' : 'rgba(0,230,255,0.13)';
      g.fillRect(x + k * s, y + k * s, 16 * s, 16 * s);
      g.strokeStyle = q.n === 18 ? 'rgba(0,230,255,0.95)' : 'rgba(255,200,0,0.95)'; g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, n - 1, n - 1);
    }
    if (hover) {
      const x = (hover.x - v.x) * s, y = (hover.y - v.y) * s;
      g.lineWidth = 1; g.strokeStyle = '#000'; g.strokeRect(x - 0.5, y - 0.5, s + 1, s + 1);
      g.strokeStyle = '#fff'; g.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
    }
    info.textContent = describe(hover, hs);
  }
  function describe(p, q) {
    if (!p) return '把鼠标移到贴图上查看像素坐标';
    if (!data) return `x ${p.x}, y ${p.y}`;
    const i = (p.y * W + p.x) * 4, hex = [0, 1, 2].map(k => data[i + k].toString(16).padStart(2, '0')).join('').toUpperCase();
    let t = `x ${p.x}, y ${p.y}   #${hex} α${data[i + 3]}`;
    if (q) {
      const k = q.n === 18 ? 1 : 5;
      t += `\n${q.n === 18 ? '槽位' : '结果槽'} ${q.n}×${q.n} 左上 (${q.x}, ${q.y})   物品坐标 new Slot(…, ${q.x + k}, ${q.y + k})`;
    }
    return t;
  }
  function analyse() {
    const c = makeCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
    try { g.drawImage(img, 0, 0); data = g.getImageData(0, 0, W, H).data; } catch (e) {
      data = null; used = null; slots = [];
      summary.textContent = `贴图 ${W}×${H}，无法读取像素（${e.message}），槽位检测不可用`;
      return;
    }
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    used = x1 < 0 ? null : { x: 0, y: 0, w: x1 + 1, h: y1 + 1 };
    if (used && (x0 > 0 || y0 > 0)) used = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    slots = detectSlots(data, W, H);
    const big = slots.filter(q => q.n === 26), lines = [
      `贴图 ${W}×${H}` + (used ? `，使用区域 ${used.w}×${used.h}（起点 ${used.x}, ${used.y}；imageWidth = ${used.w}, imageHeight = ${used.h}）` : '，完全透明'),
      `检测到 ${slots.length - big.length} 个 18×18 槽位` + (big.length ? `，${big.length} 个 26×26 结果槽` : ''),
      ...slotBlocks(slots).map(b => `  ${b.cols}×${b.rows}  槽位左上 (${b.x}, ${b.y})  物品坐标 (${b.x + 1} + 列×18, ${b.y + 1} + 行×18)`),
      ...big.map(q => `  结果槽 左上 (${q.x}, ${q.y})  物品坐标 (${q.x + 5}, ${q.y + 5})`),
    ];
    summary.textContent = lines.join('\n');
  }
  cv.addEventListener('mousemove', e => {
    const r = cv.getBoundingClientRect(), v = view();
    const x = Math.floor((e.clientX - r.left) / r.width * v.w), y = Math.floor((e.clientY - r.top) / r.height * v.h);
    hover = x >= 0 && y >= 0 && x < v.w && y < v.h ? { x: v.x + x, y: v.y + y } : null;
    paint();
  });
  cv.addEventListener('mouseleave', () => { hover = null; paint(); });
  const src = typeof texture === 'string' ? loadImage(texture) : Promise.resolve(texture || null);
  const ready = src.then(im => {
    if (dead) return;
    if (!im) { summary.textContent = `无法加载贴图 ${typeof texture === 'string' ? texture : ''}`; return; }
    img = im; W = im.naturalWidth || im.width; H = im.naturalHeight || im.height;
    analyse(); paint();
  });
  paint();
  return {
    root, canvas: cv, ready, get slots() { return slots; },
    redraw: paint, setScale: n => { s = clampScale(n); paint(); },
    destroy: () => { dead = true; root.remove(); },
  };
}

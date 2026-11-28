// Placeholder renderer with the same API as mcrender.js. Draws a rotating isometric cube textured with the first
// texture it finds (2D canvas, affine-mapped faces) plus a label, so the asset tab works before the real renderer lands.
import { t } from "./t.js";

function loadImg(url) {
  return new Promise((res) => { if (!url) return res(null); const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
}
function missingTex() {
  const c = document.createElement("canvas"); c.width = c.height = 16;
  const x = c.getContext("2d");
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? "#000" : "#f800f8"; x.fillRect(i * 8, j * 8, 8, 8); }
  return c;
}

export function createViewer(canvas, opts = {}) {
  const options = { grid: true, bounds: false, animate: true, background: "#1e1e1e", ...opts };
  const ctx = canvas.getContext("2d");
  let img = missingTex(), yaw = 45, pitch = 30, raf = 0, disposed = false, frameH = 16, label = "";
  const views = { gui: [225, 30], iso: [45, 30], front: [0, 0], side: [90, 0], top: [0, 89] };

  function fit() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  // project a point of the unit cube (-.5..5) to screen
  function P(x, y, z, s, cx, cy) {
    const a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180;
    const x1 = x * Math.cos(a) - z * Math.sin(a), z1 = x * Math.sin(a) + z * Math.cos(a);
    const y1 = y * Math.cos(b) - z1 * Math.sin(b), z2 = y * Math.sin(b) + z1 * Math.cos(b);
    return { x: cx + x1 * s, y: cy - y1 * s, z: z2 };
  }
  function face(c, tl, tr, bl, shade) {
    const sw = img.width, sh = Math.min(frameH, img.height);
    c.save();
    c.setTransform((tr.x - tl.x) / sw, (tr.y - tl.y) / sw, (bl.x - tl.x) / sh, (bl.y - tl.y) / sh, tl.x, tl.y);
    c.imageSmoothingEnabled = false;
    c.drawImage(img, 0, 0, sw, sh, 0, 0, sw, sh);
    c.fillStyle = `rgba(0,0,0,${shade})`; c.fillRect(0, 0, sw, sh);
    c.restore();
  }
  function draw() {
    raf = 0;
    if (disposed) return;
    fit();
    const W = canvas.width, H = canvas.height, s = Math.min(W, H) * 0.36, cx = W / 2, cy = H / 2 + s * 0.1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = options.background; ctx.fillRect(0, 0, W, H);
    if (options.grid) {
      ctx.strokeStyle = "rgba(255,255,255,.08)"; ctx.lineWidth = 1;
      for (let i = -8; i <= 8; i++) {
        const a = P(i / 16, -0.5, -0.5, s, cx, cy), b = P(i / 16, -0.5, 0.5, s, cx, cy), c2 = P(-0.5, -0.5, i / 16, s, cx, cy), d = P(0.5, -0.5, i / 16, s, cx, cy);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.moveTo(c2.x, c2.y); ctx.lineTo(d.x, d.y); ctx.stroke();
      }
    }
    const F = [
      { n: [0, 1, 0], c: [[-.5, .5, -.5], [.5, .5, -.5], [-.5, .5, .5]], sh: 0 },
      { n: [0, 0, 1], c: [[-.5, .5, .5], [.5, .5, .5], [-.5, -.5, .5]], sh: .2 },
      { n: [1, 0, 0], c: [[.5, .5, .5], [.5, .5, -.5], [.5, -.5, .5]], sh: .4 },
      { n: [0, 0, -1], c: [[.5, .5, -.5], [-.5, .5, -.5], [.5, -.5, -.5]], sh: .2 },
      { n: [-1, 0, 0], c: [[-.5, .5, -.5], [-.5, .5, .5], [-.5, -.5, -.5]], sh: .4 },
    ];
    const items = F.map((f) => { const p = f.c.map(([x, y, z]) => P(x, y, z, s, cx, cy)); const nz = P(f.n[0], f.n[1], f.n[2], 1, 0, 0).z; return { f, p, nz, z: (p[1].z + p[2].z) / 2 }; })
      .filter((x) => x.nz < 0.001).sort((a, b) => b.z - a.z);
    for (const it of items) face(ctx, it.p[0], it.p[1], it.p[2], it.f.sh);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "rgba(204,204,204,.7)";
    ctx.font = `${Math.round(12 * (window.devicePixelRatio || 1))}px "Segoe UI", sans-serif`;
    ctx.fillText(label || t("assets.stubLabel"), 12 * (window.devicePixelRatio || 1), H - 12 * (window.devicePixelRatio || 1));
    if (options.animate && !disposed) { yaw = (yaw + 0.4) % 360; raf = requestAnimationFrame(draw); }
  }
  const request = () => { if (!raf && !disposed) raf = requestAnimationFrame(draw); };
  const ro = new ResizeObserver(request); ro.observe(canvas);
  request();

  async function useFirst(urls) {
    const im = await loadImg(urls.find(Boolean));
    img = im || missingTex();
    frameH = img.width || 16;
    request();
  }
  return {
    async showModels(models) {
      const urls = [];
      for (const m of models || []) for (const ref of Object.values(m.textures || {})) urls.push(ref && ref.url);
      label = (models || []).map((m) => m.id).join(" + ");
      await useFirst(urls);
    },
    async showEntity(url) { label = url.split("/").pop(); await useFirst([url]); },
    async showEntityModel(tree, url) { label = url.split("/").pop(); await useFirst([url]); },
    setView(name) { const v = views[name] || views.iso; [yaw, pitch] = v; request(); },
    setOptions(o) { Object.assign(options, o); request(); },
    snapshot() { draw(); return canvas.toDataURL("image/png"); },
    dispose() { disposed = true; cancelAnimationFrame(raf); ro.disconnect(); },
  };
}

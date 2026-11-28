// 2D texture inspector: pixelated canvas at 1x-32x, pixel grid, checkerboard, hovered-pixel coordinates and RGBA/hex,
// and playback of animated strips (frames from .mcmeta) with a frame scrubber. Imperative; lives inside a data-preserve host.
import { t } from "./t.js";

export const ZOOMS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32];
const hex2 = (n) => n.toString(16).padStart(2, "0");

export class TexView {
  constructor(onChange) {
    this.onChange = onChange || (() => {});
    this.zoom = 0; this.grid = true; this.checker = true; this.playing = true;
    this.frame = 0; this.frames = [0]; this.times = [1]; this.frameH = 16; this.url = null; this.img = null; this.px = null; this.timer = 0; this.hover = null;
  }
  attach(host, info) {
    this.info = info;
    if (this.host === host && host.contains(this.cv)) return;
    this.host = host;
    host.innerHTML = "";
    this.cv = document.createElement("canvas");
    this.cv.className = "tex-canvas";
    host.appendChild(this.cv);
    this.cv.addEventListener("mousemove", (e) => this.onHover(e));
    this.cv.addEventListener("mouseleave", () => { this.hover = null; this.renderInfo(); });
    host.addEventListener("wheel", (e) => {
      if (!this.img) return;
      e.preventDefault();
      const i = ZOOMS.indexOf(this.zoom);
      this.setZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 4 : i) + (e.deltaY < 0 ? 1 : -1)))]);
    }, { passive: false });
    this.draw(); this.renderInfo();
  }
  async setTexture(url, animation) {
    if (url === this.url && this.img) { this.setAnimation(animation); return; }
    this.url = url;
    const img = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
    if (url !== this.url) return;
    this.img = img;
    this.px = null;
    if (img) {
      const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0);
      try { this.px = x.getImageData(0, 0, c.width, c.height).data; } catch { this.px = null; }
    }
    this.setAnimation(animation);
    if (!this.zoom && img) this.zoom = this.fitZoom();
    this.draw(); this.renderInfo(); this.onChange();
  }
  fitZoom() {
    const w = this.img.naturalWidth, h = this.frameH;
    const box = this.host ? Math.max(120, Math.min(this.host.clientWidth || 400, (this.host.clientHeight || 400)) - 40) : 320;
    let z = 1; for (const c of ZOOMS) if (c * Math.max(w, h) <= box) z = c;
    return z;
  }
  setAnimation(a) {
    clearTimeout(this.timer);
    const img = this.img;
    this.anim = a || null;
    if (!img) return;
    const w = img.naturalWidth, h = img.naturalHeight;
    this.frameH = a ? (a.height || a.width || w) : h;
    const n = Math.max(1, Math.floor(h / this.frameH));
    const ft = (a && a.frametime) || 1;
    if (a && Array.isArray(a.frames) && a.frames.length) {
      this.frames = a.frames.map((f) => (typeof f === "number" ? f : f.index)).filter((i) => i < n);
      this.times = a.frames.map((f) => (typeof f === "object" && f.time) || ft);
    } else { this.frames = [...Array(n).keys()]; this.times = this.frames.map(() => ft); }
    if (this.frame >= this.frames.length) this.frame = 0;
    if (this.frames.length > 1 && this.playing) this.tick();
  }
  tick() {
    clearTimeout(this.timer);
    if (!this.playing || this.frames.length < 2) return;
    this.timer = setTimeout(() => { this.frame = (this.frame + 1) % this.frames.length; this.draw(); this.renderInfo(); this.onChange("frame"); this.tick(); }, (this.times[this.frame] || 1) * 50);
  }
  setPlaying(p) { this.playing = p; if (p) this.tick(); else clearTimeout(this.timer); this.onChange(); }
  setFrame(i) { this.frame = Math.max(0, Math.min(this.frames.length - 1, i)); this.draw(); this.renderInfo(); this.onChange("frame"); }
  setZoom(z) { this.zoom = z; this.draw(); this.renderInfo(); this.onChange(); }
  toggle(k) { this[k] = !this[k]; this.draw(); this.onChange(); }
  get size() { return this.img ? { w: this.img.naturalWidth, h: this.img.naturalHeight } : null; }
  draw() {
    const cv = this.cv, img = this.img;
    if (!cv) return;
    if (this.host) this.host.classList.toggle("checker", this.checker);
    if (!img) { cv.width = cv.height = 1; return; }
    const z = this.zoom || 8, w = img.naturalWidth, fh = this.frameH;
    const W = w * z, H = fh * z;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const x = cv.getContext("2d");
    x.imageSmoothingEnabled = false;
    x.clearRect(0, 0, W, H);
    x.drawImage(img, 0, this.frames[this.frame] * fh, w, fh, 0, 0, W, H);
    if (this.grid && z >= 4) {
      x.beginPath();
      for (let i = 1; i < w; i++) { x.moveTo(i * z + 0.5, 0); x.lineTo(i * z + 0.5, H); }
      for (let j = 1; j < fh; j++) { x.moveTo(0, j * z + 0.5); x.lineTo(W, j * z + 0.5); }
      x.strokeStyle = "rgba(255,255,255,.10)"; x.lineWidth = 1; x.stroke();
      if (w > 16 || fh > 16) {
        x.beginPath();
        for (let i = 16; i < w; i += 16) { x.moveTo(i * z + 0.5, 0); x.lineTo(i * z + 0.5, H); }
        for (let j = 16; j < fh; j += 16) { x.moveTo(0, j * z + 0.5); x.lineTo(W, j * z + 0.5); }
        x.strokeStyle = "rgba(0,120,212,.55)"; x.stroke();
      }
    }
    if (this.hover) { x.strokeStyle = "#fff"; x.lineWidth = 1; x.strokeRect(this.hover.x * z + 0.5, this.hover.y * z + 0.5, z - 1, z - 1); }
  }
  onHover(e) {
    if (!this.img) return;
    const r = this.cv.getBoundingClientRect();
    const z = this.zoom || 8;
    const x = Math.floor((e.clientX - r.left) / z), y = Math.floor((e.clientY - r.top) / z);
    if (x < 0 || y < 0 || x >= this.img.naturalWidth || y >= this.frameH) { this.hover = null; }
    else this.hover = { x, y };
    this.draw(); this.renderInfo();
  }
  renderInfo() {
    if (!this.info || !this.img) return;
    const parts = [t("assets.tex.size", { w: this.img.naturalWidth, h: this.img.naturalHeight })];
    if (this.frames.length > 1) parts.push(t("assets.tex.frame", { i: this.frame + 1, n: this.frames.length, index: this.frames[this.frame] }));
    parts.push(`${this.zoom}×`);
    let sw = "";
    if (this.hover) {
      parts.push(t("assets.tex.pixel", { x: this.hover.x, y: this.hover.y }));
      if (this.px) {
        const yy = this.frames[this.frame] * this.frameH + this.hover.y;
        const i = (yy * this.img.naturalWidth + this.hover.x) * 4, d = this.px;
        const [r, g, b, a] = [d[i], d[i + 1], d[i + 2], d[i + 3]];
        parts.push(`RGBA(${r}, ${g}, ${b}, ${a}) #${hex2(r)}${hex2(g)}${hex2(b)}${a < 255 ? hex2(a) : ""}`);
        sw = `rgba(${r},${g},${b},${a / 255})`;
      }
    } else parts.push(t("assets.tex.hoverHint"));
    this.info.innerHTML = `${sw ? `<span class="swatch checker"><i style="background:${sw}"></i></span>` : ""}<span>${parts.map((p) => p.replace(/[&<>]/g, "")).join(" · ")}</span>`;
  }
  dispose() { clearTimeout(this.timer); this.host = null; }
}

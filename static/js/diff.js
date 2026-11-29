// Unified diff rendering (VS Code-like red/green rows, two line-number gutters, intra-line highlights) and the
// working-tree diff tab. PNG files get an image diff: side by side, swipe or onion skin, pixelated with zoom.
import { app } from "./store.js";
import { registerKind, reloadTab } from "./tabs.js";
import { registerActions, requestRender, runOp } from "./core.js";
import { icon } from "./icons.js";
import { esc, basename, dirname, KIND_LETTER, kindLabel } from "./util.js";
import { t, th } from "./t.js";

// ---------- parsing ----------
export function parseDiff(text) {
  const files = [];
  let f = null, o = 0, n = 0;
  const start = (hdr) => { f = { path: "", oldPath: null, lines: [], add: 0, del: 0, header: hdr }; files.push(f); };
  for (const raw of (text || "").split("\n")) {
    if (raw.startsWith("diff --git ")) { start(raw); const m = raw.match(/^diff --git a\/(.+?) b\/(.+)$/); if (m) { f.oldPath = m[1]; f.path = m[2]; } continue; }
    if (!f) { if (!raw) continue; start(""); }
    if (raw.startsWith("@@")) {
      const m = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
      if (m) { o = +m[1]; n = +m[2]; }
      f.lines.push({ k: "hunk", s: raw });
    } else if (raw.startsWith("--- ") || raw.startsWith("+++ ")) {
      const p = raw.slice(4).replace(/^[ab]\//, "");
      if (raw.startsWith("+++ ") && p !== "/dev/null") f.path = p;
      if (raw.startsWith("--- ") && p !== "/dev/null") f.oldPath = p;
    } else if (raw.startsWith("index ")) {
      continue;
    } else if (/^(new file mode|deleted file mode|similarity index|rename from|rename to|old mode|new mode|Binary files)/.test(raw)) {
      f.lines.push({ k: "meta", s: raw });
    } else if (raw.startsWith("+")) { f.lines.push({ k: "add", n: n++, s: raw.slice(1) }); f.add++; }
    else if (raw.startsWith("-")) { f.lines.push({ k: "del", o: o++, s: raw.slice(1) }); f.del++; }
    else if (raw.startsWith("\\")) f.lines.push({ k: "meta", s: raw });
    else if (raw.startsWith(" ") || (raw === "" && f.lines.length && f.lines[f.lines.length - 1].k !== "meta")) { f.lines.push({ k: "ctx", o: o++, n: n++, s: raw.slice(1) }); }
  }
  for (const file of files) {
    if (!file.path) file.path = file.oldPath || "";
    while (file.lines.length && file.lines[file.lines.length - 1].k === "ctx" && file.lines[file.lines.length - 1].s === "") file.lines.pop();
    markIntraLine(file.lines);
  }
  return files;
}

/** Pair runs of deleted/added lines and highlight the differing middle part (common prefix/suffix stripped). */
function markIntraLine(lines) {
  for (let i = 0; i < lines.length;) {
    if (lines[i].k !== "del") { i++; continue; }
    let j = i; while (j < lines.length && lines[j].k === "del") j++;
    let k = j; while (k < lines.length && lines[k].k === "add") k++;
    const nd = j - i, na = k - j;
    if (na && nd && Math.abs(na - nd) <= 2) {
      for (let p = 0; p < Math.min(nd, na); p++) {
        const a = lines[i + p], b = lines[j + p];
        if (a.s.length > 400 || b.s.length > 400) continue;
        let pre = 0; while (pre < a.s.length && pre < b.s.length && a.s[pre] === b.s[pre]) pre++;
        let suf = 0; while (suf < a.s.length - pre && suf < b.s.length - pre && a.s[a.s.length - 1 - suf] === b.s[b.s.length - 1 - suf]) suf++;
        if (pre + suf === 0) continue;
        a.x = [pre, a.s.length - suf]; b.x = [pre, b.s.length - suf];
      }
    }
    i = Math.max(k, i + 1);
  }
}

function codeHtml(l) {
  if (!l.x || l.x[0] >= l.x[1]) return esc(l.s);
  const cls = l.k === "add" ? "x-add" : "x-del";
  return esc(l.s.slice(0, l.x[0])) + `<span class="${cls}">${esc(l.s.slice(l.x[0], l.x[1]))}</span>` + esc(l.s.slice(l.x[1]));
}
function lineHtml(l) {
  if (l.k === "hunk") return `<div class="dl hunk"><span class="n"></span><span class="n"></span><span class="m"></span><span>${esc(l.s)}</span></div>`;
  if (l.k === "meta") return `<div class="dl meta"><span class="n"></span><span class="n"></span><span class="m"></span><span>${esc(l.s)}</span></div>`;
  const m = l.k === "add" ? "+" : l.k === "del" ? "-" : " ";
  return `<div class="dl ${l.k}"><span class="n">${l.o ?? ""}</span><span class="n">${l.n ?? ""}</span><span class="m">${m}</span><span>${codeHtml(l)}</span></div>`;
}
export function renderFiles(files, { headers = true, maxLines = 6000 } = {}) {
  let budget = maxLines;
  return files.map((f, i) => {
    const lines = f.lines.slice(0, Math.max(0, budget));
    budget -= lines.length;
    const cut = lines.length < f.lines.length;
    const rename = f.oldPath && f.oldPath !== f.path ? `${esc(f.oldPath)} → ` : "";
    return `<div class="dfile" id="dfile-${i}" data-key="df-${i}-${esc(f.path)}">${headers ? `<div class="dfile-head">${icon("file")}<span class="fp" title="${esc(f.path)}">${rename}${esc(f.path)}</span><span class="grow"></span><span class="num-add">+${f.add}</span><span class="num-del">-${f.del}</span></div>` : ""}
      <div class="diff-wrap"><div class="diff">${lines.map(lineHtml).join("")}</div></div>${cut ? `<div class="diff-note warn">${icon("warning")}${esc(t("diff.cut"))}</div>` : ""}</div>`;
  }).join("");
}

// ---------- working-tree diff tab ----------
const isImg = (p) => /\.png$/i.test(p);
const changeOf = (path) => app.state.local.changes.find((c) => c.path === path);
const sig = (c) => (c ? `${c.x}${c.y}${c.staged}${c.unstaged}` : "gone");

function load(tab) {
  tab.err = null;
  tab.loading = true;
  tab.sig = sig(changeOf(tab.params.path));
  tab.ver = app.state.version;
  const path = tab.params.path;
  app.api.get("/api/diff", { path, staged: tab.params.staged ? 1 : 0 })
    .then((d) => { tab.data = d; })
    .catch((e) => { tab.err = e.message || String(e); })
    .finally(() => { tab.loading = false; tab._last = null; requestRender(); });
  if (isImg(path)) loadImages(tab);
}

function loadImages(tab) {
  const c = changeOf(tab.params.path);
  const kind = c ? c.kind : "modified";
  const v = app.state.version;
  const oldPath = (c && c.origPath) || tab.params.path;
  loadImagePair(tab,
    kind === "untracked" || (kind === "added" && tab.params.staged) ? null : app.api.rawUrl(oldPath, tab.params.staged ? "head" : "index", v),
    kind === "deleted" ? null : app.api.rawUrl(tab.params.path, tab.params.staged ? "index" : "work", v),
    tab.params.staged ? "head" : "index", tab.params.staged ? "index" : "work");
}
/** Load an old/new PNG pair into tab.img (sizes, changed-pixel count) for imageDiff(); either URL may be null (added / deleted). */
export function loadImagePair(tab, oldUrl, newUrl, oldRef, newRef) {
  tab.img = { old: oldUrl, new: newUrl, oldRef, newRef, w: 0, h: 0, changed: null };
  tab.view = tab.view || { mode: "side", zoom: 0, pos: 50 };
  const imgs = {};
  const done = () => {
    const a = imgs.old, b = imgs.new;
    const ref = b || a;
    if (!ref) return;
    tab.img.w = ref.naturalWidth; tab.img.h = ref.naturalHeight;
    tab.img.oldSize = a ? `${a.naturalWidth}×${a.naturalHeight}` : null;
    tab.img.newSize = b ? `${b.naturalWidth}×${b.naturalHeight}` : null;
    if (!tab.view.zoom) tab.view.zoom = Math.max(1, Math.min(32, Math.floor(256 / Math.max(ref.naturalWidth, ref.naturalHeight))));
    if (a && b && a.naturalWidth === b.naturalWidth && a.naturalHeight === b.naturalHeight && a.naturalWidth * a.naturalHeight <= 1 << 20) {
      try {
        const px = (im) => { const cv = document.createElement("canvas"); cv.width = im.naturalWidth; cv.height = im.naturalHeight; const cx = cv.getContext("2d"); cx.drawImage(im, 0, 0); return cx.getImageData(0, 0, cv.width, cv.height).data; };
        const da = px(a), db = px(b); let n = 0;
        for (let i = 0; i < da.length; i += 4) if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2] || da[i + 3] !== db[i + 3]) n++;
        tab.img.changed = n;
      } catch { tab.img.changed = null; }
    }
    tab._last = null; requestRender();
  };
  let pending = 0;
  for (const side of ["old", "new"]) {
    const url = tab.img[side];
    if (!url) continue;
    pending++;
    const im = new Image();
    im.onload = () => { imgs[side] = im; if (--pending === 0) done(); };
    im.onerror = () => { tab.img[side + "Err"] = true; if (--pending === 0) done(); };
    im.src = url;
  }
}

export function imageDiff(tab) {
  const I = tab.img, V = tab.view;
  if (!I) return "";
  const z = V.zoom || 8;
  const W = (I.w || 16) * z, H = (I.h || 16) * z;
  const img = (url, cls = "", style = "") => `<img class="px-img ${cls}" src="${esc(url)}" alt="" style="width:${W}px;height:${H}px;${style}" draggable="false">`;
  const side = (label, url, err) => `<figure class="idiff-side"><figcaption>${esc(label)}</figcaption><div class="checker idiff-box" style="width:${W}px;height:${H}px">${url && !err ? img(url) : `<span class="faint">${esc(t("diff.img.none"))}</span>`}</div></figure>`;
  const both = I.old && I.new;
  const modes = both ? `<div class="seg">${["side", "swipe", "onion"].map((m) => `<button class="${V.mode === m ? "on" : ""}" data-action="idiff-mode" data-id="${m}">${icon(m === "side" ? "split" : m === "swipe" ? "swipe" : "onion")}${esc(t("diff.img." + m))}</button>`).join("")}</div>` : "";
  let body;
  if (!both || V.mode === "side") body = `<div class="idiff-row">${I.old !== null ? side(t("diff.img." + I.oldRef), I.old, I.oldErr) : ""}${I.new !== null ? side(t("diff.img." + I.newRef), I.new, I.newErr) : ""}</div>`;
  else if (V.mode === "swipe") body = `<div class="idiff-stack checker" style="width:${W}px;height:${H}px">${img(I.old)}${img(I.new, "top", `clip-path:inset(0 0 0 ${V.pos}%)`)}<span class="swipe-line" style="left:${V.pos}%"></span></div>
      <input type="range" min="0" max="100" value="${V.pos}" data-input="idiff-pos" class="idiff-range" style="width:${W}px" aria-label="${esc(t("diff.img.swipe"))}"><div class="idiff-legend" style="width:${W}px"><span>${esc(t("diff.img." + I.oldRef))}</span><span>${esc(t("diff.img." + I.newRef))}</span></div>`;
  else body = `<div class="idiff-stack checker" style="width:${W}px;height:${H}px">${img(I.old)}${img(I.new, "top", `opacity:${V.pos / 100}`)}</div>
      <input type="range" min="0" max="100" value="${V.pos}" data-input="idiff-pos" class="idiff-range" style="width:${W}px" aria-label="${esc(t("diff.img.onion"))}"><div class="idiff-legend" style="width:${W}px"><span>${esc(t("diff.img." + I.oldRef))}</span><span>${esc(t("diff.img." + I.newRef))}</span></div>`;
  const info = [I.oldSize && I.newSize && I.oldSize !== I.newSize ? t("diff.img.resized", { from: I.oldSize, to: I.newSize }) : I.newSize || I.oldSize || "",
    I.changed != null ? t("diff.img.changedPx", { n: I.changed }) : ""].filter(Boolean).join(" · ");
  return `<div class="idiff"><div class="idiff-tools">${modes}<div class="seg">${[1, 2, 4, 8, 16, 32].map((n) => `<button class="${z === n ? "on" : ""}" data-action="idiff-zoom" data-id="${n}">${n}×</button>`).join("")}</div><span class="faint">${esc(info)}</span></div>${body}</div>`;
}

registerKind("diff", {
  icon: (tab) => (isImg(tab.params.path) ? "texture" : "diff"),
  iconCls: (tab) => { const c = changeOf(tab.params.path); return c ? (c.kind === "added" || c.kind === "untracked" ? "c-green" : c.kind === "deleted" ? "c-orange" : "c-orange") : ""; },
  title: (tab) => basename(tab.params.path),
  desc: (tab) => t(tab.params.staged ? "diff.descStaged" : "diff.descWork"),
  tooltip: (tab) => `${tab.params.path} · ${t(tab.params.staged ? "diff.descStaged" : "diff.descWork")}`,
  crumbs: (tab) => [...dirname(tab.params.path).split("/").filter(Boolean).slice(-3), basename(tab.params.path)],
  load,
  onSnapshot(tab) { const s = sig(changeOf(tab.params.path)); if (s !== tab.sig) load(tab); },
  dispose() {},
  render(tab) {
    const p = tab.params;
    const c = changeOf(p.path);
    const L = c ? KIND_LETTER[c.kind] : "";
    const stillThere = c && (p.staged ? c.staged : c.unstaged);
    const act = !stillThere ? "" : p.staged ? `<button class="btn secondary sm" data-action="diff-unstage" data-path="${esc(p.path)}">${icon("minus")}${esc(t("scm.unstage"))}</button>`
      : `<button class="btn secondary sm" data-action="diff-stage" data-path="${esc(p.path)}">${icon("plus")}${esc(t("scm.stage"))}</button>`;
    const head = `<div class="doc-head">${L ? `<span class="git-letter git-${L}" title="${esc(kindLabel(c.kind))}">${L}</span>` : ""}<span class="dh-path" title="${esc(p.path)}">${c && c.origPath ? esc(c.origPath) + " → " : ""}${esc(p.path)}</span>
      <span class="badge plain">${esc(t(p.staged ? "diff.descStaged" : "diff.descWork"))}</span>${c && c.modules.length ? c.modules.map((m) => `<span class="chip mod" data-action="open-module" data-id="${esc(m)}">${esc(app.mod(m)?.name || m)}</span>`).join("") : ""}
      <span class="grow"></span>${act}<button class="icon-btn" data-action="diff-reload" data-id="${esc(tab.id)}" title="${esc(t("common.refresh"))}">${icon("refresh")}</button></div>`;
    if (!stillThere && !tab.loading) return `<div class="doc">${head}<div class="diff-note">${icon("pass")}${esc(t("diff.noLonger"))}</div></div>`;
    if (tab.err) return `<div class="doc">${head}<div class="diff-note warn">${icon("warning")}${esc(t("common.loadFailed", { error: tab.err }))}</div></div>`;
    if (isImg(p.path)) return `<div class="doc">${head}${imageDiff(tab)}</div>`;
    const d = tab.data;
    if (!d) return `<div class="doc">${head}<div class="diff-note">${esc(t("common.loading"))}</div></div>`;
    if (d.binary) return `<div class="doc">${head}<div class="diff-note">${icon("info")}${esc(t("diff.binary"))}</div></div>`;
    const files = parseDiff(d.diff);
    const empty = !files.length || files.every((f) => !f.lines.some((l) => l.k !== "meta"));
    return `<div class="doc">${head}${d.truncated ? `<div class="diff-note warn">${icon("warning")}${esc(t("diff.truncated"))}</div>` : ""}
      ${empty ? `<div class="diff-note">${icon("info")}${esc(files.some((f) => f.lines.some((l) => /^rename/.test(l.s))) ? t("diff.renameOnly") : t("diff.empty"))}</div>` : ""}
      ${renderFiles(files, { headers: false })}</div>`;
  },
});

registerActions({
  "diff-stage": (el) => runOp("stage", "/api/stage", { paths: [el.dataset.path] }, t("scm.op.stage", { file: basename(el.dataset.path) })),
  "diff-unstage": (el) => runOp("unstage", "/api/unstage", { paths: [el.dataset.path] }, t("scm.op.unstage", { file: basename(el.dataset.path) })),
  "diff-reload": (el) => { const tb = app.ui.tabs.find((x) => x.id === el.dataset.id); if (tb) reloadTab(tb); },
  "idiff-mode": (el) => { const tb = app.ui.tabs.find((x) => x.id === app.ui.active); if (tb && tb.view) { tb.view.mode = el.dataset.id; tb.view.pos = 50; requestRender(); } },
  "idiff-zoom": (el) => { const tb = app.ui.tabs.find((x) => x.id === app.ui.active); if (tb && tb.view) { tb.view.zoom = +el.dataset.id; requestRender(); } },
  "idiff-pos": (el) => {
    const tb = app.ui.tabs.find((x) => x.id === app.ui.active); if (!tb || !tb.view) return;
    tb.view.pos = +el.value;
    const stack = el.parentElement.querySelector(".idiff-stack");
    const top = stack && stack.querySelector(".top"), line = stack && stack.querySelector(".swipe-line");
    if (top) { if (tb.view.mode === "swipe") top.style.clipPath = `inset(0 0 0 ${tb.view.pos}%)`; else top.style.opacity = tb.view.pos / 100; }
    if (line) line.style.left = tb.view.pos + "%";
  },
});
export { th };

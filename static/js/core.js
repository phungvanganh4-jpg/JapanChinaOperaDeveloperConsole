// Render scheduling, delegated actions, toasts, context menus and modal dialogs.
import { morph } from "./morph.js";
import { app, applyFlashes, upsertOp, log } from "./store.js";
import { icon } from "./icons.js";
import { esc, rel } from "./util.js";
import { t } from "./t.js";

// ---------- regions ----------
const regions = [];
let raf = 0;
const afterRender = [];
export function addRegion(r) { regions.push({ last: null, ...r }); }
export function onAfterRender(fn) { afterRender.push(fn); }
export function requestRender() {
  if (raf) return;
  raf = requestAnimationFrame(renderNow);
}
export function renderNow() {
  raf = 0;
  if (!app.state) return;
  for (const r of regions) {
    let html;
    try { html = r.html(); } catch (e) { console.error("render failed:", r.name, e); continue; }
    if (html !== r.last) {
      const el = typeof r.el === "function" ? r.el() : r.el;
      if (el) morph(el, html);
      r.last = html;
    }
  }
  for (const fn of afterRender) { try { fn(); } catch (e) { console.error(e); } }
  if (app.pendingFlashes && app.pendingFlashes.size) { const f = app.pendingFlashes; app.pendingFlashes = null; applyFlashes(f); }
}
/** Refresh every relative timestamp in place (called by the 1 s ticker). */
export function tickRelTimes() {
  const now = Date.now();
  document.querySelectorAll("[data-rel]").forEach((el) => {
    const t = (el.getAttribute("data-rel-prefix") || "") + rel(el.getAttribute("data-rel"), now);
    if (el.textContent !== t) el.textContent = t;
  });
}

// ---------- delegated actions ----------
export const actions = {};
export function registerActions(map) { Object.assign(actions, map); }
/** Busy state for a clicked button: disabled, spinner, 处理中… (+elapsed after 3 s), width kept, untouched by re-renders. */
export function busyButton(el) {
  if (!el || el.tagName !== "BUTTON" || el.classList.contains("is-busy")) return () => {};
  const w = el.getBoundingClientRect().width, html = el.innerHTML, start = Date.now();
  el.setAttribute("data-preserve", ""); el.disabled = true; el.classList.add("is-busy"); el.style.minWidth = w + "px";
  const paint = () => { const sec = Math.floor((Date.now() - start) / 1000); el.innerHTML = icon("sync", "spin") + esc(sec >= 3 ? t("common.busyElapsed", { s: sec }) : t("common.busy")); };
  paint();
  const timer = setInterval(paint, 1000);
  return () => { clearInterval(timer); el.innerHTML = html; el.disabled = false; el.classList.remove("is-busy"); el.style.minWidth = ""; el.removeAttribute("data-preserve"); };
}
function run(name, el, ev) {
  const fn = actions[name];
  if (!fn) { console.warn("no action", name); return; }
  if (el && el.classList && el.classList.contains("is-busy")) return;
  try {
    const r = fn(el, ev);
    if (r && r.then) { const done = busyButton(el); r.then(done, done); }
    if (r && r.catch) r.catch((e) => { console.error(e); toast("error", t("common.opFailed"), String(e.message || e), 0); }); }
  catch (e) { console.error(e); toast("error", t("common.opFailed"), String(e.message || e)); }
}
document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-action]");
  if (!el || el.disabled || el.getAttribute("aria-disabled") === "true") return;
  if (el.tagName === "A" && el.getAttribute("href") && !el.dataset.action) return;
  run(el.dataset.action, el, ev);
});
document.addEventListener("dblclick", (ev) => { const el = ev.target.closest("[data-dbl]"); if (el) run(el.dataset.dbl, el, ev); });
document.addEventListener("auxclick", (ev) => { if (ev.button !== 1) return; const el = ev.target.closest("[data-mid]"); if (el) { ev.preventDefault(); run(el.dataset.mid, el, ev); } });
document.addEventListener("contextmenu", (ev) => { const el = ev.target.closest("[data-ctx]"); if (el) { ev.preventDefault(); run(el.dataset.ctx, el, ev); } });
document.addEventListener("input", (ev) => { const el = ev.target.closest("[data-input]"); if (el) run(el.dataset.input, el, ev); });
document.addEventListener("change", (ev) => { const el = ev.target.closest("[data-change]"); if (el) run(el.dataset.change, el, ev); });
document.addEventListener("keydown", (ev) => {
  const t = ev.target;
  if ((ev.key === "Enter" || ev.key === " ") && t.matches && t.matches("[data-action]:not(button):not(input):not(textarea):not(select):not(a)")) {
    ev.preventDefault(); run(t.dataset.action, t, ev);
  }
  if (t.matches && t.matches("[data-keydown]")) run(t.dataset.keydown, t, ev);
});

// ---------- toasts ----------
export function toast(kind, msg, detail = "", ms, opts = {}) {
  const root = document.getElementById("toasts");
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  const ic = { ok: "pass", error: "error", info: "info", warn: "warning" }[kind] || "info";
  el.innerHTML = `${icon(ic, "lead")}<div class="tmsg">${esc(msg)}${detail ? `<small>${esc(detail)}</small>` : ""}</div><button class="icon-btn" aria-label="${esc(t("common.closeToast"))}">${icon("close")}</button>`;
  el.querySelector("button").onclick = () => el.remove();
  if (opts.retry) {
    const b = document.createElement("button"); b.className = "btn secondary sm"; b.textContent = t("common.retry");
    b.onclick = () => { el.remove(); opts.retry(); };
    el.querySelector(".tmsg").appendChild(document.createElement("div")).appendChild(b);
  }
  root.appendChild(el);
  while (root.children.length > 5) root.firstChild.remove();
  if (ms !== 0) setTimeout(() => el.remove(), ms || 5000);
}

/** Run a POST op and surface the OpResult: toast + git ops panel entry (even if the SSE `op` event never arrives). */
let pendingSeq = 0;
export async function runOp(kind, path, body, title, opts = {}) {
  const pid = ++pendingSeq;
  app.pending.set(pid, { title: title || kind, start: Date.now() }); requestRender();
  let res;
  try { res = await app.api.post(path, body); }
  catch (e) { res = { ok: false, opId: "", message: t("common.backendUnreachable"), output: String(e) }; }
  finally { app.pending.delete(pid); requestRender(); }
  if (res && res.opId) upsertOp({ id: res.opId, kind, status: res.ok ? "ok" : "error", title: title || res.message, output: res.output || res.message });
  else if (res && !res.ok) upsertOp({ id: `local-${Date.now()}`, kind, status: "error", title: title || kind, output: res.message + (res.output ? "\n" + res.output : "") });
  if (res && res.ok) {
    if (!opts.quiet) toast("ok", res.message || t("common.done"));
    if (body && body.moduleId && body.taskId) app.pendingFlashes = new Set([...(app.pendingFlashes || []), `task:${body.moduleId}/${body.taskId}`]);
  } else {
    const msg = (res && res.message) || (res && res.error ? t("common.ghFailed", { reason: res.error }) : t("common.opFailed"));
    const detail = (res && (res.hint || res.error)) || (res && res.output || "").split("\n").slice(-2).join(" ");
    toast("error", msg, detail, 0, { retry: () => runOp(kind, path, body, title, opts) });
    log("error", "op", t("common.opFailedLog", { title: title || kind, message: res && res.message }));
  }
  requestRender();
  return res;
}

// ---------- overlays ----------
let overlayClose = null;
export function closeOverlay() { if (overlayClose) { const f = overlayClose; overlayClose = null; f(); } }
export function openOverlay(build) {
  closeOverlay();
  const root = document.getElementById("overlay-root");
  const prevFocus = document.activeElement;
  const wrap = document.createElement("div");
  root.appendChild(wrap);
  const close = () => { wrap.remove(); if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus(); };
  overlayClose = close;
  build(wrap, () => { if (overlayClose === close) overlayClose = null; close(); });
  return close;
}
export function openMenu(x, y, items) {
  openOverlay((wrap, close) => {
    wrap.className = "overlay";
    wrap.innerHTML = `<div class="menu" role="menu">${items.map((it, i) => it.sep ? "<hr>" :
      `<button role="menuitem" data-i="${i}" class="${it.danger ? "danger" : ""}" ${it.disabled ? "disabled style='opacity:.5'" : ""}>${it.icon ? icon(it.icon) : '<span style="width:16px"></span>'}<span>${esc(it.label)}</span>${it.kbd ? `<span class="mk">${esc(it.kbd)}</span>` : ""}</button>`).join("")}</div>`;
    const menu = wrap.querySelector(".menu");
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.min(x, innerWidth - r.width - 8) + "px";
    menu.style.top = Math.min(y, innerHeight - r.height - 8) + "px";
    wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
    menu.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-i]"); if (!b || b.disabled) return;
      close(); items[+b.dataset.i].run();
    });
    menu.addEventListener("keydown", (e) => {
      const bs = [...menu.querySelectorAll("button:not([disabled])")]; const i = bs.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
      if (e.key === "ArrowUp") { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
    });
    const first = menu.querySelector("button:not([disabled])"); if (first) first.focus();
  });
}
export function openDialog(html, mount) {
  return openOverlay((wrap, close) => {
    wrap.className = "modal-back";
    wrap.innerHTML = `<div class="dialog" role="dialog" aria-modal="true">${html}</div>`;
    wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
    mount(wrap.querySelector(".dialog"), close);
  });
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && overlayClose) { e.preventDefault(); closeOverlay(); } }, true);

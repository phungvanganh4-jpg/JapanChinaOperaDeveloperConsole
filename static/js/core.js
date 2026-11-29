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
  return () => {
    clearInterval(timer); el.innerHTML = html; el.disabled = false; el.classList.remove("is-busy"); el.style.minWidth = ""; el.removeAttribute("data-preserve");
    // the button was frozen while busy, so renders during the request skipped it: repaint everything from current state
    for (const r of regions) r.last = null;
    app.emit("rerender"); requestRender();
  };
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
document.addEventListener("dblclick", (ev) => {
  const el = ev.target.closest("[data-dbl]"); if (!el) return;
  const inner = ev.target.closest("button, a, input, select, textarea, [data-action]");
  if (inner && inner !== el && el.contains(inner) && inner.tagName !== "DIV") return; // a chip/button/chevron inside a row handles its own clicks
  run(el.dataset.dbl, el, ev);
});
document.addEventListener("auxclick", (ev) => { if (ev.button !== 1) return; const el = ev.target.closest("[data-mid]"); if (el) { ev.preventDefault(); run(el.dataset.mid, el, ev); } });
document.addEventListener("contextmenu", (ev) => { const el = ev.target.closest("[data-ctx]"); if (el) { ev.preventDefault(); run(el.dataset.ctx, el, ev); } });
document.addEventListener("input", (ev) => { const el = ev.target.closest("[data-input]"); if (el) run(el.dataset.input, el, ev); });
document.addEventListener("change", (ev) => { const el = ev.target.closest("[data-change]"); if (el) run(el.dataset.change, el, ev); });
// Lists in the side bar and panels share one keyboard model: ↑↓ Home End move, →/← expand/collapse, Shift+F10 menu.
// (The module tree has its own, richer handler in side-modules.js.)
document.addEventListener("keydown", (ev) => {
  const row = ev.target;
  if (!row.matches || !row.matches(".row[tabindex], .tree-row[tabindex]") || row.closest(".mod-tree")) return;
  const scope = row.closest(".sb-body, .pane-body, [role=tree], [role=list]") || document.body;
  const rows = [...scope.querySelectorAll(".row[tabindex], .tree-row[tabindex]")].filter((r) => r.offsetParent), i = rows.indexOf(row);
  const go = (r) => { if (r) { r.focus(); r.scrollIntoView({ block: "nearest" }); } };
  const exp = row.getAttribute("aria-expanded");
  if (ev.key === "ArrowDown") go(rows[i + 1]);
  else if (ev.key === "ArrowUp") go(rows[i - 1]);
  else if (ev.key === "Home") go(rows[0]);
  else if (ev.key === "End") go(rows[rows.length - 1]);
  else if (ev.key === "ArrowRight" && exp === "false") row.click();
  else if (ev.key === "ArrowLeft" && exp === "true") row.click();
  else if (ev.key === "ContextMenu" || (ev.key === "F10" && ev.shiftKey)) { const r = row.getBoundingClientRect(); row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 48, clientY: r.bottom })); }
  else return;
  ev.preventDefault();
});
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
  if (opts.retry || opts.action) {
    const a = opts.action || { label: t("common.retry"), run: opts.retry };
    const b = document.createElement("button"); b.className = "btn secondary sm"; b.textContent = a.label;
    b.onclick = () => { el.remove(); a.run(); };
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
/** Context / dropdown menu. items: {label, icon?, iconHtml?, kbd?, danger?, disabled?, checked?, run?, sub?: () => items} | {sep:true}.
 *  `sub` opens a cascading submenu on hover, → or Enter; ← / Esc goes back. */
export function openMenu(x, y, items) {
  openOverlay((wrap, close) => {
    wrap.className = "overlay";
    const build = (list, cls = "") => {
      const m = document.createElement("div");
      m.className = "menu " + cls; m.setAttribute("role", "menu");
      m.innerHTML = list.map((it, i) => it.sep ? "<hr>" :
        `<button role="menuitem" data-i="${i}" class="${it.danger ? "danger" : ""} ${it.checked ? "checked" : ""}" ${it.disabled ? "disabled" : ""} ${it.sub ? 'aria-haspopup="menu"' : ""}>${it.iconHtml ? `<span class="mi-ic">${it.iconHtml}</span>` : it.icon ? icon(it.icon) : '<span class="mi-ic"></span>'}<span class="ml">${esc(it.label)}</span>${it.checked ? `<span class="mk">${icon("check")}</span>` : it.sub ? `<span class="mk">${icon("chevR")}</span>` : it.kbd ? `<span class="mk">${esc(it.kbd)}</span>` : ""}</button>`).join("");
      wrap.appendChild(m);
      return m;
    };
    const place = (m, px, py, flipX) => {
      const r = m.getBoundingClientRect();
      let left = px; if (left + r.width > innerWidth - 8) left = flipX != null ? flipX - r.width : innerWidth - r.width - 8;
      m.style.left = Math.max(4, left) + "px"; m.style.top = Math.max(4, Math.min(py, innerHeight - r.height - 8)) + "px";
    };
    const menu = build(items); place(menu, x, y);
    let sub = null, subOwner = null;
    const closeSub = () => { if (sub) { sub.remove(); sub = null; if (subOwner) subOwner.setAttribute("aria-expanded", "false"); subOwner = null; } };
    const openSub = (btn, focus) => {
      if (subOwner === btn) { if (focus && sub) { const f = sub.querySelector("button:not([disabled])"); if (f) f.focus(); } return; }
      closeSub();
      const it = items[+btn.dataset.i]; const list = (it.sub() || []).filter(Boolean);
      sub = build(list, "sub"); subOwner = btn; btn.setAttribute("aria-expanded", "true");
      const r = btn.getBoundingClientRect(); place(sub, r.right - 2, r.top - 4, r.left + 2);
      wire(sub, list, true);
      if (focus) { const f = sub.querySelector("button:not([disabled])"); if (f) f.focus(); }
    };
    function wire(m, list, isSub) {
      m.addEventListener("click", (e) => {
        const b = e.target.closest("button[data-i]"); if (!b || b.disabled) return;
        const it = list[+b.dataset.i];
        if (it.sub) { openSub(b, true); return; }
        close(); if (it.run) it.run();
      });
      if (!isSub) m.addEventListener("mouseover", (e) => {
        const b = e.target.closest("button[data-i]"); if (!b) return;
        if (list[+b.dataset.i].sub && !b.disabled) openSub(b, false); else closeSub();
      });
      m.addEventListener("keydown", (e) => {
        const bs = [...m.querySelectorAll("button:not([disabled])")]; const i = bs.indexOf(document.activeElement);
        if (e.key === "ArrowDown") { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
        else if (e.key === "ArrowRight" && !isSub && i >= 0 && list[+bs[i].dataset.i].sub) { e.preventDefault(); openSub(bs[i], true); }
        else if ((e.key === "ArrowLeft" || e.key === "Escape") && isSub) { e.preventDefault(); e.stopPropagation(); const o = subOwner; closeSub(); if (o) o.focus(); }
      });
    }
    wire(menu, items, false);
    wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
    wrap.addEventListener("contextmenu", (e) => { if (e.target === wrap) { e.preventDefault(); close(); } });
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

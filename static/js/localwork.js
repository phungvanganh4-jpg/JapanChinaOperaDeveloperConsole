// v13 §13.2: agent-reported local work ("AI" items) shown as 需求 rows in the 模块 tree, in the module board,
// in its own drawer (stepper with 失败, facts, summary, previews + lightbox, links, history, 确认完成 / 退回修改 / 发布到 GitHub)
// and on the dashboard (待你决定, AI 正在做). Data: GET /api/local + SSE `local`. Read-mostly; actions can't be undone.
import { app } from "./store.js";
import { registerActions, requestRender, toast, openOverlay } from "./core.js";
import { morph } from "./morph.js";
import { icon } from "./icons.js";
import { esc, avatar, pname, relSpan, copyText } from "./util.js";
import { t } from "./t.js";
import { typeIcon } from "./tasktypes.js";
import { prioBadge, act, dialog, field, canWrite, closeTaskPanel } from "./taskflow.js";
import { openTab } from "./tabs.js";
export { setUpdate, onRestart, initUpdate } from "./update.js";
import { initUpdate } from "./update.js";

export const AI_MODULE = "_ai";
const OPEN = (it) => it.status !== "done";
let panelId = null;

// ---------- data ----------
export function setLocal(p) { app.local = p || null; requestRender(); renderPanel(); }
export function initV13() {
  app.api.get("/api/local").then(setLocal).catch(() => setLocal({ enabled: false, items: [], decisions: [] }));
  initUpdate();
}
export const localOn = () => !!(app.local && app.local.enabled);
const items = () => (localOn() ? app.local.items || [] : []);
export const localItem = (id) => items().find((x) => x.id === id) || null;
const isRealModule = (mid) => mid && mid !== AI_MODULE && !!app.mod(mid);
/** Rows under a real module (not attached to an existing requirement). Children are listed under their parent. */
export function moduleItems(mid) { return items().filter((x) => !x.attachTo && x.module === mid && isRealModule(mid)); }
/** The virtual 「AI 工作」 module: no module, `_ai`, or a module the state doesn't know. */
export function aiItems() { return items().filter((x) => !x.attachTo && !isRealModule(x.module)); }
export function attachedTo(mid, tid) { return items().filter((x) => x.attachTo === `${mid}/${tid}`); }
export const childrenOf = (it) => (it.children || []).map(localItem).filter(Boolean);
export const topLevel = (list) => list.filter((x) => !x.parent || !list.some((y) => y.id === x.parent));
/** 你交代的 first, then priority / title (same spirit as sortTasks). */
export function sortLocal(list) {
  const pr = (p) => (p ? ["P0", "P1", "P2", "P3"].indexOf(p) : 9);
  return [...list].sort((a, b) => (b.requestedBy === "user") - (a.requestedBy === "user") || pr(a.priority) - pr(b.priority) || String(a.title).localeCompare(String(b.title), "zh-CN"));
}
export const localSel = () => panelId;
export const isOpenItem = OPEN;

// ---------- small atoms (tree rows, cards, drawer) ----------
const ST_IC = { todo: ["circle", "st-claim"], doing: ["circle", "st-doing"], review: ["warning", "st-review"], done: ["check", "st-done"] };
export function statusMark(it) {
  if (it.status === "failed") return `<span class="lw-fail" title="${esc(t("lw.st.failed"))}">${esc(t("lw.st.failed"))}</span>`;
  const [ic, cls] = ST_IC[it.status] || ST_IC.todo;
  return `<span class="tst ${cls}" title="${esc(t("lw.st." + it.status))}">${icon(ic)}</span>`;
}
export const aiBadge = (it) => `<span class="lw-badge ${it.requestedBy === "user" ? "user" : ""}" title="${esc(t(it.requestedBy === "user" ? "lw.badge.userTip" : "lw.badge.aiTip"))}">${esc(t(it.requestedBy === "user" ? "lw.badge.user" : "lw.badge.ai"))}</span>`;
export const typeMark = (it) => (it.type ? typeIcon(it.type) : `<span class="ttype none">${icon("circle")}</span>`);
export const prioMark = (it) => (it.priority ? prioBadge(it.priority) : `<span class="prio none">P?</span>`);
/** Small AI status badge on a requirement row that has attached AI work. */
export function attachedBadge(mid, tid) {
  const list = attachedTo(mid, tid); if (!list.length) return "";
  const worst = ["failed", "review", "doing", "todo", "done"].find((st) => list.some((x) => x.status === st)) || "doing";
  return `<span class="lw-att st-${esc(worst)}" title="${esc(list.map((x) => `${x.title} · ${t("lw.st." + x.status)}`).join("\n"))}">AI·${esc(t("lw.st." + worst))}</span>`;
}

// ---------- drawer ----------
const STEPS = ["todo", "doing", "review", "done"];
function stepperOf(it) {
  const cur = it.status === "failed" ? 1 : Math.max(0, STEPS.indexOf(it.status));
  return `<div class="flow lg ${it.status === "failed" ? "failed" : ""}" role="img" aria-label="${esc(t("lw.st." + it.status))}">${STEPS.map((st, i) => {
    const failed = it.status === "failed" && i === cur, done = it.status === "done" ? i <= cur : i < cur;
    return `<span class="fs ${done ? "past" : i === cur ? "cur" : ""} ${failed ? "failed" : ""}"><i>${done ? icon("check") : failed ? icon("close") : i + 1}</i><b>${esc(failed ? t("lw.st.failed") : t("lw.st." + st))}</b></span>`;
  }).join(`<span class="fs-bar"></span>`)}</div>`;
}
const fact = (label, value) => (value ? `<div class="lw-fact"><span class="faint">${esc(label)}</span>${value}</div>` : "");
const copyable = (text) => `<button class="lw-copy mono" data-action="lw-copy" data-text="${esc(text)}" title="${esc(t("lw.copyTip"))}">${esc(text)}${icon("copy", "inline-ic")}</button>`;
function actionsOf(it) {
  const ids = `data-id="${esc(it.id)}"`;
  const steps = it.status === "review" ? `<div class="step-act"><div class="sa-row"><button class="btn block" data-action="lw-approve" ${ids}>${esc(t("tf.act.approve"))}</button></div><div class="faint">${esc(t("lw.ex.approve"))}</div></div>
    <div class="step-act"><div class="sa-row"><button class="btn block secondary" data-action="lw-reject" ${ids}>${esc(t("tf.act.reject"))}</button></div><div class="faint">${esc(t("tf.ex.reject"))}</div></div>` : "";
  const pub = it.issue ? `<div class="lw-published">${icon("issue", "inline-ic")}${esc(t("lw.published", { n: it.issue }))}</div>`
    : canWrite() ? `<div class="step-act"><div class="sa-row"><button class="btn secondary sm" data-action="lw-publish" ${ids}>${icon("github")}${esc(t("lw.act.publish"))}</button></div><div class="faint">${esc(t("lw.ex.publish"))}</div></div>`
    : `<div class="step-act"><div class="sa-row"><button class="btn secondary sm" data-action="tf-open-account">${icon("lock")}${esc(t("tf.guard.pick"))}</button></div><div class="faint">${esc(t("lw.ex.publish"))}</div></div>`;
  return `<div class="step-acts">${steps}${pub}</div>`;
}
function panelHtml(it) {
  const m = isRealModule(it.module) ? app.mod(it.module) : null;
  const who = it.agent ? `${avatar(it.agent)}<span>${esc(pname(it.agent))}</span>` : `<span class="faint">${esc(t("lw.noAgent"))}</span>`;
  const previews = it.previews > 0 && app.api.localPreviewUrl ? `<div class="lw-sec"><div class="lw-st">${esc(t("lw.previews"))}</div><div class="lw-thumbs">${Array.from({ length: it.previews }, (_, i) =>
    `<button class="lw-thumb" data-action="lw-preview" data-id="${esc(it.id)}" data-i="${i}" title="${esc(t("lw.enlarge"))}"><img src="${esc(app.api.localPreviewUrl(it.id, i))}" alt="" loading="lazy"></button>`).join("")}</div></div>` : "";
  const links = (it.links || []).length ? `<div class="lw-sec"><div class="lw-st">${esc(t("lw.links"))}</div>${it.links.map((l) => /^https?:\/\//i.test(l)
    ? `<a class="lw-link" href="${esc(l)}" target="_blank" rel="noopener">${icon("external", "inline-ic")}${esc(l)}</a>` : `<div>${copyable(l)}</div>`).join("")}</div>` : "";
  const hist = (it.history || []).slice().reverse().map((h) => `<div class="lw-h"><span class="lw-hst st-${esc(h.status || "")}">${esc(t("lw.st." + (h.status || "doing")))}</span>
    <div class="lw-hb">${h.summary ? `<div>${esc(h.summary)}</div>` : ""}<div class="faint">${esc([h.by ? pname(h.by) : "", h.agent ? pname(h.agent) : ""].filter(Boolean).join(" · "))} ${relSpan(h.ts, "", "")}</div></div></div>`).join("");
  return `<div class="tf-head">
    <div class="tf-top">${typeMark(it)}${prioMark(it)}<span class="badge st-${esc(it.status === "failed" ? "blocked" : it.status)}">${esc(t("lw.st." + it.status))}</span>${aiBadge(it)}<span class="grow"></span>
      <button class="icon-btn tf-x" data-action="tf-close" title="${esc(t("common.tab.close"))}">${icon("close")}</button></div>
    <h2>${esc(it.title)}</h2>
    <div class="tf-meta">${m ? `<span class="chip mod" data-action="open-module" data-id="${esc(m.id)}">${esc(m.name)}</span>` : `<span class="chip">${esc(t("lw.aiModule"))}</span>`}
      <span class="tf-claim">${who}</span>${it.owner ? `<span class="faint">${esc(t("lw.owner"))} ${esc(pname(it.owner))}</span>` : ""}${it.lane ? `<span class="faint">${esc(t("lw.lane"))} ${esc(it.lane)}</span>` : ""}
      ${it.parent && localItem(it.parent) ? `<a href="#" data-action="lw-open" data-id="${esc(it.parent)}">${icon("chevU", "inline-ic")}${esc(localItem(it.parent).title)}</a>` : ""}</div>
    ${stepperOf(it)}
    ${fact(t("lw.branch"), it.branch ? copyable(it.branch) : "")}${fact(t("lw.worktree"), it.worktree ? copyable(it.worktree) : "")}
    ${it.summary ? `<div class="lw-summary">${esc(it.summary)}</div>` : ""}
    ${childrenOf(it).length ? `<div class="lw-sec"><div class="lw-st">${esc(t("lw.children", { n: childrenOf(it).length }))}</div>${childrenOf(it).map((c) => `<div class="lw-child" data-action="lw-open" data-id="${esc(c.id)}" tabindex="0">${statusMark(c)}<span>${esc(c.title)}</span></div>`).join("")}</div>` : ""}
    ${previews}${links}${actionsOf(it)}</div>
    <div class="tf-disc-title">${icon("clock")}${esc(t("lw.history"))}</div><div class="tf-thread lw-history">${hist || `<div class="faint tf-empty">—</div>`}</div>`;
}
function renderPanel() {
  const el = document.getElementById("tf-drawer");
  const panel = el && !el.hidden && el.querySelector(".lw-panel");
  if (!panel || !panelId) return;
  const it = localItem(panelId);
  if (!it) { morph(panel, `<div class="tf-head"><div class="empty">${esc(t("lw.gone"))}</div><button class="icon-btn tf-x" data-action="tf-close">${icon("close")}</button></div>`); return; }
  morph(panel, panelHtml(it));
}
/** Same logic as requirements: the module tab (when the item has a real module) and the drawer open together. */
export function openLocalPanel(id) {
  const it = localItem(id); if (!it) return;
  closeTaskPanel();
  if (isRealModule(it.module)) openTab({ id: "module:" + it.module, kind: "module", params: { id: it.module } }, { preview: true });
  let el = document.getElementById("tf-drawer");
  if (!el) { el = document.createElement("div"); el.id = "tf-drawer"; document.body.appendChild(el); }
  panelId = id;
  el.innerHTML = `<aside class="tf-panel lw-panel" role="complementary" aria-label="${esc(t("lw.panel"))}"></aside>`;
  el.hidden = false;
  renderPanel(); requestRender();
}
// the shared drawer was taken over or closed → forget our selection
new MutationObserver(() => { const el = document.getElementById("tf-drawer"); if (panelId && (!el || el.hidden || !el.querySelector(".lw-panel"))) { panelId = null; requestRender(); } })
  .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.defaultPrevented && panelId && !document.querySelector("#overlay-root > *")) closeTaskPanel(); });

function lightbox(id, start) {
  const it = localItem(id); if (!it || !it.previews) return;
  let i = start;
  openOverlay((wrap, close) => {
    wrap.className = "modal-back lw-lightbox";
    const paint = () => { wrap.innerHTML = `<figure><img src="${esc(app.api.localPreviewUrl(id, i))}" alt=""><figcaption>${esc(it.title)} · ${i + 1}/${it.previews}</figcaption></figure>
      ${it.previews > 1 ? `<button class="lw-nav prev" aria-label="prev">${icon("chevR")}</button><button class="lw-nav next" aria-label="next">${icon("chevR")}</button>` : ""}<button class="icon-btn lw-lb-x" aria-label="close">${icon("close")}</button>`; };
    paint();
    const go = (d) => { i = (i + d + it.previews) % it.previews; paint(); };
    wrap.addEventListener("click", (e) => { if (e.target.closest(".prev")) go(-1); else if (e.target.closest(".next")) go(1); else if (!e.target.closest("img")) close(); });
    wrap.tabIndex = -1; wrap.focus();
    wrap.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); });
  });
}

// ---------- dashboard cards ----------
export function decisionsCard() {
  const ds = localOn() ? app.local.decisions || [] : [];
  if (!ds.length) return "";
  return `<section class="card lw-decide"><div class="card-head"><h2>${esc(t("lw.dash.decide"))}</h2><span class="count">${ds.length}</span><span class="faint">${esc(t("lw.dash.decideSub"))}</span></div>
    ${ds.map((d) => `<div class="lw-q" data-key="dq-${esc(d.id)}"><div class="lw-qt">${esc(d.question)}</div><div class="lw-opts">${(d.options || []).map((o) =>
      `<span class="lw-opt ${o === d.recommended ? "rec" : ""}">${o === d.recommended ? `<b>${esc(t("lw.dash.recommended"))}</b>` : ""}${esc(o)}</span>`).join("")}
      ${d.link ? `<a href="${esc(d.link)}" target="_blank" rel="noopener" class="lw-qlink">${icon("external", "inline-ic")}${esc(t("lw.dash.link"))}</a>` : ""}</div></div>`).join("")}</section>`;
}
export function aiDoingCard() {
  if (!localOn()) return "";
  const all = items(), doing = sortLocal(all.filter((x) => x.status === "doing")), review = all.filter((x) => x.status === "review").length;
  const fails = all.filter((x) => x.status === "failed").sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 3);
  const row = (x) => `<div class="lw-drow" data-key="ld-${esc(x.id)}" data-action="lw-open" data-id="${esc(x.id)}" tabindex="0" title="${esc(x.summary || x.title)}">${statusMark(x)}${aiBadge(x)}<span class="lw-dt">${esc(x.title)}</span>
    <span class="faint">${esc(isRealModule(x.module) ? app.mod(x.module).name : t("lw.aiModule"))}</span>${x.agent ? avatar(x.agent, "xs") : ""}${relSpan(x.updatedAt, "", "faint")}</div>`;
  return `<section class="card lw-doing"><div class="card-head"><h2>${esc(t("lw.dash.doing"))}</h2><span class="faint">${esc(t("lw.dash.doingN", { n: doing.length, r: review }))}</span></div>
    ${doing.length ? doing.slice(0, 8).map(row).join("") : `<div class="faint">${esc(t("lw.dash.none"))}</div>`}
    ${fails.length ? `<div class="lw-fails"><div class="lw-st">${esc(t("lw.dash.failures"))}</div>${fails.map(row).join("")}</div>` : ""}</section>`;
}

// ---------- actions (not undoable: Ctrl+Z says so) ----------
const noUndo = (it, label) => ({ what: `${label} · ${it.title}`, inv: null });
registerActions({
  "lw-open": (el, ev) => { if (ev) ev.preventDefault(); openLocalPanel(el.dataset.id); },
  "lw-copy": (el) => { copyText(el.dataset.text); toast("ok", t("lw.copied"), el.dataset.text, 2500); },
  "lw-preview": (el) => lightbox(el.dataset.id, +el.dataset.i || 0),
  "lw-approve": (el) => { const it = localItem(el.dataset.id); if (it) return act("/api/local/approve", { id: it.id }, t("lw.op.approve", { title: it.title }), () => t("lw.toast.approved"), noUndo(it, t("tf.act.approve"))); },
  "lw-reject": (el) => {
    const it = localItem(el.dataset.id); if (!it) return;
    dialog(t("tf.act.reject"), it.title, field(t("tf.dlg.reason"), `<textarea class="textarea" name="reason" rows="3" autofocus placeholder="${esc(t("tf.dlg.reasonPh"))}"></textarea>`), t("tf.act.reject"),
      (dlg) => act("/api/local/reject", { id: it.id, reason: dlg.querySelector('[name="reason"]').value.trim() }, t("lw.op.reject", { title: it.title }), () => t("lw.toast.rejected"), noUndo(it, t("tf.act.reject"))),
      { danger: true, validate: (dlg) => dlg.querySelector('[name="reason"]').value.trim().length > 0 });
  },
  "lw-publish": (el) => {
    const it = localItem(el.dataset.id); if (!it) return;
    const pre = isRealModule(it.module) ? it.module : null;
    const opts = app.state.groups.map((g) => `<optgroup label="${esc(g.name)}">${g.moduleIds.map((id) => app.mod(id)).filter(Boolean).map((m) => `<option value="${esc(m.id)}" ${m.id === pre ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</optgroup>`).join("");
    dialog(t("lw.act.publish"), it.title, `<div class="note">${esc(t("lw.dlg.publishNote"))}</div>` + field(t("lw.dlg.module"), `<select class="select" name="mod" autofocus>${pre ? "" : `<option value="" selected disabled>${esc(t("tf.dlg.pickModule"))}</option>`}${opts}</select>`), t("lw.act.publish"),
      (dlg) => act("/api/local/publish", { id: it.id, moduleId: dlg.querySelector('[name="mod"]').value }, t("lw.op.publish", { title: it.title }), () => t("lw.toast.published"), noUndo(it, t("lw.act.publish"))),
      { validate: (dlg) => { const v = dlg.querySelector('[name="mod"]').value; return !!v && v !== AI_MODULE && canWrite(); } });
  },
});

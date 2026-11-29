// Task workflow (contract v4, simplified per user feedback): 待认领 -> 进行中 -> 待人工确认 -> 已完成.
// The drawer shows only the actions valid for the current step and for me, each with a one-line explanation;
// 讨论 is its own section; 改分类/紧急度 and 编辑计划 live in 更多. Agents are driven by people themselves:
// 「复制任务说明」 copies a brief (GET /api/task/brief) to paste into your own agent.
import { app } from "./store.js";
import { registerActions, requestRender, runOp, openDialog, openMenu, toast, busyButton } from "./core.js";
import { morph } from "./morph.js";
import { icon } from "./icons.js";
import { esc, avatar, pname, relSpan, abs } from "./util.js";
import { t, th } from "./t.js";
import { openAccount } from "./account.js";
import { typeIcon } from "./tasktypes.js";
import { reviewBlock } from "./review.js";
import { openTab } from "./tabs.js";

export const TYPES = ["feature", "bug", "optimize", "texture", "model", "copy", "audio", "balance", "gameplay", "infra"];
export const PRIOS = ["P0", "P1", "P2", "P3"];
export const prioRank = (p) => (p ? PRIOS.indexOf(p) : 9);
const TYPE_ORDER = ["feature", "bug", "optimize", "gameplay", "texture", "model", "audio", "copy", "balance", "infra"];
/** v10 order: priority P0..P3 (none last), then type, then title. */
export function sortTasks(list, get = (x) => x) {
  const tr = (ty) => { const i = TYPE_ORDER.indexOf(ty); return i < 0 ? 99 : i; };
  return [...list].sort((a, b) => { const x = get(a), y = get(b); return prioRank(x.priority) - prioRank(y.priority) || tr(x.type) - tr(y.type) || String(x.title).localeCompare(String(y.title), "zh-CN"); });
}
const slotIds = (m, tk) => `data-mod="${esc(m.id)}" data-task="${esc(tk.id)}"`;
/** Clickable type slot on task rows/cards: the colored icon, or a dashed 「未分类」 placeholder. */
export const typeSlot = (m, tk) => `<button class="slot type-slot" data-action="tf-pick-type" ${slotIds(m, tk)} title="${esc(tk.type ? t("tf.type." + tk.type) : t("tf.untyped"))}">${tk.type ? typeIcon(tk.type) : `<span class="ttype none">${icon("circle")}</span>`}</button>`;
/** Clickable priority slot: the P0..P3 pill, or a gray 「P?」. */
export const prioSlot = (m, tk) => `<button class="slot prio-slot" data-action="tf-pick-prio" ${slotIds(m, tk)} title="${esc(tk.priority ? t("tf.prio." + tk.priority) : t("tf.noPrio"))}">${tk.priority ? prioBadge(tk.priority) : `<span class="prio none">P?</span>`}</button>`;
/** Set type/priority right away (POST /api/task/edit → the task's issue, created lazily). Row shows a spinner meanwhile. */
export function setMeta(m, tk, patch) {
  const done = patch.priority ? t("tf.toast.prioSet", { p: patch.priority }) : t("tf.toast.typeSet", { type: t("tf.type." + patch.type) });
  const prev = patch.priority ? { priority: tk.priority || null } : { type: tk.type || null };
  return act("/api/task/edit", { moduleId: m.id, taskId: tk.id, ...patch }, t("tf.op.edit", { task: tk.title }), () => done,
    { what: `${done.replace(/^已/, "")} · ${tk.title}`, inv: { path: "/api/task/edit", body: { moduleId: m.id, taskId: tk.id, ...prev } } });
}
/** Every edit writes the task's issue, so without a token pickers and menus offer the fix instead of dead items. */
export const tokenFixItem = () => ({ label: t("tf.guard.pick"), icon: "lock", run: () => { closeTaskPanel(); openAccount(2); } });
const tokenFix = () => [tokenFixItem()];
const writable = () => canWrite();
export const typeItems = (m, tk) => (writable(tk) ? TYPE_ORDER.map((ty) => ({ label: t("tf.type." + ty), iconHtml: typeIcon(ty), checked: ty === tk.type, run: () => ty !== tk.type && setMeta(m, tk, { type: ty }) })) : tokenFix());
export const prioItems = (m, tk) => (writable(tk) ? PRIOS.map((p) => ({ label: t("tf.prio." + p), iconHtml: prioBadge(p), checked: p === tk.priority, run: () => p !== tk.priority && setMeta(m, tk, { priority: p }) })) : tokenFix());
export const drawerKey = () => (drawer ? `${drawer.mid}/${drawer.tid}` : null);
export const isBusy = (mid, tid) => inflight.has(`${mid}/${tid}`);
export const typeChip = (type) => typeIcon(type);
export const prioBadge = (p) => (p ? `<span class="prio ${esc(p)}" title="${esc(t("tf.prio." + p))}">${esc(p)}</span>` : "");
const find = (mid, tid) => { const m = app.mod(mid); return { m, tk: m && m.tasks.find((x) => x.id === tid) }; };

export function meKey() {
  const s = app.state, a = s.auth || {};
  const acc = a.account || (a.token && a.token.login);
  const p = Object.values(s.people).find((x) => x.kind === "human" && (x.github === acc || x.key === acc));
  return p ? p.key : s.local.identity.person;
}
export const canWrite = () => { const a = app.state.auth; return !!(a && a.token && a.token.present && a.token.ok !== false); };

// ---------- stepper ----------
const FLOW = ["claim", "doing", "review", "done"];
export function flowOf(tk) {
  if (tk.status === "done") return { step: 3, planOnly: false };
  if (tk.status === "review") return { step: 2, planOnly: false };
  if ((tk.status === "doing" || tk.status === "blocked") && tk.claimedBy) return { step: 1, planOnly: false };
  // 「计划中·未认领」: the plan (roadmap seed) says in progress but nobody claimed it — also after its issue exists,
  // where status is "todo". Older snapshots without the field fall back to status.
  const plan = "planStatus" in tk ? tk.planStatus : tk.status;
  return { step: 0, planOnly: !tk.claimedBy && (plan === "doing" || plan === "blocked") };
}
export const flowLabel = (tk) => { const f = flowOf(tk); return f.planOnly ? t("flow.planOnly") : t("flow." + FLOW[f.step]); };
export function stepper(tk, size = "sm") {
  const f = flowOf(tk);
  const items = FLOW.map((k, i) => `<span class="fs ${i < f.step ? "past" : i === f.step ? "cur" : ""}" title="${esc(i === 0 && f.planOnly ? t("flow.planOnly") : t("flow." + k))}">${size === "lg" ? `<i>${i < f.step ? icon("check") : i + 1}</i><b>${esc(i === 0 && f.planOnly ? t("flow.planOnly") : t("flow." + k))}</b>` : ""}</span>`);
  const loop = "";
  return `<div class="flow ${size} ${f.planOnly ? "plan" : ""}" role="img" aria-label="${esc(flowLabel(tk))}">${items.join(`<span class="fs-bar"></span>`)}${loop}</div>`;
}

// ---------- step actions (only what is valid now, for me) ----------
const inflight = new Set();
const busyOf = (m, tk) => inflight.has(`${m.id}/${tk.id}`);
/** [{act, label, explain, secondary}] for the current step; empty when nothing applies. */
export function stepActions(tk) {
  const me = meKey(), f = flowOf(tk);
  if (tk.status === "rejected") return [{ act: "tf-restore", label: t("tf.act.restore"), explain: "" }];
  if (f.step === 3) return [];
  if (f.step === 2) return [{ act: "tf-approve", label: t("tf.act.approve"), explain: t("tf.ex.approve") }, { act: "tf-reject", label: t("tf.act.reject"), explain: t("tf.ex.reject"), secondary: true }];
  if (tk.claimedBy && tk.claimedBy !== me) return [];
  if (tk.claimedBy === me) return [
    { act: "tf-brief", label: t("tf.act.brief"), explain: t("tf.ex.brief"), side: { act: "tf-rules", label: t("tf.act.rules") }, n: 1, secondary: !!tk.pr },
    { act: "tf-submit", label: tk.pr ? t("tf.act.submitPr", { n: tk.pr.number }) : t("tf.act.submit"), explain: tk.pr ? t("tf.ex.submitPr") : t("tf.ex.submit"), n: 2, secondary: !tk.pr },
    { act: "tf-unclaim", label: t("tf.act.unclaim"), explain: "", small: true },
  ];
  return [{ act: "tf-claim", label: t("tf.act.claim"), explain: t("tf.ex.claim") }];
}
const primaryOf = (tk) => stepActions(tk).find((a) => !a.small && !a.secondary) || stepActions(tk)[0] || null;
function actionsBlock(m, tk) {
  const f = flowOf(tk), busy = busyOf(m, tk), ro = !canWrite();
  const ids = `data-mod="${esc(m.id)}" data-task="${esc(tk.id)}"`;
  if (tk.status === "rejected") return `<div class="step-declined">${icon("close")}<div class="grow"><b>${esc(t("tf.declinedState"))}</b>${tk.declineReason ? `<div class="faint">${esc(t("tf.declinedReason", { reason: tk.declineReason }))}</div>` : ""}</div>
    <button class="btn secondary sm" data-action="tf-restore" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}" ${busy || !canWrite() ? "disabled" : ""}>${esc(t("tf.act.restore"))}</button></div>`;
  if (f.step === 3) return `<div class="step-done">${icon("pass")}${esc(tk.approvedBy ? t("tf.next.doneBy", { name: pname(tk.approvedBy) }) : t("tf.next.done"))}${tk.approvedAt ? ` <span class="faint" title="${esc(abs(tk.approvedAt))}">${esc(abs(tk.approvedAt))}</span>` : ""}</div>`;
  if (f.step < 2 && tk.claimedBy && tk.claimedBy !== meKey()) return `<div class="step-other">${avatar(tk.claimedBy, "lg")}<div><b>${esc(t("tf.next.claimedByOther", { name: pname(tk.claimedBy) }))}</b><div class="faint">${esc(t("tf.next.otherGuide"))}</div></div></div>`;
  return `<div class="step-acts">${stepActions(tk).map((a) => a.small
    ? `<button class="btn secondary sm step-small" data-action="${a.act}" ${ids} ${busy || ro ? "disabled" : ""}>${esc(a.label)}</button>`
    : `<div class="step-act ${a.n ? "numbered" : ""}"><div class="sa-row">${a.n ? `<span class="sa-n">${a.n}</span>` : ""}<button class="btn block ${a.secondary ? "secondary" : ""}" data-action="${a.act}" ${ids} ${busy || (ro && a.act !== "tf-brief") ? "disabled" : ""} title="${esc(ro && a.act !== "tf-brief" ? t("tf.guard.token") : a.label)}">${busy ? icon("sync", "spin") : ""}${esc(a.label)}</button>${a.side ? `<button class="btn secondary sm" data-action="${a.side.act}" ${ids}>${esc(a.side.label)}</button>` : ""}</div><div class="faint">${esc(a.explain)}</div></div>`).join("")}</div>`;
}

// ---------- my tasks / awaiting my confirmation ----------
export function myTasksPanel(compact = false) {
  const s = app.state, me = meKey();
  const all = s.modules.flatMap((m) => m.tasks.map((tk) => ({ m, tk })));
  const mine = sortTasks(all.filter(({ tk }) => tk.claimedBy === me && ["doing", "blocked", "todo"].includes(tk.status)), (x) => x.tk);
  const review = sortTasks(all.filter(({ tk }) => tk.status === "review"), (x) => x.tk);
  const row = ({ m, tk }) => {
    const a = primaryOf(tk);
    return `<div class="my-row" data-key="my-${esc(m.id)}-${esc(tk.id)}" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}">${typeSlot(m, tk)}${prioSlot(m, tk)}<a href="#" class="my-t" data-action="tf-open" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}" title="${esc(`${m.name} · ${tk.title}`)}">${esc(m.name)} · ${esc(tk.title)}</a>
      ${compact ? "" : stepper(tk)}<span class="grow"></span>${a ? `<button class="btn sm" data-action="${a.act}" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}" ${busyOf(m, tk) || (!canWrite() && a.act !== "tf-brief") ? "disabled" : ""}>${esc(a.label)}</button>` : ""}</div>`;
  };
  const group = (title, items) => (items.length ? `<div class="my-g"><div class="my-gt">${esc(title)} <span class="count">${items.length}</span></div>${items.map(row).join("")}</div>` : "");
  const body = group(t("tf.my.doing"), mine) + group(t("tf.my.toConfirm"), review);
  const empty = `<div class="my-empty"><span class="faint">${esc(t("tf.my.empty"))}</span><button class="btn sm" data-action="tf-pick-next">${esc(t("tf.my.pick"))}</button></div>`;
  return `<section class="card my-tasks"><div class="card-head"><h2>${esc(t("tf.my.title"))}</h2><span class="faint">${esc(t("tf.my.sub", { name: pname(me) }))}</span></div>${body || empty}</section>`;
}

// ---------- drawer ----------
let drawer = null;
const drawerRoot = () => { let el = document.getElementById("tf-drawer"); if (!el) { el = document.createElement("div"); el.id = "tf-drawer"; document.body.appendChild(el); } return el; };
export function openTaskPanel(mid, tid, { focusComposer = false } = {}) {
  // a task always opens together with its requirement: open / focus the module tab, then the task panel on top of it
  if (app.mod(mid)) openTab({ id: "module:" + mid, kind: "module", params: { id: mid } }, { preview: true });
  if (drawer && drawer.mid === mid && drawer.tid === tid && !document.getElementById("tf-drawer").hidden) { // already open: don't refetch or wipe the draft
    if (focusComposer) { const ta = document.getElementById("tf-compose"); if (ta) ta.focus(); }
    return;
  }
  drawer = { mid, tid, comments: null, loading: true };
  const el = drawerRoot();
  el.innerHTML = `<aside class="tf-panel" role="complementary" aria-label="${esc(t("tf.panel"))}"><div class="tf-head"></div>
    <div class="tf-disc-title">${icon("comment")}${esc(t("tf.act.discuss"))}</div><div class="tf-thread" aria-live="polite"></div>
    <div class="tf-composer"><textarea class="textarea" rows="3" id="tf-compose" placeholder="${esc(t("tf.composer"))}"></textarea>
      <div class="tf-crow"><span class="faint">${esc(t("tf.composerHint"))}</span><span class="grow"></span><button class="btn sm" data-action="tf-comment">${esc(t("tf.send"))}</button></div></div></aside>`;
  el.hidden = false;
  renderDrawer(); loadComments(); requestRender();
  if (focusComposer) { const ta = document.getElementById("tf-compose"); if (ta) ta.focus(); }
}
export function closeTaskPanel() { const was = !!drawer; drawer = null; const el = document.getElementById("tf-drawer"); if (el) { el.hidden = true; el.innerHTML = ""; } if (was) requestRender(); }
async function loadComments() {
  if (!drawer) return;
  const d = drawer;
  try { d.comments = await app.api.get("/api/task/comments", { moduleId: d.mid, taskId: d.tid }); d.err = null; }
  catch (e) { d.err = e.message || String(e); d.comments = d.comments || []; }
  d.loading = false;
  if (drawer === d) renderThread();
}
function renderDrawer() {
  if (!drawer) return;
  const el = document.getElementById("tf-drawer"); if (!el) return;
  const { m, tk } = find(drawer.mid, drawer.tid);
  const head = el.querySelector(".tf-head");
  if (!tk) { morph(head, `<div class="empty">${esc(t("tf.gone"))}</div><button class="icon-btn tf-x" data-action="tf-close">${icon("close")}</button>`); return; }
  morph(head, `<div class="tf-top">${typeSlot(m, tk)}${prioSlot(m, tk)}<span class="badge st-${esc(tk.status)} ${tk.status === "review" ? "attention" : ""}">${esc(flowLabel(tk))}</span><span class="grow"></span>
      ${canWrite() ? `<button class="btn secondary sm tf-hbtn" data-action="tf-edit" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}" title="${esc(t("tf.act.edit"))} (F2)">${icon("edit")}${esc(t("tf.hdr.edit"))}</button>
      ${tk.status !== "review" ? `<button class="btn secondary sm tf-hbtn danger" data-action="tf-delete" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}" title="${esc(t("tf.act.delete"))}">${icon("trash")}${esc(t("tf.hdr.delete"))}</button>` : ""}`
        : `<button class="btn secondary sm tf-hbtn" data-action="tf-open-account" title="${esc(t("tf.guard.token"))}">${icon("lock")}${esc(t("tf.readOnlyLink"))}</button>`}
      <button class="btn secondary sm" data-action="tf-more" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}" title="${esc(t("tf.more"))}">${icon("ellipsis")}</button>
      <button class="icon-btn tf-x" data-action="tf-close" title="${esc(t("common.tab.close"))}">${icon("close")}</button></div>
    <h2>${esc(tk.title)}</h2>
    <div class="tf-meta"><span class="chip mod" data-action="open-module" data-id="${esc(m.id)}">${esc(m.name)}</span>
      ${tk.issue ? `<a href="${esc(tk.issue.url)}" target="_blank" rel="noopener">${icon("issue", "inline-ic")}#${tk.issue.number}</a>` : `<span class="faint">${esc(t("tf.noIssue"))}</span>`}
      ${tk.pr ? `<a href="${esc(tk.pr.url)}" target="_blank" rel="noopener">${icon("pr", "inline-ic")}PR #${tk.pr.number} · ${esc(t("tf.prState." + tk.pr.state))}</a>` : ""}
      ${tk.claimedBy ? `<span class="tf-claim">${avatar(tk.claimedBy)}${esc(t("tf.claimedBy", { name: pname(tk.claimedBy) }))}</span>` : ""}</div>
    ${canWrite() ? "" : `<div class="banner warn">${icon("lock")}<div class="b-body">${esc(t("tf.readOnly"))} <a href="#" data-action="tf-open-account">${esc(t("tf.readOnlyLink"))}</a></div></div>`}
    ${tk.status === "rejected" ? "" : stepper(tk, "lg")}${tk.status === "rejected" ? "" : reviewBlock(m, tk, flowOf(tk).step)}${actionsBlock(m, tk)}`);
}
function renderThread() {
  if (!drawer) return;
  const el = document.querySelector("#tf-drawer .tf-thread"); if (!el) return;
  const d = drawer;
  el.innerHTML = "";
  if (d.loading && !d.comments) { el.textContent = t("common.loading"); return; }
  if (d.err) { const e = document.createElement("div"); e.className = "acct-err"; e.textContent = t("common.loadFailed", { error: d.err }); el.appendChild(e); }
  if (!d.comments || !d.comments.length) { const e = document.createElement("div"); e.className = "faint tf-empty"; e.textContent = t("tf.noComments"); el.appendChild(e); return; }
  for (const c of d.comments) {
    const row = document.createElement("div"); row.className = `tf-c k-${c.kind}`;
    row.innerHTML = `<div class="tf-ch">${avatar(c.author)}<b>${esc(pname(c.author))}</b>${c.kind !== "comment" ? `<span class="badge k-${esc(c.kind)}">${esc(t("tf.kind." + c.kind))}</span>` : ""}<span class="grow"></span>${relSpan(c.createdAt, "", "faint")}</div><div class="tf-cb"></div>`;
    row.querySelector(".tf-cb").textContent = c.body; // untrusted plain text
    el.appendChild(row);
  }
  el.scrollTop = el.scrollHeight;
}
app.on("snapshot", () => { if (drawer) renderDrawer(); });
app.on("rerender", () => { if (drawer) renderDrawer(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.defaultPrevented && drawer && !document.querySelector("#overlay-root > *")) closeTaskPanel(); });

// ---------- actions ----------
/** undo: {what, inv: {path, body} | null}; inv null = recorded but not undoable (submit / approve / reject). */
/** Shared POST helper for 需求 / 模块 / 工程 operations: busy row, toast, optional undo entry.
 *  undo.inv may be a function of the OpResult (create → delete needs the new id). */
export async function act(path, body, title, okToast, undo = null) {
  const key = `${body.moduleId || body.groupId || ""}/${body.taskId || ""}`;
  if (inflight.has(key)) return null;
  inflight.add(key); renderDrawer(); requestRender();
  try {
    const canUndo = !!(undo && undo.inv);
    const r = await runOp("task", path, body, title, okToast || canUndo ? { quiet: true } : {});
    if (r && r.ok) {
      const inv = undo && typeof undo.inv === "function" ? undo.inv(r) : undo && undo.inv;
      const entry = undo ? pushUndo({ ...undo, inv }) : null;
      if (okToast || canUndo) setTimeout(() => toast("ok", okToast ? okToast(r) : r.message || t("common.done"), "", undefined,
        entry && entry.inv ? { action: { label: t("tf.undo.btn"), run: () => runUndo(entry) } } : {}), 350);
      if (drawer) loadComments();
    }
    return r;
  } finally { inflight.delete(key); renderDrawer(); requestRender(); }
}
// ---------- undo: Ctrl+Z (outside text fields) and the toast 「撤销」 button ----------
const undoStack = [];
function pushUndo(entry) { undoStack.push(entry); if (undoStack.length > 20) undoStack.shift(); return entry; }
/** Run one entry's inverse (busy row + toast like any op); a failed undo shows the error and is dropped either way. */
function runUndo(entry) {
  const i = undoStack.indexOf(entry); if (i >= 0) undoStack.splice(i, 1);
  if (!entry.inv) { toast("info", t("tf.undo.cannot"), entry.what); return null; }
  return act(entry.inv.path, entry.inv.body, t("tf.undo.op", { what: entry.what }), () => t("tf.undo.done", { what: entry.what }));
}
export function undoLast() {
  const e = undoStack[undoStack.length - 1];
  if (!e) { toast("info", t("tf.undo.empty")); return null; }
  return runUndo(e);
}
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || (e.key || "").toLowerCase() !== "z") return;
  const tg = e.target;
  if (tg && tg.closest && tg.closest("input, textarea, select, [contenteditable=true], [contenteditable='']")) return;   // native undo there
  if (document.querySelector("#overlay-root > *")) return;                                                          // a dialog or menu is open
  e.preventDefault(); undoLast();
});
const cur = () => drawer && find(drawer.mid, drawer.tid);
const pick = (el) => (el && el.dataset && el.dataset.task ? find(el.dataset.mod, el.dataset.task) : cur());
export const field = (label, input) => `<div class="field"><label>${esc(label)}</label>${input}</div>`;
const typeSelect = (v) => `<select class="select" name="type">${TYPES.map((x) => `<option value="${x}" ${x === v ? "selected" : ""}>${esc(t("tf.type." + x))}</option>`).join("")}</select>`;
const prioPicks = (v) => `<div class="status-picks">${PRIOS.map((p) => `<button type="button" data-p="${p}" class="${p === v ? "on" : ""}"><span class="prio ${p}">${p}</span>${esc(t("tf.prio." + p))}</button>`).join("")}</div>`;
export function dialog(title, sub, bodyHtml, okLabel, onOk, { danger = false, validate, prio, mount } = {}) {
  let p = prio || null;
  openDialog(`<h3>${esc(title)}</h3>${sub ? `<div class="sub">${esc(sub)}</div>` : ""}${bodyHtml}
    <div class="btns"><button class="btn secondary" data-k="cancel">${esc(t("common.cancel"))}</button><button class="btn ${danger ? "danger" : ""}" data-k="ok">${esc(okLabel)}</button></div>`, (dlg, close) => {
    const ok = dlg.querySelector('[data-k="ok"]');
    dlg.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => { p = b.dataset.p; dlg.querySelectorAll("[data-p]").forEach((x) => x.classList.toggle("on", x === b)); }));
    dlg.querySelector('[data-k="cancel"]').onclick = close;
    const check = () => { if (validate) ok.disabled = !validate(dlg); };
    dlg.addEventListener("input", check); check();
    ok.onclick = async () => {
      if (validate && !validate(dlg)) return;
      const r = onOk(dlg, p);
      if (r && r.then) {
        const done = busyButton(ok); dlg.querySelectorAll("input, textarea, select, [data-k=cancel]").forEach((x) => { x.disabled = true; });
        const res = await r.catch((e) => ({ ok: false, message: String(e.message || e) }));
        done(); dlg.querySelectorAll("input, textarea, select, [data-k=cancel]").forEach((x) => { x.disabled = false; });
        if (res && res.ok === false) { let e = dlg.querySelector(".dlg-err"); if (!e) { e = document.createElement("div"); e.className = "acct-err dlg-err"; dlg.querySelector(".btns").before(e); } e.textContent = [res.message, res.hint || res.error].filter(Boolean).join(" — "); return; }
      }
      close();
    };
    dlg.addEventListener("keydown", (e) => { if (e.isComposing || e.keyCode === 229) return; if (e.key === "Enter" && e.target.matches("input.input") && !ok.disabled) { e.preventDefault(); ok.click(); } });
    dlg.addEventListener("change", check);
    if (mount) mount(dlg);
    (dlg.querySelector("[autofocus]") || dlg.querySelector("textarea, input, select") || ok).focus();
  });
}
async function copyBrief(m, tk, which = "text") {
  let text;
  try { text = (await app.api.get("/api/task/brief", { moduleId: m.id, taskId: tk.id }))[which]; }
  catch (e) { toast("error", t("tf.brief.failed"), String(e.message || e)); return; }
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch { /* fall back below */ }
  if (!ok) { const ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;left:-9999px"; document.body.appendChild(ta); ta.select(); try { ok = document.execCommand("copy"); } catch { ok = false; } ta.remove(); }
  if (ok) toast("ok", t(which === "rules" ? "tf.brief.copiedRules" : "tf.brief.copied"), which === "rules" ? "" : tk.title);
  else openDialog(`<h3>${esc(t("tf.act.brief"))}</h3><div class="sub">${esc(t("tf.brief.manual"))}</div><textarea class="textarea" rows="12" readonly></textarea><div class="btns"><button class="btn" data-k="ok">${esc(t("common.tab.close"))}</button></div>`,
    (dlg, close) => { const ta = dlg.querySelector("textarea"); ta.value = text; ta.select(); dlg.querySelector('[data-k="ok"]').onclick = close; });
}

/** 编辑需求 / 驳回需求 / 删除需求 menu items (drawer 更多 and the task context menu). */
export function moreItems(m, tk) {
    if (!canWrite()) return [tokenFixItem()];
    const can = true;
    const declinable = ["todo", "doing", "blocked"].includes(tk.status);
    return [
      { label: t("tf.act.edit"), icon: "tag", disabled: !can, run: () => dialog(t("tf.dlg.edit"), m.name, field(t("tf.dlg.title"), `<input class="input" name="title" maxlength="120" value="${esc(tk.title)}">`)
        + field(t("tf.dlg.desc"), `<textarea class="textarea" name="desc" rows="4" placeholder="${esc(t("tf.dlg.descPh"))}">${esc(tk.description || "")}</textarea>`)
        + field(t("tf.dlg.type"), typeSelect(tk.type)) + field(t("tf.dlg.prio"), prioPicks(tk.priority)), t("common.save"), (dlg, p) => {
        const body = { moduleId: m.id, taskId: tk.id }, title = dlg.querySelector('[name="title"]').value.trim(), desc = dlg.querySelector('[name="desc"]').value.trim(), type = dlg.querySelector('[name="type"]').value;
        if (title && title !== tk.title) body.title = title; if (desc !== (tk.description || "")) body.description = desc;
        if (type !== tk.type) body.type = type; if (p && p !== tk.priority) body.priority = p;
        const prev = { moduleId: m.id, taskId: tk.id };
        for (const k of Object.keys(body)) if (!["moduleId", "taskId"].includes(k)) prev[k] = k === "description" ? tk.description || "" : tk[k] ?? null;
        return Object.keys(body).length > 2 ? act("/api/task/edit", body, t("tf.op.edit", { task: tk.title }), () => t("tf.toast.edited"),
          { what: `${t("tf.act.edit")} · ${tk.title}`, inv: { path: "/api/task/edit", body: prev } }) : null;
      }, { prio: tk.priority, validate: (dlg) => dlg.querySelector('[name="title"]').value.trim().length > 0 }) },
      { label: t("tf.act.decline"), icon: "close", disabled: !can || !declinable, run: () => dialog(t("tf.dlg.decline"), tk.title, field(t("tf.dlg.reason"), `<textarea class="textarea" name="reason" rows="3" placeholder="${esc(t("tf.dlg.declinePh"))}"></textarea>`), t("tf.act.decline"),
        (dlg) => act("/api/task/decline", { moduleId: m.id, taskId: tk.id, reason: dlg.querySelector('[name="reason"]').value.trim() }, t("tf.op.decline", { task: tk.title }), () => t("tf.toast.declined"),
          { what: `${t("tf.act.decline")} · ${tk.title}`, inv: { path: "/api/task/restore", body: { moduleId: m.id, taskId: tk.id } } }),
        { danger: true, validate: (dlg) => dlg.querySelector('[name="reason"]').value.trim().length > 0 }) },
      { sep: true },
      { label: t("tf.act.delete"), icon: "trash", disabled: !can, run: () => dialog(t("tf.dlg.delete"), "", `<div class="note danger-note">${th("tf.dlg.deleteBody", { task: `<b>${esc(tk.title)}</b>`, module: esc(m.name) })}</div>`, t("tf.act.delete"),
        () => act("/api/task/delete", { moduleId: m.id, taskId: tk.id }, t("tf.op.delete", { task: tk.title }), () => t("tf.toast.deleted"),
          { what: `${t("tf.act.delete")} · ${tk.title}`, inv: { path: "/api/task/undelete", body: { moduleId: m.id, taskId: tk.id } } }).then((r) => { if (r && r.ok) setTimeout(closeTaskPanel, 0); return r; }), { danger: true }) },
    ];
}

registerActions({
  "tf-pick-type": (el, ev) => { if (ev) ev.stopPropagation(); const { m, tk } = pick(el); const r = el.getBoundingClientRect(); openMenu(r.left, r.bottom + 2, typeItems(m, tk)); },
  "tf-pick-prio": (el, ev) => { if (ev) ev.stopPropagation(); const { m, tk } = pick(el); const r = el.getBoundingClientRect(); openMenu(r.left, r.bottom + 2, prioItems(m, tk)); },
  "tf-open": (el, ev) => { if (ev) ev.preventDefault(); openTaskPanel(el.dataset.mod, el.dataset.task); },
  // 「挑一个」: the most urgent unclaimed task, revealed in the tree and opened in the drawer
  "tf-pick-next": () => {
    const all = app.state.modules.flatMap((m) => m.tasks.filter((tk) => tk.status === "todo" && !tk.claimedBy).map((tk) => ({ m, tk })));
    const best = sortTasks(all, (x) => x.tk)[0];
    if (!best) { toast("info", t("tf.my.noneOpen")); return; }
    app.ui.view = "modules"; app.ui.sidebarOpen = true; app.ui.expanded["t3m:" + best.m.id] = true; app.ui.expanded["t3g:" + best.m.group] = true; app.saveUi();
    openTaskPanel(best.m.id, best.tk.id);
    requestAnimationFrame(() => requestAnimationFrame(() => { const r = document.querySelector(`.mod-tree .t-row[data-tk="t:${CSS.escape(best.m.id)}/${CSS.escape(best.tk.id)}"]`); if (r) { r.scrollIntoView({ block: "center" }); r.focus(); } }));
  },
  "tf-close": () => closeTaskPanel(),
  "tf-open-account": (el, ev) => { if (ev) ev.preventDefault(); closeTaskPanel(); openAccount(2); },
  "tf-claim": (el) => { const { m, tk } = pick(el); return act("/api/task/claim", { moduleId: m.id, taskId: tk.id }, t("tf.op.claim", { task: tk.title }), () => { const x = find(m.id, tk.id).tk || tk; return t("tf.toast.claimed", { task: x.title, issue: x.issue ? `Issue #${x.issue.number}` : "Issue" }); },
    { what: `${t("tf.act.claim")} · ${tk.title}`, inv: { path: "/api/task/unclaim", body: { moduleId: m.id, taskId: tk.id } } }); },
  "tf-restore": (el) => { const { m, tk } = pick(el); return act("/api/task/restore", { moduleId: m.id, taskId: tk.id }, t("tf.op.restore", { task: tk.title }), () => t("tf.toast.restored"),
    { what: `${t("tf.act.restore")} · ${tk.title}`, inv: { path: "/api/task/decline", body: { moduleId: m.id, taskId: tk.id, reason: tk.declineReason || t("tf.undo.reason") } } }); },
  "tf-unclaim": (el) => { const { m, tk } = pick(el); return act("/api/task/unclaim", { moduleId: m.id, taskId: tk.id }, t("tf.op.unclaim", { task: tk.title }), null,
    { what: `${t("tf.act.unclaim")} · ${tk.title}`, inv: { path: "/api/task/claim", body: { moduleId: m.id, taskId: tk.id } } }); },
  "tf-brief": (el) => { const { m, tk } = pick(el); return copyBrief(m, tk, "text"); },
  "tf-rules": (el) => { const { m, tk } = pick(el); return copyBrief(m, tk, "rules"); },
  "tf-comment": async () => {
    const ta = document.getElementById("tf-compose"); const { m, tk } = cur();
    const body = ta.value.trim(); if (!body) { ta.focus(); return; }
    if (!canWrite()) { toast("warn", t("tf.guard.token")); return; }
    const r = await act("/api/task/comment", { moduleId: m.id, taskId: tk.id, body }, t("tf.op.comment", { task: tk.title }));
    if (r && r.ok) ta.value = "";
  },
  "tf-submit": (el) => {
    const { m, tk } = pick(el);
    const prs = (app.state.pulls || []).filter((p) => p.state === "open" && (p.author === meKey() || (tk.pr && p.number === tk.pr.number)));
    if (tk.pr && !prs.some((p) => p.number === tk.pr.number)) prs.unshift({ number: tk.pr.number, title: tk.title });
    dialog(t("tf.dlg.submit"), tk.title, `<div class="note">${esc(t("tf.dlg.prOptional"))}</div>`
      + field(t("tf.dlg.pr"), `<select class="select" name="pr"><option value="">${esc(t("tf.dlg.noPr"))}</option>${prs.map((p) => `<option value="${p.number}" ${tk.pr && tk.pr.number === p.number ? "selected" : ""}>#${p.number} ${esc(p.title)}</option>`).join("")}</select>`)
      + field(t("tf.dlg.note"), `<textarea class="textarea" name="note" rows="3" placeholder="${esc(t("tf.dlg.notePh2"))}"></textarea>`), t("tf.act.submit"), (dlg) => {
      const pr = parseInt(dlg.querySelector('[name="pr"]').value, 10), note = dlg.querySelector('[name="note"]').value.trim();
      return act("/api/task/submit", { moduleId: m.id, taskId: tk.id, ...(pr > 0 ? { pr } : {}), ...(note ? { note } : {}) }, t("tf.op.submit", { task: tk.title }), () => t("tf.toast.submitted"), { what: `${t("tf.act.submit")} · ${tk.title}`, inv: null });
    });
  },
  "tf-reject": (el) => {
    const { m, tk } = pick(el);
    dialog(t("tf.dlg.reject"), tk.title, field(t("tf.dlg.reason"), `<textarea class="textarea" name="reason" rows="4" placeholder="${esc(t("tf.dlg.reasonPh"))}"></textarea>`), t("tf.act.reject"),
      (dlg) => act("/api/task/reject", { moduleId: m.id, taskId: tk.id, reason: dlg.querySelector('[name="reason"]').value.trim() }, t("tf.op.reject", { task: tk.title }), null, { what: `${t("tf.act.reject")} · ${tk.title}`, inv: null }),
      { danger: true, validate: (dlg) => dlg.querySelector('[name="reason"]').value.trim().length > 0 });
  },
  "tf-approve": (el) => {
    const { m, tk } = pick(el); const who = pname(meKey());
    dialog(t("tf.dlg.approve"), "", `<div class="note">${th("tf.dlg.approveBody", { name: `<b>${esc(who)}</b>`, task: `<b>${esc(tk.title)}</b>`, issue: tk.issue ? "#" + tk.issue.number : "—" })}</div>`,
      t("tf.dlg.approveOk", { name: who }), () => act("/api/task/approve", { moduleId: m.id, taskId: tk.id }, t("tf.op.approve", { task: tk.title }), null, { what: `${t("tf.act.approve")} · ${tk.title}`, inv: null }));
  },
  "tf-edit": (el) => { const { m, tk } = pick(el); const it = moreItems(m, tk)[0]; if (it && !it.disabled && it.run) it.run(); },
  "tf-delete": (el) => { const { m, tk } = pick(el); const it = moreItems(m, tk).find((x) => x.label === t("tf.act.delete")); if (it && !it.disabled && it.run) it.run(); },
  "tf-more": (el) => { const { m, tk } = pick(el); const r = el.getBoundingClientRect(); openMenu(r.left, r.bottom + 4, moreItems(m, tk).map((it) => (it.sep || !canWrite() ? it : { ...it, label: it.label + "…", danger: it.label === t("tf.act.delete") }))); },
  "tf-new": (el) => {
    // preset: the clicked module, else the open drawer's module, else the focused tree row's, else the open module tab
    const focused = document.activeElement && document.activeElement.closest && document.activeElement.closest(".mod-tree [data-tk]");
    const fromTree = focused ? (focused.dataset.mod || focused.dataset.id || null) : null;
    const curMod = (drawer && drawer.mid) || (fromTree && app.mod(fromTree) ? fromTree : null) || ((app.ui.active || "").startsWith("module:") ? app.ui.active.slice(7) : null);
    // no context → no silent default: the user picks the module (a wrong guess becomes a real issue in the wrong place)
    const m0 = app.mod((el && el.dataset && el.dataset.mod) || curMod) || null;
    const opts = app.state.groups.map((g) => `<optgroup label="${esc(g.name)}">${g.moduleIds.map((id) => app.mod(id)).filter(Boolean).map((x) => `<option value="${esc(x.id)}" ${m0 && x.id === m0.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</optgroup>`).join("");
    const picker = field(t("tf.dlg.module"), `<select class="select" name="mod" ${m0 ? "" : "autofocus"}>${m0 ? "" : `<option value="" selected disabled>${esc(t("tf.dlg.pickModule"))}</option>`}${opts}</select>`);
    const guard = canWrite() ? "" : `<div class="note warn">${icon("lock", "inline-ic")}${esc(t("tf.guard.token"))} <a href="#" data-action="tf-open-account">${esc(t("tf.readOnlyLink"))}</a></div>`;
    dialog(t("tf.dlg.new"), "", guard + picker + field(t("tf.dlg.title"), `<input class="input" name="title" maxlength="120" ${m0 ? "autofocus" : ""} placeholder="${esc(t("tf.dlg.titlePh"))}">`)
      + field(t("tf.dlg.type"), typeSelect("feature")) + field(t("tf.dlg.prio"), prioPicks("P2"))
      + field(t("tf.dlg.desc"), `<textarea class="textarea" name="desc" rows="4" placeholder="${esc(t("tf.dlg.descPh"))}"></textarea>`), t("tf.act.create"), (dlg, p) =>
      ((m) => runOp("task", "/api/task/new", { moduleId: m.id, title: dlg.querySelector('[name="title"]').value.trim(), type: dlg.querySelector('[name="type"]').value, priority: p || "P2", description: dlg.querySelector('[name="desc"]').value.trim() }, t("tf.op.new", { module: m.name })))(app.mod(dlg.querySelector('[name="mod"]').value)),
    { prio: "P2", validate: (dlg) => canWrite() && !!app.mod(dlg.querySelector('[name="mod"]').value) && dlg.querySelector('[name="title"]').value.trim().length > 0 });
  },
});

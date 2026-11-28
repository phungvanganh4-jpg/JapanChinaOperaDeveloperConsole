// Task workflow (contract v4): type/priority chips, per-state guards, the task drawer (actions + discussion thread),
// workflow dialogs, dispatching a claimed task to an agent runner, and the live run log tab.
import { app } from "./store.js";
import { registerActions, requestRender, runOp, openDialog, toast } from "./core.js";
import { registerKind, openTab, closeTab } from "./tabs.js";
import { morph } from "./morph.js";
import { icon } from "./icons.js";
import { esc, avatar, pname, relSpan, abs, taskLabel } from "./util.js";
import { t, th } from "./t.js";
import { openAccount, apiCta } from "./account.js";

export const TYPES = ["feature", "bug", "optimize", "texture", "model", "copy", "audio", "balance", "gameplay", "infra"];
export const PRIOS = ["P0", "P1", "P2", "P3"];
export const prioRank = (p) => (p ? PRIOS.indexOf(p) : 9);
export const typeChip = (type) => (type ? `<span class="tchip t-${esc(type)}" title="${esc(t("tf.typeTip"))}">${esc(t("tf.type." + type))}</span>` : "");
export const prioBadge = (p) => (p ? `<span class="prio ${esc(p)}" title="${esc(t("tf.prio." + p))}">${esc(p)}</span>` : "");
const find = (mid, tid) => { const m = app.mod(mid); return { m, tk: m && m.tasks.find((x) => x.id === tid) }; };

/** The human the console acts as: the selected GitHub account mapped to a person, else the git identity. */
export function meKey() {
  const s = app.state, a = s.auth || {};
  const acc = a.account || (a.token && a.token.login);
  const p = Object.values(s.people).find((x) => x.kind === "human" && (x.github === acc || x.key === acc));
  return p ? p.key : s.local.identity.person;
}
export const canWrite = () => { const a = app.state.auth; return !!(a && a.token && a.token.present && a.token.ok !== false); };

/** Per-action [allowed, reason] following the v4 transition table. */
export function guards(tk) {
  const me = meKey();
  const w = canWrite() ? null : t("tf.guard.token");
  const st = tk.status, mine = tk.claimedBy && tk.claimedBy === me;
  const running = tk.run && tk.run.status === "running";
  const g = (ok, why) => (w ? [false, w] : ok ? [true, ""] : [false, why]);
  return {
    discuss: g(true),
    meta: g(true),
    claim: g((st === "todo" || st === "doing") && !mine, st === "done" ? t("tf.guard.done") : mine ? t("tf.guard.mine") : t("tf.guard.claimState")),
    unclaim: g(st === "doing" && mine, t("tf.guard.unclaim")),
    submit: g(st === "doing" && !running, running ? t("tf.guard.running") : t("tf.guard.submit")),
    reject: g(st === "review", t("tf.guard.reviewOnly")),
    approve: g(st === "review", t("tf.guard.reviewOnly")),
    run: g(st === "doing" && mine && !running, running ? t("tf.guard.running") : !mine ? t("tf.guard.runMine") : t("tf.guard.runState")),
  };
}
const btn = (act, label, ic, [ok, why], cls = "secondary", extra = "") =>
  `<button class="btn ${cls} sm" data-action="${act}" ${extra} ${ok ? "" : `disabled aria-disabled="true"`} title="${esc(ok ? label : why)}">${ic ? icon(ic) : ""}${esc(label)}</button>`;

// ---------- task drawer: header, actions, run, discussion ----------
let drawer = null; // { mid, tid, comments, loading, el }
const drawerRoot = () => { let el = document.getElementById("tf-drawer"); if (!el) { el = document.createElement("div"); el.id = "tf-drawer"; document.body.appendChild(el); } return el; };
export function openTaskPanel(mid, tid) {
  drawer = { mid, tid, comments: null, loading: true };
  const el = drawerRoot();
  el.innerHTML = `<aside class="tf-panel" role="complementary" aria-label="${esc(t("tf.panel"))}"><div class="tf-head"></div>
    <div class="tf-thread" aria-live="polite"></div>
    <div class="tf-composer"><textarea class="textarea" rows="3" id="tf-compose" placeholder="${esc(t("tf.composer"))}"></textarea>
      <div class="tf-crow"><span class="faint">${esc(t("tf.composerHint"))}</span><span class="grow"></span><button class="btn sm" data-action="tf-comment">${esc(t("tf.send"))}</button></div></div></aside>`;
  el.hidden = false;
  renderDrawer();
  loadComments();
}
export function closeTaskPanel() { drawer = null; const el = document.getElementById("tf-drawer"); if (el) { el.hidden = true; el.innerHTML = ""; } }
async function loadComments() {
  if (!drawer) return;
  const d = drawer;
  d.loading = true; renderThread();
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
  const G = guards(tk);
  const run = tk.run;
  morph(head, `<div class="tf-top">${prioBadge(tk.priority)}${typeChip(tk.type)}${statusPill(tk)}<span class="grow"></span>
      <button class="icon-btn tf-x" data-action="tf-close" title="${esc(t("common.tab.close"))}">${icon("close")}</button></div>
    <h2>${esc(tk.title)}</h2>
    <div class="tf-meta"><span class="chip mod" data-action="open-module" data-id="${esc(m.id)}">${esc(m.name)}</span>
      ${tk.issue ? `<a href="${esc(tk.issue.url)}" target="_blank" rel="noopener">${icon("issue", "inline-ic")}#${tk.issue.number}</a>` : `<span class="faint">${esc(t("tf.noIssue"))}</span>`}
      ${tk.pr ? `<a href="${esc(tk.pr.url)}" target="_blank" rel="noopener">${icon("pr", "inline-ic")}PR #${tk.pr.number} · ${esc(t("tf.prState." + tk.pr.state))}</a>` : ""}
      ${tk.claimedBy ? `<span class="tf-claim">${avatar(tk.claimedBy)}${esc(t("tf.claimedBy", { name: pname(tk.claimedBy) }))}</span>` : `<span class="faint">${esc(t("tf.unclaimed"))}</span>`}
      ${tk.approvedBy ? `<span class="faint" title="${esc(abs(tk.approvedAt))}">${esc(t("tf.approvedBy", { name: pname(tk.approvedBy) }))}</span>` : ""}</div>
    ${canWrite() ? "" : `<div class="banner warn">${icon("lock")}<div class="b-body">${esc(t("tf.readOnly"))} <a href="#" data-action="tf-open-account">${esc(t("tf.readOnlyLink"))}</a>${apiCta(true)}</div></div>`}
    ${tk.status === "review" ? `<div class="banner attention">${icon("warning")}<div class="b-body"><b>${esc(t("tf.reviewTitle"))}</b><br>${esc(t("tf.reviewHint"))}</div></div>` : ""}
    <div class="tf-actions">
      ${tk.claimedBy === meKey() && tk.status === "doing" ? btn("tf-unclaim", t("tf.act.unclaim"), "discard", G.unclaim) : btn("tf-claim", t("tf.act.claim"), "pin", G.claim, "")}
      ${btn("tf-dispatch", t("tf.act.run"), "robot", G.run)}
      ${btn("tf-submit", t("tf.act.submit"), "push", G.submit)}
      ${btn("tf-reject", t("tf.act.reject"), "close", G.reject)}
      ${btn("tf-approve", t("tf.act.approve"), "pass", G.approve, tk.status === "review" ? "" : "secondary")}
      ${btn("tf-meta", t("tf.act.meta"), "tag", G.meta)}
      <button class="btn secondary sm" data-action="task-edit" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}" title="${esc(t("tf.act.planTip"))}">${esc(t("tf.act.plan"))}</button></div>
    ${run ? `<div class="tf-run st-${esc(run.status)}">${runPulse(run)}<b>${esc(runnerLabel(run.runner))}</b><span class="faint">${esc(t("tf.run.status." + run.status))}</span>
      <span class="mono faint">${esc(run.branch || "")}</span><span class="grow"></span><button class="btn secondary sm" data-action="tf-open-run" data-id="${esc(run.runId)}">${icon("list")}${esc(t("tf.run.openLog"))}</button></div>` : ""}`);
  renderThread();
}
function statusPill(tk) {
  return `<span class="badge st-${esc(tk.status)} ${tk.status === "review" ? "attention" : ""}">${esc(taskLabel(tk.status))}</span>`;
}
export function runPulse(run) { return run && run.status === "running" ? `<span class="pulse" title="${esc(t("tf.run.status.running"))}"></span>` : ""; }
let runnersCache = null;
const runnerLabel = (key) => ((runnersCache || []).find((r) => r.key === key) || {}).label || pname(key) || key;
function renderThread() {
  if (!drawer) return;
  const el = document.querySelector("#tf-drawer .tf-thread"); if (!el) return;
  const d = drawer;
  if (d.loading && !d.comments) { el.innerHTML = `<div class="faint tf-empty">${esc(t("common.loading"))}</div>`; return; }
  el.innerHTML = "";
  if (d.err) { const e = document.createElement("div"); e.className = "acct-err"; e.textContent = t("common.loadFailed", { error: d.err }); el.appendChild(e); }
  if (!d.comments || !d.comments.length) { const e = document.createElement("div"); e.className = "faint tf-empty"; e.textContent = t("tf.noComments"); el.appendChild(e); return; }
  for (const c of d.comments) {
    const row = document.createElement("div"); row.className = `tf-c k-${c.kind}`;
    row.innerHTML = `<div class="tf-ch">${avatar(c.author)}<b>${esc(pname(c.author))}</b>${c.kind !== "comment" ? `<span class="badge k-${esc(c.kind)}">${esc(t("tf.kind." + c.kind))}</span>` : ""}<span class="grow"></span>${relSpan(c.createdAt, "", "faint")}</div><div class="tf-cb"></div>`;
    row.querySelector(".tf-cb").textContent = c.body; // bodies are untrusted plain text
    el.appendChild(row);
  }
  el.scrollTop = el.scrollHeight;
}
app.on("snapshot", () => { if (drawer) renderDrawer(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && drawer && !document.querySelector("#overlay-root .modal-back")) closeTaskPanel(); });

// ---------- actions ----------
async function act(path, body, title, after) {
  const r = await runOp("task", path, body, title);
  if (r && r.ok) { if (after) after(r); if (drawer) loadComments(); }
  requestRender();
  return r;
}
const cur = () => drawer && find(drawer.mid, drawer.tid);
const field = (label, input) => `<div class="field"><label>${esc(label)}</label>${input}</div>`;
const typeSelect = (v) => `<select class="select" name="type">${TYPES.map((x) => `<option value="${x}" ${x === v ? "selected" : ""}>${esc(t("tf.type." + x))}</option>`).join("")}</select>`;
const prioSelect = (v) => `<div class="status-picks" data-prio>${PRIOS.map((p) => `<button type="button" data-p="${p}" class="${p === v ? "on" : ""}"><span class="prio ${p}">${p}</span>${esc(t("tf.prio." + p))}</button>`).join("")}</div>`;
function wirePrio(dlg, init) {
  let v = init;
  dlg.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => { v = b.dataset.p; dlg.querySelectorAll("[data-p]").forEach((x) => x.classList.toggle("on", x === b)); }));
  return () => v;
}
function dialog(title, sub, bodyHtml, okLabel, onOk, { danger = false, validate } = {}) {
  openDialog(`<h3>${esc(title)}</h3>${sub ? `<div class="sub">${esc(sub)}</div>` : ""}${bodyHtml}
    <div class="btns"><button class="btn secondary" data-k="cancel">${esc(t("common.cancel"))}</button><button class="btn ${danger ? "danger" : ""}" data-k="ok">${esc(okLabel)}</button></div>`, (dlg, close) => {
    const ok = dlg.querySelector('[data-k="ok"]');
    dlg.querySelector('[data-k="cancel"]').onclick = close;
    const check = () => { if (validate) ok.disabled = !validate(dlg); };
    dlg.addEventListener("input", check); check();
    ok.onclick = () => { if (validate && !validate(dlg)) return; const v = onOk(dlg); close(); return v; };
    const first = dlg.querySelector("textarea, input, select"); (first || ok).focus();
    if (dlg._init) dlg._init(dlg);
  });
}

registerActions({
  "tf-close": () => closeTaskPanel(),
  "tf-open-account": (el, ev) => { if (ev) ev.preventDefault(); closeTaskPanel(); openAccount(2); },
  "tf-open": (el) => openTaskPanel(el.dataset.mod, el.dataset.task),
  "tf-claim": () => { const { m, tk } = cur(); return act("/api/task/claim", { moduleId: m.id, taskId: tk.id }, t("tf.op.claim", { task: tk.title })); },
  "tf-unclaim": () => { const { m, tk } = cur(); return act("/api/task/unclaim", { moduleId: m.id, taskId: tk.id }, t("tf.op.unclaim", { task: tk.title })); },
  "tf-comment": async () => {
    const ta = document.getElementById("tf-compose"); const { m, tk } = cur();
    const body = ta.value.trim(); if (!body) { ta.focus(); return; }
    if (!canWrite()) { toast("warn", t("tf.guard.token")); return; }
    const r = await act("/api/task/comment", { moduleId: m.id, taskId: tk.id, body }, t("tf.op.comment", { task: tk.title }));
    if (r && r.ok) ta.value = "";
  },
  "tf-submit": () => {
    const { m, tk } = cur();
    dialog(t("tf.dlg.submit"), tk.title, field(t("tf.dlg.pr"), `<input class="input" name="pr" type="number" min="1" placeholder="${esc(t("tf.dlg.prPh"))}" value="${tk.pr ? tk.pr.number : ""}">`)
      + field(t("tf.dlg.note"), `<textarea class="textarea" name="note" rows="3" placeholder="${esc(t("tf.dlg.notePh"))}"></textarea>`)
      + `<div class="note">${esc(t("tf.dlg.submitNote"))}</div>`, t("tf.act.submit"), (dlg) => {
      const pr = parseInt(dlg.querySelector('[name="pr"]').value, 10); const note = dlg.querySelector('[name="note"]').value.trim();
      act("/api/task/submit", { moduleId: m.id, taskId: tk.id, ...(pr > 0 ? { pr } : {}), ...(note ? { note } : {}) }, t("tf.op.submit", { task: tk.title }));
    });
  },
  "tf-reject": () => {
    const { m, tk } = cur();
    dialog(t("tf.dlg.reject"), tk.title, field(t("tf.dlg.reason"), `<textarea class="textarea" name="reason" rows="4" placeholder="${esc(t("tf.dlg.reasonPh"))}"></textarea>`), t("tf.act.reject"), (dlg) =>
      act("/api/task/reject", { moduleId: m.id, taskId: tk.id, reason: dlg.querySelector('[name="reason"]').value.trim() }, t("tf.op.reject", { task: tk.title })),
    { danger: true, validate: (dlg) => dlg.querySelector('[name="reason"]').value.trim().length > 0 });
  },
  "tf-approve": () => {
    const { m, tk } = cur();
    const who = pname(meKey());
    dialog(t("tf.dlg.approve"), "", `<div class="note">${th("tf.dlg.approveBody", { name: `<b>${esc(who)}</b>`, task: `<b>${esc(tk.title)}</b>`, issue: tk.issue ? "#" + tk.issue.number : "—" })}</div>`,
      t("tf.dlg.approveOk", { name: who }), () => act("/api/task/approve", { moduleId: m.id, taskId: tk.id }, t("tf.op.approve", { task: tk.title })));
  },
  "tf-meta": () => {
    const { m, tk } = cur();
    let getP = null;
    dialog(t("tf.dlg.meta"), tk.title, field(t("tf.dlg.type"), typeSelect(tk.type)) + field(t("tf.dlg.prio"), prioSelect(tk.priority)), t("common.save"), (dlg) => {
      const type = dlg.querySelector('[name="type"]').value, priority = getP();
      const body = { moduleId: m.id, taskId: tk.id };
      if (type !== tk.type) body.type = type;
      if (priority !== tk.priority) body.priority = priority;
      if (Object.keys(body).length > 2) act("/api/task/meta", body, t("tf.op.meta", { task: tk.title }));
    });
    const dlg = document.querySelector("#overlay-root .dialog"); if (dlg) getP = wirePrio(dlg, tk.priority);
  },
  "tf-new": (el) => {
    const mid = el.dataset.mod; const m = app.mod(mid); if (!m) return;
    let getP = null;
    dialog(t("tf.dlg.new"), m.name, field(t("tf.dlg.title"), `<input class="input" name="title" maxlength="120" placeholder="${esc(t("tf.dlg.titlePh"))}">`)
      + field(t("tf.dlg.type"), typeSelect("feature")) + field(t("tf.dlg.prio"), prioSelect("P2"))
      + field(t("tf.dlg.desc"), `<textarea class="textarea" name="desc" rows="4" placeholder="${esc(t("tf.dlg.descPh"))}"></textarea>`)
      + (canWrite() ? "" : `<div class="note">${esc(t("tf.guard.token"))}</div>`), t("tf.act.create"), (dlg) =>
      act("/api/task/new", { moduleId: mid, title: dlg.querySelector('[name="title"]').value.trim(), type: dlg.querySelector('[name="type"]').value, priority: getP(),
        description: dlg.querySelector('[name="desc"]').value.trim() }, t("tf.op.new", { module: m.name })),
    { validate: (dlg) => canWrite() && dlg.querySelector('[name="title"]').value.trim().length > 0 });
    const dlg = document.querySelector("#overlay-root .dialog"); if (dlg) getP = wirePrio(dlg, "P2");
  },
  "tf-dispatch": async () => {
    const { m, tk } = cur();
    let runners = [];
    try { runners = runnersCache = await app.api.get("/api/runners"); } catch (e) { toast("error", t("tf.run.noRunners"), String(e.message || e)); return; }
    const first = runners.find((r) => r.available) || null;
    const list = runners.length ? `<div class="runner-list">${runners.map((r) => `<label class="runner ${r.available ? "" : "off"}"><input type="radio" name="runner" value="${esc(r.key)}" ${r === first ? "checked" : ""} ${r.available ? "" : "disabled"}>
        <span class="grow"><b>${esc(r.label)}</b> <span class="mono faint">${esc(r.key)}</span>${r.readOnly ? ` <span class="badge plain">${esc(t("tf.run.readOnly"))}</span>` : ""}
        ${r.warning || !r.available ? `<div class="runner-warn">${icon("warning", "inline-ic")}${esc(r.warning || t("tf.run.unavailable"))}</div>` : ""}</span></label>`).join("")}</div>`
      : `<div class="faint">${esc(t("tf.run.noRunners"))}</div>`;
    dialog(t("tf.dlg.run"), `${m.name} · ${tk.title}`, list + field(t("tf.dlg.instructions"), `<textarea class="textarea" name="ins" rows="5" placeholder="${esc(t("tf.dlg.instructionsPh"))}"></textarea>`)
      + `<div class="note">${esc(t("tf.dlg.runNote"))}</div>`, t("tf.act.runOk"), async (dlg) => {
      const sel = dlg.querySelector('[name="runner"]:checked');
      const r = await act("/api/run/start", { moduleId: m.id, taskId: tk.id, runner: sel.value, instructions: dlg.querySelector('[name="ins"]').value.trim() }, t("tf.op.run", { task: tk.title, runner: sel.value }));
      if (r && r.ok && r.runId) openRun(r.runId, m.id, tk.id);
    }, { validate: (dlg) => !!dlg.querySelector('[name="runner"]:checked') });
  },
  "tf-open-run": (el) => { const run = (app.state.runs || []).find((r) => r.runId === el.dataset.id); openRun(el.dataset.id, run && run.moduleId, run && run.taskId); },
  "tf-run-cancel": (el) => runOp("task", "/api/run/cancel", { runId: el.dataset.id }, t("tf.op.cancel")),
  "tf-run-push": (el) => runOp("task", "/api/run/push", { runId: el.dataset.id }, t("tf.op.push")),
  "tf-run-discard": (el) => dialog(t("tf.dlg.discard"), "", `<div class="note">${esc(t("tf.dlg.discardBody"))}</div>`, t("tf.run.discard"), () =>
    runOp("task", "/api/run/discard", { runId: el.dataset.id }, t("tf.op.discard")).then((r) => { if (r && r.ok) closeTab("run:" + el.dataset.id); }), { danger: true }),
});

// ---------- run log tab ----------
export const openRun = (runId, moduleId, taskId) => openTab({ id: "run:" + runId, kind: "run", params: { runId, moduleId, taskId } });
const logs = new Map(); // runId -> { text, truncated, status }
function runOf(id) { return (app.state.runs || []).find((r) => r.runId === id) || null; }
registerKind("run", {
  icon: "robot", iconCls: "c-green",
  title: (tab) => { const r = runOf(tab.params.runId); return r ? `${r.runner} · ${r.taskId}` : tab.params.runId; },
  desc: (tab) => { const r = runOf(tab.params.runId); return r ? t("tf.run.status." + r.status) : ""; },
  crumbs: (tab) => [t("tf.run.crumb"), tab.params.runId],
  load(tab) {
    const id = tab.params.runId;
    app.api.get("/api/run/log", { runId: id }).then((d) => {
      const L = logs.get(id) || { text: "", status: null };
      if (!L.text || d.text.length >= L.text.length) L.text = d.text;
      L.truncated = d.truncated; logs.set(id, L);
      tab.fresh = true; tab._last = null; requestRender();
    }).catch((e) => { tab.err = e.message || String(e); tab._last = null; requestRender(); });
  },
  render(tab) {
    const r = runOf(tab.params.runId);
    const { m, tk } = r ? find(r.moduleId, r.taskId) : {};
    const st = r ? r.status : (logs.get(tab.params.runId) || {}).status || "running";
    return `<div class="runview"><div class="doc-head">${runPulse({ status: st })}${icon("robot")}<span class="dh-path">${esc(r ? runnerLabel(r.runner) : tab.params.runId)}</span>
        <span class="badge st-${esc(st === "succeeded" ? "done" : st === "failed" ? "blocked" : st === "cancelled" ? "todo" : "doing")}">${esc(t("tf.run.status." + st))}</span>
        ${tk ? `<a href="#" data-action="tf-open" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}">${esc(m.name)} · ${esc(tk.title)}</a>` : ""}<span class="grow"></span>
        ${tk && tk.pr ? `<a class="btn secondary sm" href="${esc(tk.pr.url)}" target="_blank" rel="noopener">${icon("pr")}PR #${tk.pr.number}</a>` : ""}
        ${st === "running" ? `<button class="btn danger sm" data-action="tf-run-cancel" data-id="${esc(tab.params.runId)}">${icon("close")}${esc(t("tf.run.stop"))}</button>` : ""}
        ${st === "succeeded" && tk && !tk.pr ? `<button class="btn secondary sm" data-action="tf-run-push" data-id="${esc(tab.params.runId)}">${icon("push")}${esc(t("tf.run.push"))}</button>` : ""}
        ${st !== "running" ? `<button class="btn secondary sm" data-action="tf-run-discard" data-id="${esc(tab.params.runId)}">${icon("trash")}${esc(t("tf.run.discard"))}</button>` : ""}</div>
      ${r ? `<div class="run-meta faint"><span class="mono">${esc(r.branch || "")}</span><span class="mono">${esc(r.worktree || "")}</span><span>${esc(t("tf.run.commits", { n: r.commits || 0 }))}</span>${relSpan(r.startedAt, t("tf.run.started"), "")}</div>` : ""}
      ${st === "succeeded" && tk && tk.status === "review" ? `<div class="banner attention" style="margin:10px 16px 0">${icon("pass")}<div class="b-body"><b>${esc(t("tf.run.autoSubmitted"))}</b><br>${esc(t("tf.reviewHint"))}</div></div>` : ""}
      ${st === "failed" || (st === "succeeded" && r && !r.commits) ? `<div class="banner warn" style="margin:10px 16px 0">${icon("warning")}<div class="b-body">${esc(t("tf.run.noSubmit"))}</div></div>` : ""}
      ${tab.err ? `<div class="banner error" style="margin:10px 16px 0">${icon("error")}<div class="b-body">${esc(tab.err)}</div></div>` : ""}
      <pre class="run-log" data-preserve data-key="log-${esc(tab.params.runId)}"></pre></div>`;
  },
  mount(tab, pane) {
    const pre = pane.querySelector(".run-log");
    if (!pre) return;
    const L = logs.get(tab.params.runId);
    if (tab.fresh && L) { pre.textContent = (L.truncated ? t("tf.run.truncated") + "\n" : "") + L.text; tab.fresh = false; pre.scrollTop = pre.scrollHeight; }
  },
});
app.on("run", (ev) => {
  const L = logs.get(ev.runId) || { text: "", status: null };
  if (ev.chunk) L.text += ev.chunk;
  if (L.text.length > 400000) L.text = L.text.slice(-300000);
  L.status = ev.status; logs.set(ev.runId, L);
  const pre = document.querySelector(`.ed-pane:not([hidden]) .run-log[data-key="log-${CSS.escape(ev.runId)}"]`) || document.querySelector(`.run-log[data-key="log-${CSS.escape(ev.runId)}"]`);
  if (pre && ev.chunk) {
    const stick = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8;
    pre.appendChild(document.createTextNode(ev.chunk));
    if (stick) pre.scrollTop = pre.scrollHeight;
  }
  if (ev.status !== "running") requestRender();
});

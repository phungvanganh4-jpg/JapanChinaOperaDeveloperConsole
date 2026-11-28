// Source control view (VS Code SCM look): commit box with agent picker, staged/unstaged lists, sync controls,
// outgoing/incoming commits. The push control only opens the push preview tab (explicit confirmation lives there).
import { app } from "./store.js";
import { registerView, pane } from "./layout.js";
import { registerActions, requestRender, runOp, toast } from "./core.js";
import { openDiff, openCommit, openPush } from "./commands.js";
import { icon } from "./icons.js";
import { esc, basename, dirname, KIND_LETTER, kindLabel, pname } from "./util.js";
import { pairAvatar } from "./members.js";
import { planBanner } from "./plan.js";
import { t, th } from "./t.js";

let busy = false;
const isImg = (p) => /\.(png|jpe?g|gif|webp)$/i.test(p);

function fileRow(c, staged) {
  const letter = KIND_LETTER[c.kind] || "M";
  const id = `diff:${staged ? 1 : 0}:${c.path}`;
  const sel = app.ui.active === id;
  const tip = `${c.origPath ? c.origPath + " → " : ""}${c.path} · ${kindLabel(c.kind)}${c.staged && c.unstaged ? " · " + t("scm.partial") : ""}`;
  return `<div class="row file-row ${c.kind} ${sel ? "selected" : ""}" style="padding-left:20px" data-key="f${staged ? 1 : 0}-${esc(c.path)}" data-fx="chg:${esc(c.path)}"
      data-action="scm-open" data-dbl="scm-open-pin" data-path="${esc(c.path)}" data-staged="${staged ? 1 : 0}" tabindex="0" title="${esc(tip)}">
    <span class="ficon">${icon(isImg(c.path) ? "texture" : "file")}</span><span class="fname git-${letter}">${esc(basename(c.path))}</span><span class="fdir">${esc(dirname(c.path))}</span>
    <span class="end"><span class="hover-actions">
      <button class="icon-btn" data-action="scm-open-pin" data-path="${esc(c.path)}" data-staged="${staged ? 1 : 0}" title="${esc(t("scm.openDiff"))}">${icon("diff")}</button>
      ${staged ? `<button class="icon-btn" data-action="scm-unstage" data-path="${esc(c.path)}" title="${esc(t("scm.unstage"))}">${icon("minus")}</button>`
        : `<button class="icon-btn" data-action="scm-stage" data-path="${esc(c.path)}" title="${esc(t("scm.stage"))}">${icon("plus")}</button>`}</span>
      ${c.modules.length ? `<span class="faint hide-on-hover ell" style="font-size:11px;max-width:64px" title="${esc(c.modules.map((m) => app.mod(m)?.name || m).join(", "))}">${esc(app.mod(c.modules[0])?.name || "")}${c.modules.length > 1 ? "+" : ""}</span>` : ""}
      <span class="git-letter git-${letter}" title="${esc(kindLabel(c.kind))}">${letter}</span></span></div>`;
}

function commitRow(c) {
  return `<div class="row commit-row" style="padding-left:20px" data-key="c-${esc(c.sha)}" data-fx="c:${esc(c.sha)}" data-action="open-commit" data-sha="${esc(c.sha)}" tabindex="0"
      title="${esc(`${c.sha}\n${c.subject}\n${c.authorName} <${c.authorEmail}>${c.agent ? "\nAgent: " + pname(c.agent) : ""}`)}">
    <span class="ficon">${icon("commit")}</span><span class="label grow">${esc(c.subject)}</span>
    <span class="end">${pairAvatar(c.person, [c.agent])}<span class="mono faint" style="font-size:11.5px">${esc(c.short)}</span></span></div>`;
}

registerView("scm", {
  title: t("scm.title"), icon: "scm", kbd: "Ctrl+Shift+G",
  badge: () => { const n = app.state.local.changes.length; return n ? { text: String(n) } : null; },
  actions: () => `<button class="icon-btn" data-action="git-fetch" title="${esc(t("scm.fetch"))}">${icon("fetch")}</button>
    <button class="icon-btn" data-action="git-pull" title="${esc(t("scm.pull"))}">${icon("pull")}</button>
    <button class="icon-btn" data-action="open-push" title="${esc(t("scm.pushPreview"))}">${icon("push")}</button>`,
  render() {
    const s = app.state, l = s.local;
    const staged = l.changes.filter((c) => c.staged);
    const unstaged = l.changes.filter((c) => c.unstaged);
    const agents = Object.values(s.people).filter((p) => p.kind === "agent");
    const msgOk = app.scmMsg.trim().length > 0;
    const canCommit = staged.length > 0 && msgOk && !busy && !l.conflicts;
    const why = l.conflicts ? t("scm.commitBlockedConflicts") : !staged.length ? t("scm.commitNeedStaged") : !msgOk ? t("scm.commitNeedMsg") : t("scm.commitTip", { n: staged.length, branch: l.branch || "HEAD" });
    const box = `<div class="scm-box">
      <textarea id="scm-msg" class="textarea" rows="3" spellcheck="false" data-input="scm-msg" data-keydown="scm-msg-key" aria-label="${esc(t("scm.msgAria"))}"
        placeholder="${esc(t("scm.msgPlaceholder", { branch: l.branch || "HEAD" }))}">${esc(app.scmMsg)}</textarea>
      <div class="scm-row"><span class="faint" style="font-size:12px;white-space:nowrap">${icon("robot", "inline-ic")}${th("scm.agentLabel")}</span>
        <select class="select" data-change="scm-agent" title="${esc(t("scm.agentTip"))}" aria-label="${esc(t("scm.agentLabel"))}">
          <option value="" ${!app.ui.scmAgent ? "selected" : ""}>${esc(t("scm.agentNone"))}</option>
          ${agents.map((a) => `<option value="${esc(a.key)}" ${app.ui.scmAgent === a.key ? "selected" : ""}>${esc(a.display)}${a.engine ? ` · ${esc(a.engine)}` : ""}</option>`).join("")}</select></div>
      <button class="btn block" data-action="scm-commit" ${canCommit ? "" : "disabled"} title="${esc(why)}">${busy ? icon("sync", "spin") : icon("check")}${esc(t("scm.commit"))}</button>
      <div class="scm-sync" data-fx="sync-ab">
        <button class="btn secondary" data-action="git-pull" ${l.behind ? "" : "disabled"} title="${esc(t("scm.pullTip", { n: l.behind, upstream: l.upstream || "—" }))}">${icon("pull")}${esc(t("scm.pullBtn", { n: l.behind }))}</button>
        <button class="btn secondary" data-action="open-push" title="${esc(t("scm.pushTip", { n: l.ahead, upstream: l.upstream || "—" }))}">${icon("push")}${esc(t("scm.pushBtn", { n: l.ahead }))}</button></div>
      ${planBanner()}${!s.plan && s.roadmap.dirty ? `<div class="faint" style="font-size:11.5px">${icon("info", "inline-ic")}${esc(t("scm.roadmapDirty", { file: s.roadmap.path }))}</div>` : ""}
    </div>`;
    const stagedPane = pane("scm-staged", t("scm.staged"), staged.map((c) => fileRow(c, true)).join("") || `<div class="empty" style="padding:4px 20px">${esc(t("scm.stagedEmpty"))}</div>`,
      { count: staged.length, actions: staged.length ? `<button class="icon-btn" data-action="scm-unstage-all" title="${esc(t("scm.unstageAll"))}">${icon("minus")}</button>` : "" });
    const changesPane = pane("scm-changes", t("scm.changes"), unstaged.map((c) => fileRow(c, false)).join("") || `<div class="empty" style="padding:4px 20px">${esc(t("scm.changesEmpty"))}</div>`,
      { count: unstaged.length, actions: unstaged.length ? `<button class="icon-btn" data-action="scm-stage-all" title="${esc(t("scm.stageAll"))}">${icon("plus")}</button>` : "" });
    const out = pane("scm-out", t("scm.outgoing", { n: l.ahead }), l.outgoing.map(commitRow).join("") || `<div class="empty" style="padding:4px 20px">${esc(t("scm.outgoingEmpty"))}</div>`, { open: true });
    const inc = pane("scm-in", t("scm.incoming", { n: l.behind }), l.incoming.map(commitRow).join("") || `<div class="empty" style="padding:4px 20px">${esc(t("scm.incomingEmpty"))}</div>`, { open: l.behind > 0 });
    return pane("scm-main", s.repo.name, box + stagedPane + changesPane, { actions: `<span class="faint" style="font-weight:400;text-transform:none">${icon("branch", "inline-ic")}${esc(l.branch || "HEAD")}</span>` }) + out + inc;
  },
});

async function op(kind, path, body, title) {
  busy = true; requestRender();
  try { return await runOp(kind, path, body, title); } finally { busy = false; requestRender(); }
}

registerActions({
  "scm-open": (el) => openDiff(el.dataset.path, el.dataset.staged === "1", true),
  "scm-open-pin": (el, ev) => { if (ev) ev.stopPropagation(); openDiff(el.dataset.path, el.dataset.staged === "1", false); },
  "scm-stage": (el, ev) => { ev && ev.stopPropagation(); return op("stage", "/api/stage", { paths: [el.dataset.path] }, t("scm.op.stage", { file: basename(el.dataset.path) })); },
  "scm-unstage": (el, ev) => { ev && ev.stopPropagation(); return op("unstage", "/api/unstage", { paths: [el.dataset.path] }, t("scm.op.unstage", { file: basename(el.dataset.path) })); },
  "scm-stage-all": (el, ev) => {
    ev && ev.stopPropagation();
    const paths = app.state.local.changes.filter((c) => c.unstaged).map((c) => c.path);
    if (paths.length) return op("stage", "/api/stage", { paths }, t("scm.op.stageAll", { n: paths.length }));
  },
  "scm-unstage-all": (el, ev) => {
    ev && ev.stopPropagation();
    const paths = app.state.local.changes.filter((c) => c.staged).map((c) => c.path);
    if (paths.length) return op("unstage", "/api/unstage", { paths }, t("scm.op.unstageAll", { n: paths.length }));
  },
  "scm-msg": (el) => {
    const before = app.scmMsg.trim().length > 0;
    app.scmMsg = el.value;
    if (before !== (app.scmMsg.trim().length > 0)) requestRender();
  },
  "scm-msg-key": (el, ev) => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); commit(); } },
  "scm-agent": (el) => { app.ui.scmAgent = el.value; app.saveUi(); },
  "scm-commit": () => commit(),
});

async function commit() {
  const msg = app.scmMsg.trim();
  const staged = app.state.local.changes.filter((c) => c.staged);
  if (!staged.length) { toast("warn", t("scm.commitNeedStaged")); return; }
  if (!msg) { toast("warn", t("scm.commitNeedMsg")); document.getElementById("scm-msg")?.focus(); return; }
  const res = await op("commit", "/api/commit", { message: msg, agent: app.ui.scmAgent || null }, t("scm.op.commit"));
  if (res && res.ok) {
    app.scmMsg = "";
    const ta = document.getElementById("scm-msg");
    if (ta) ta.value = "";
    requestRender();
  }
}
export { openPush, openCommit };

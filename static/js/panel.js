// Bottom panel: output (log events), git ops (op events + output), problems (derived sync/repo problems with fix hints).
import { app } from "./store.js";
import { addRegion, requestRender, registerActions, onAfterRender } from "./core.js";
import { icon } from "./icons.js";
import { esc, clock, abs, relSpan } from "./util.js";
import { t, th } from "./t.js";

const code = (s) => `<code>${esc(s)}</code>`;
const faint = (s) => (s ? `<br><span class="faint">${esc(s)}</span>` : "");

/** Problems derived from the snapshot (and the event-stream connection). Each: {sev, msg (html), hint (html), action?} */
export function problems(s = app.state) {
  const out = [];
  if (!s) return out;
  const P = (sev, msg, hint, action) => out.push({ sev, msg, hint, action });
  const sy = s.sync;
  const l = s.local;
  if (s.auth && s.auth.needsSetup) P("warn", th("panel.prob.authSetup"), th("panel.prob.authSetupHint", { file: code("local.json") }));
  if (app.conn === "reconnecting") P("warn", th("panel.prob.sse"), th("panel.prob.sseHint", { cmd: code("python server.py") }));
  if (sy.status === "auth_required") P("error", th("panel.prob.auth"), th("panel.prob.authHint", { cmd: code("gh auth login"), fetch: code("git fetch") }) + faint(sy.lastError), { label: t("panel.prob.fetch"), act: "git-fetch" });
  if (sy.status === "offline") P("warn", th("panel.prob.offline"), th("panel.prob.offlineHint", { n: sy.pollSeconds }) + faint(sy.lastError), { label: t("panel.prob.retry"), act: "git-fetch" });
  if (sy.status === "error") P("error", th("panel.prob.error"), (sy.lastError ? esc(sy.lastError) + "<br>" : "") + th("panel.prob.errorHint"), { label: t("panel.prob.retry"), act: "git-fetch" });
  if (sy.api.mode === "token" && !sy.api.ok) P("warn", th("panel.prob.api"), (sy.api.error ? esc(sy.api.error) + "<br>" : "") + th("panel.prob.apiHint"));
  const rl = sy.api.rateLimit;
  if (rl && rl.remaining < rl.limit * 0.1) P("warn", th("panel.prob.rate", { remaining: rl.remaining, limit: rl.limit }), th("panel.prob.rateHint", { time: esc(abs(rl.resetAt)) }));
  if (l.conflicts) P("error", th("panel.prob.conflicts"), th("panel.prob.conflictsHint"));
  if (l.detached) P("warn", th("panel.prob.detached"), th("panel.prob.detachedHint", { cmd: code("git switch " + s.repo.defaultBranch) }));
  if (l.ahead > 0 && l.behind > 0) P("warn", th("panel.prob.diverged", { upstream: esc(l.upstream), ahead: l.ahead, behind: l.behind }), th("panel.prob.divergedHint", { cmd: code("git pull --rebase") }), { label: t("panel.prob.pushPreview"), act: "open-push" });
  else if (l.behind > 0) P("info", th("panel.prob.behind", { upstream: esc(l.upstream), n: l.behind }), th("panel.prob.behindHint"), { label: t("panel.prob.pull"), act: "git-pull" });
  if (sy.remoteHead && sy.localTrackingHead && sy.remoteHead !== sy.localTrackingHead) P("info", th("panel.prob.tracking"), th("panel.prob.trackingHint"), { label: t("panel.prob.fetch"), act: "git-fetch" });
  if (!l.identity.person) P("warn", th("panel.prob.identity", { name: esc(l.identity.name), email: esc(l.identity.email) }), th("panel.prob.identityHint", { file: code("config.json"), key: code("people") }));
  if (s.roadmap.source !== "remote") P("info", th(s.roadmap.source === "local" ? "panel.prob.roadmapLocal" : "panel.prob.roadmapDraft"), s.roadmap.note ? esc(s.roadmap.note) : th("panel.prob.roadmapHint", { file: code(s.roadmap.path) }));
  if (s.roadmap.dirty) P("info", th("panel.prob.roadmapDirty", { file: esc(s.roadmap.path) }), th("panel.prob.roadmapDirtyHint"), { label: t("panel.prob.openScm"), act: "show-scm" });
  return out;
}

const OP_ICON = { running: `<span class="spin" style="display:inline-flex;color:var(--info)">${icon("sync")}</span>`, ok: `<span style="color:var(--ok)">${icon("pass")}</span>`, error: `<span style="color:var(--err)">${icon("error")}</span>` };
const SRC = ["", "git", "github", "poller", "op", "server"];
let stick = true;
let seq = 0;

addRegion({
  name: "panel", el: () => document.getElementById("panel-content"),
  html: () => {
    if (!app.ui.panelOpen) return "";
    const tab = app.ui.panelTab;
    const probs = problems();
    const errs = probs.filter((p) => p.sev === "error").length;
    const running = [...app.ops.values()].filter((o) => o.status === "running").length;
    const T = (id, label, count, cls = "") => `<button class="ptab ${tab === id ? "active" : ""}" data-action="panel-tab" data-id="${id}" role="tab" aria-selected="${tab === id}">${esc(label)}${count ? `<span class="count ${cls}">${count}</span>` : ""}</button>`;
    let tools = "";
    if (tab === "output") tools = `<select class="select" data-change="out-filter" title="${esc(t("panel.output.filterTip"))}" style="height:22px">${SRC.map((s) => `<option value="${s}" ${app.ui.outFilter === s ? "selected" : ""}>${esc(s || t("panel.output.allSources"))}</option>`).join("")}</select>
      <button class="icon-btn" data-action="out-clear" title="${esc(t("panel.output.clear"))}">${icon("trash")}</button>`;
    if (tab === "ops") tools = `<button class="icon-btn" data-action="ops-clear" title="${esc(t("panel.ops.clear"))}">${icon("trash")}</button>`;
    return `<div class="panel-head"><div class="ptabs" role="tablist">${T("output", t("panel.tab.output"), 0)}${T("ops", t("panel.tab.ops"), running || app.ops.size || 0)}${T("problems", t("panel.tab.problems"), probs.length, errs ? "err" : "")}</div>
      <div class="grow"></div><div class="actions">${tools}
      <button class="icon-btn" data-action="panel-max" title="${esc(t(app.ui.panelMax ? "panel.restore" : "panel.maximize"))}">${icon(app.ui.panelMax ? "restore" : "maximize")}</button>
      <button class="icon-btn" data-action="toggle-panel" title="${esc(t("panel.close"))}">${icon("close")}</button></div></div>
      <div class="panel-body" data-key="pb-${tab}" id="panel-body">${tab === "output" ? outputHtml() : tab === "ops" ? opsHtml() : problemsHtml(probs)}</div>`;
  },
});

function outputHtml() {
  const f = app.ui.outFilter;
  const lines = app.logs.filter((e) => !f || e.source === f).slice(-500);
  if (!lines.length) return `<div class="panel-empty">${th("panel.output.empty")}</div>`;
  return lines.map((e) => {
    if (!e._k) e._k = "l" + (++seq);
    return `<div class="out-line l-${esc(e.level)}" data-key="${e._k}"><span class="t" title="${esc(abs(e.ts))}">[${esc(clock(e.ts))}]</span><span class="lv">${esc(e.level)}</span><span class="src">${esc(e.source)}</span><span class="msg">${esc(e.message)}</span></div>`;
  }).join("");
}
function opsHtml() {
  const ops = [...app.ops.values()].reverse();
  if (!ops.length) return `<div class="panel-empty">${th("panel.ops.empty")}</div>`;
  return ops.map((o) => {
    const k = "op:" + o.id;
    const open = app.ui.expanded[k] ?? (o.status !== "ok");
    const kind = ["fetch", "pull", "stage", "unstage", "commit", "push", "task", "vanilla", "auth"].includes(o.kind) ? t("panel.ops.kind." + o.kind) : o.kind;
    return `<div class="op-row" data-key="${esc(k)}"><div class="row" style="height:26px;padding-left:12px" data-action="toggle-op" data-id="${esc(o.id)}" data-open="${open ? 1 : 0}" tabindex="0" aria-expanded="${open}">
      <span class="twist ${open ? "open" : ""}">${icon("chevR")}</span>${OP_ICON[o.status] || ""}<span class="op-kind">${esc(kind)}</span>
      <span class="label" style="font-family:var(--font)">${esc(o.title)}</span><span class="end">${relSpan(o.updatedAt, "", "faint")}</span></div>
      ${open ? `<pre>${esc(o.output || t(o.status === "running" ? "panel.ops.running" : "panel.ops.noOutput"))}</pre>` : ""}</div>`;
  }).join("");
}
function problemsHtml(probs) {
  if (!probs.length) return `<div class="panel-empty">${icon("pass")} ${th("panel.prob.none")}</div>`;
  const ic = { error: `<span style="color:var(--err)">${icon("error")}</span>`, warn: `<span style="color:var(--warn)">${icon("warning")}</span>`, info: `<span style="color:var(--info)">${icon("info")}</span>` };
  return probs.map((p, i) => `<div class="prob" data-key="pr${i}">${ic[p.sev]}<div class="grow"><div>${p.msg}</div><div class="hint">${p.hint || ""}</div></div>
    ${p.action ? `<button class="btn secondary" style="height:22px" data-action="${p.action.act}">${esc(p.action.label)}</button>` : ""}</div>`).join("");
}

onAfterRender(() => {
  const b = document.getElementById("panel-body");
  if (!b) return;
  if (!b._bound) { b._bound = true; b.addEventListener("scroll", () => { stick = b.scrollTop + b.clientHeight >= b.scrollHeight - 4; }); stick = true; }
  if (stick && app.ui.panelTab === "output") b.scrollTop = b.scrollHeight;
});

app.on("log", () => { if (app.ui.panelOpen && app.ui.panelTab === "output") requestRender(); });
app.on("op", () => requestRender());

registerActions({
  "panel-tab": (el) => { app.ui.panelTab = el.dataset.id; app.saveUi(); requestRender(); },
  "panel-max": () => { app.ui.panelMax = !app.ui.panelMax; app.saveUi(); requestRender(); },
  "out-filter": (el) => { app.ui.outFilter = el.value; app.saveUi(); requestRender(); },
  "out-clear": () => { app.logs.length = 0; requestRender(); },
  "ops-clear": () => { for (const [k, o] of app.ops) if (o.status !== "running") app.ops.delete(k); requestRender(); },
  "toggle-op": (el) => { app.ui.expanded["op:" + el.dataset.id] = el.dataset.open !== "1"; requestRender(); },
});

// Dashboard tab: overall progress, who is working on what, module cards per mod, recent activity, GitHub sync verdict.
import { app } from "./store.js";
import { registerKind } from "./tabs.js";
import { icon } from "./icons.js";
import { esc, relSpan, avatar, avatarStack, regionChip, moduleChip, statusBadge, pname, person, TASK_ORDER, taskLabel, statusLabel, ms, byline, shaChip, abs } from "./util.js";
import { t, th } from "./t.js";
import { apiCta } from "./account.js";
import { syncInfo } from "./statusbar.js";
import { membersOf, pairAvatar, pairStack, moduleEntries, agentSquares, agentState, isIdleAgent, idleAgents } from "./members.js";
import { registerActions, requestRender } from "./core.js";
import { myTasksPanel } from "./taskflow.js";
import { decisionsCard, aiDoingCard } from "./localwork.js";

const ACT_ICON = { commit: "commit", branch_created: "branch", branch_deleted: "trash", branch_updated: "push", force_push: "warning", pr: "pr", issue: "issue" };
export const actIcon = (type) => ACT_ICON[type] || "circle";

/** One small segment per task, colored by status: a dense mini-kanban. Each segment has its own tooltip. */
export function taskSegs(m) {
  return `<span class="segs" role="img" aria-label="${esc(t("common.progressTip", { done: m.progress.done, total: m.progress.total, pct: Math.round((100 * m.progress.done) / (m.progress.total || 1)) }))}">${m.tasks.map((tk) =>
    `<i class="tseg st-${esc(tk.status)}" title="${esc(`${tk.title} · ${taskLabel(tk.status)}${tk.owner ? " · " + pname(tk.owner) : ""}${tk.agent ? " · " + pname(tk.agent) : ""}`)}"></i>`).join("")}</span>`;
}

function statusCounts(s) {
  const c = Object.fromEntries(TASK_ORDER.map((k) => [k, 0]));
  for (const m of s.modules) for (const tk of m.tasks) c[tk.status] = (c[tk.status] || 0) + 1;
  return c;
}

function syncCard(s) {
  const si = syncInfo(s);
  const sy = s.sync;
  const same = sy.remoteHead && sy.remoteHead === sy.localTrackingHead;
  const verdict = si.ok && same ? t("dashboard.sync.match") : si.level === "ok" ? t("dashboard.sync.catchingUp") : t("dashboard.sync.mismatch");
  const row = (k, v) => `<div class="kv"><span class="k">${esc(k)}</span><span class="v">${v}</span></div>`;
  const head = (sha) => (sha ? shaChip(sha) : `<span class="faint">—</span>`);
  return `<section class="card sync-card lv-${si.level}" data-fx="remote">
    <div class="sync-verdict">${icon(si.ok && same ? "pass" : si.level === "error" ? "error" : si.level === "warn" ? "warning" : "sync", si.spin ? "spin" : "")}<div><div class="sv-title">${esc(verdict)}</div><div class="sv-sub">${esc(si.text)}</div></div></div>
    ${row(t("dashboard.sync.remoteHead", { branch: s.repo.defaultBranch }), head(sy.remoteHead))}
    ${row(t("dashboard.sync.trackingHead"), head(sy.localTrackingHead) + (same ? ` <span class="ok-tick">${icon("check")}</span>` : ""))}
    ${row(t("dashboard.sync.lastCheck"), relSpan(sy.lastRemoteCheckAt))}
    ${row(t("dashboard.sync.lastFetch"), relSpan(sy.lastFetchAt))}
    ${row(t("dashboard.sync.poll"), esc(t("dashboard.sync.pollValue", { n: sy.pollSeconds })))}
    ${row(t("dashboard.sync.api"), esc(sy.api.mode === "none" ? t("dashboard.sync.apiNone") : sy.api.rateLimit ? t("dashboard.sync.apiToken", { remaining: sy.api.rateLimit.remaining, limit: sy.api.rateLimit.limit }) : t("dashboard.sync.apiOn")) + (sy.api.mode === "none" ? apiCta(true) : ""))}
    ${row(t("dashboard.sync.roadmap"), esc(t("dashboard.sync.roadmap." + s.roadmap.source)))}
    ${sy.lastError ? `<div class="sync-err">${esc(sy.lastError)}</div>` : ""}
    <div class="card-actions"><button class="btn secondary" data-action="git-fetch">${icon("fetch")}${th("dashboard.sync.fetch")}</button></div>
  </section>`;
}

function kpis(s) {
  const c = statusCounts(s);
  const total = Object.values(c).reduce((a, b) => a + b, 0) || 1;
  const pct = Math.round((100 * s.summary.tasksDone) / (s.summary.tasks || 1));
  const segs = TASK_ORDER.filter((k) => c[k]).sort((a, b) => ["done", "review", "doing", "blocked", "todo"].indexOf(a) - ["done", "review", "doing", "blocked", "todo"].indexOf(b));
  const active = s.branches.filter((b) => !b.isDefault && !b.merged);
  const l = s.local;
  return `<section class="kpis">
    <div class="kpi kpi-main" data-fx="sum">
      <div class="kpi-label">${th("dashboard.kpi.overall")}</div>
      <div class="kpi-hero"><span class="num">${pct}</span><span class="unit">%</span><span class="kpi-sub">${esc(t("dashboard.kpi.tasksDone", { done: s.summary.tasksDone, total: s.summary.tasks }))}</span></div>
      <div class="stack-bar">${segs.map((k) => `<i class="st-${k}" style="flex-basis:${(100 * c[k]) / total}%" title="${esc(t("dashboard.kpi.segTip", { status: taskLabel(k), n: c[k] }))}"></i>`).join("")}</div>
      <div class="legend">${segs.map((k) => `<span class="lg"><span class="dot st-${k}"></span>${esc(taskLabel(k))} <b>${c[k]}</b></span>`).join("")}</div>
    </div>
    <div class="kpi"><div class="kpi-label">${th("dashboard.kpi.modules")}</div><div class="kpi-hero"><span class="num">${s.summary.modulesDone}</span><span class="unit">/ ${s.summary.modules}</span></div>
      <div class="kpi-foot">${["active", "review", "blocked", "planned"].map((st) => { const n = s.modules.filter((m) => m.status === st).length; return n ? `<span class="lg"><span class="dot st-${st}"></span>${esc(statusLabel(st))} ${n}</span>` : ""; }).join("")}</div></div>
    <div class="kpi"><div class="kpi-label">${th("dashboard.kpi.people")}</div><div class="kpi-hero"><span class="num">${s.summary.activePeople.filter((k) => s.people[k] && s.people[k].kind === "human").length}</span><span class="unit">${th("dashboard.kpi.peopleUnit")}</span></div>
      <div class="kpi-foot">${pairStack(s.summary.activePeople.map((k) => (s.people[k] && s.people[k].kind === "agent" ? { agent: k } : { person: k })), 6)}<span>${esc(t("members.agentCount", { n: s.summary.activePeople.filter((k) => s.people[k] && s.people[k].kind === "agent").length }))}</span></div></div>
    <div class="kpi"><div class="kpi-label">${th("dashboard.kpi.branches")}</div><div class="kpi-hero"><span class="num">${active.length}</span><span class="unit">${th("dashboard.kpi.branchesUnit")}</span></div>
      <div class="kpi-foot">${esc(t("dashboard.kpi.prs", { n: s.pulls.filter((p) => p.state === "open").length }))}</div></div>
  </section>`;
}

function taskRefs(keys) {
  return keys.map((key) => { const [mid, tid] = key.split("/"); const m = app.mod(mid); const tk = m && m.tasks.find((x) => x.id === tid); return m && tk ? { m, tk } : null; }).filter(Boolean);
}
function workLines(refs, modules) {
  if (refs.length) return refs.map(({ m, tk }) => `<div class="work" data-fx="task:${esc(m.id)}/${esc(tk.id)}"><span class="dot st-${esc(tk.status)}" title="${esc(taskLabel(tk.status))}"></span><a href="#" data-action="open-module-pinned" data-id="${esc(m.id)}" class="wm">${esc(m.name)}</a><span class="wt">${esc(tk.title)}</span></div>`).join("");
  if (modules.length) return `<div class="pc-now">${modules.map(moduleChip).join("")}</div>`;
  return "";
}
const branchChips = (names) => (names.length ? `<div class="pc-now">${names.map((b) => `<span class="chip branch" title="${esc(b)}">${icon("branch")}${esc(b.split("/").slice(1).join("/") || b)}</span>`).join("")}</div>` : "");
const isLive = (iso) => iso && Date.now() - ms(iso) < 15 * 60000;

/** Second level: one card per agent, shown to the right of its human (or in the unassigned area). */
export function agentCard(w, owner) {
  const p = person(w.agent) || {};
  const work = workLines(taskRefs(w.tasks), w.modules);
  const st = agentState(w);
  return `<div class="acard ${owner ? "" : "unassigned"} ${st}" data-key="ac-${esc(owner || "_")}-${esc(w.agent)}" data-fx="p:${esc(w.agent)}" style="--c:${esc(p.color || "#888")}">
    <div class="ac-head">${avatar(w.agent)}<b>${esc(pname(w.agent))}</b><span class="faint ac-engine">${esc(p.engine || t("common.agent"))}</span><span class="grow"></span><span class="ag-state ${st}">${esc(st === "recent" ? t("members.state.recent", { n: w.commits48h || w.commits7d || 0 }) : t("members.state.assigned"))}</span></div>
    ${work || `<div class="faint">${th("dashboard.who.idle")}</div>`}${branchChips(w.branches)}
    <div class="ac-foot">${relSpan(w.lastActiveAt, "", "faint")}<span class="faint">${esc(t("members.commits7d", { n: w.commits7d }))}</span>${owner ? "" : `<span class="ua-mark">${esc(t("members.unassignedShort"))}</span>`}</div></div>`;
}
export function unassignedHint() {
  return th("members.unassignedHint", { trailer: "<code>Owner: &lt;login&gt;</code>", key: "<code>agentOwners</code>", file: "<code>config.json</code>" });
}

function whoList(s) {
  const { members, unassigned } = membersOf(s);
  const rows = members.map((mb) => {
    const p = person(mb.person) || { display: mb.person };
    const own = workLines(taskRefs(mb.current.tasks), mb.current.modules);
    return `<div class="who-row" data-key="who-${esc(mb.person)}">
      <div class="who-human" data-fx="p:${esc(mb.person)}">${avatar(mb.person, "lg")}<div class="wh-body">
        <div class="pn">${esc(p.display)}${isLive(mb.current.lastActiveAt) ? `<span class="dot live" title="${esc(t("dashboard.who.liveTip"))}"></span>` : ""}<span class="grow"></span>${relSpan(mb.current.lastActiveAt, "", "faint wh-last")}</div>
        <div class="pk">${esc(p.github ? "@" + p.github : t("common.human"))}</div>
        ${own || `<div class="faint wh-idle">${th("dashboard.who.idle")}</div>`}${branchChips(mb.current.branches)}</div></div>
      <div class="who-agents">${mb.agents.filter((w) => !isIdleAgent(w.agent)).map((w) => agentCard(w, mb.person)).join("") || `<span class="faint no-agents">${esc(t("members.noAgents"))}</span>`}</div></div>`;
  }).join("");
  // v13: 「未归属」 is split into 无主 agent (no owner even after inference) and 空闲 agent (owner, but no current requirement)
  const idle = idleAgents(s);
  const ua = (unassigned.length ? `<div class="ua-block" data-key="who-unassigned"><div class="ua-head">${icon("warning")}<b>${esc(t("members.noOwnerTitle"))}</b><span class="faint">${unassignedHint()}</span></div>
    <div class="who-agents flat">${unassigned.map((w) => agentCard(w, null)).join("")}</div></div>` : "")
    + (idle.length ? `<div class="ua-block idle" data-key="who-idle"><div class="ua-head">${icon("clock")}<b>${esc(t("members.idleTitle"))}</b><span class="faint">${esc(t("members.idleHint"))}</span></div>
    <div class="who-agents flat">${idle.map(({ w, owner }) => agentCard(w, owner)).join("")}</div></div>` : "");
  return `<div class="who-list"><div class="who-cols"><span>${th("dashboard.who.colPerson")}</span><span>${th("dashboard.who.colAgents")}</span></div>${rows}</div>${ua}`;
}

function activityList(s, n = 14) {
  if (!s.activity.length) return `<div class="empty">${th("dashboard.activity.empty")}</div>`;
  return `<ul class="act-list">${s.activity.slice(0, n).map((a) => `<li data-key="act-${esc(a.id)}" data-fx="act:${esc(a.id)}" class="act t-${esc(a.type)}" ${a.sha ? `data-action="open-commit" data-sha="${esc(a.sha)}" tabindex="0"` : ""}>
    <span class="act-ic">${icon(actIcon(a.type))}</span><div class="act-body"><div class="act-text">${esc(a.text)}</div>
    <div class="act-meta">${byline(a.person, a.agent)}${a.branch ? ` · <span class="mono">${esc(a.branch)}</span>` : ""}</div></div>${relSpan(a.ts, "", "act-time faint")}</li>`).join("")}</ul>`;
}

export function moduleCard(m) {
  const prs = (app.state.pulls || []).filter((p) => m.pulls.includes(p.number) && p.state === "open").length;
  return `<div class="mcard st-${esc(m.status)}" data-key="mc-${esc(m.id)}" data-fx="mod:${esc(m.id)}" data-action="open-module" data-dbl="open-module-pinned" data-id="${esc(m.id)}" tabindex="0" role="button" title="${esc(m.description)}">
    <div class="mc-top"><span class="mc-name">${esc(m.name)}</span>${statusBadge(m.status)}</div>
    <div class="mc-desc">${esc(m.description)}</div>
    <div class="mc-prog">${taskSegs(m)}<span class="mc-frac">${m.progress.done}/${m.progress.total}</span></div>
    <div class="mc-foot"><span class="mc-regions">${m.regions.map(regionChip).join("")}</span><span class="grow"></span>
      ${m.localChanges ? `<span class="dirty-ind" title="${esc(t("dashboard.card.dirtyTip", { n: m.localChanges }))}">${m.localChanges}</span>` : ""}
      ${m.activeBranches.length ? `<span class="mc-meta" title="${esc(m.activeBranches.join("\n"))}">${icon("branch")}${m.activeBranches.length}</span>` : ""}
      ${prs ? `<span class="mc-meta" title="${esc(t("dashboard.card.prTip", { n: prs }))}">${icon("pr")}${prs}</span>` : ""}
      ${agentSquares(m.id)}${pairStack(moduleEntries(m), 3)}</div>
  </div>`;
}

function moduleGroups(s) {
  return s.groups.map((g) => {
    const mods = g.moduleIds.map((id) => app.mod(id)).filter(Boolean);
    const pct = Math.round((100 * g.progress.done) / (g.progress.total || 1));
    return `<section class="mgroup" data-key="mg-${esc(g.id)}">
      <div class="mg-head" data-fx="grp:${esc(g.id)}"><h3>${esc(g.name)}</h3><code class="faint">${esc(g.path)}</code><span class="mg-desc">${esc(g.description)}</span><span class="grow"></span>
        <span class="mg-prog"><span class="bar ${pct >= 100 ? "done" : ""}" style="width:120px"><i style="width:${pct}%"></i></span><span>${esc(t("dashboard.group.progress", { done: g.progress.done, total: g.progress.total, pct }))}</span></span></div>
      <div class="mgrid">${mods.map(moduleCard).join("")}</div></section>`;
  }).join("");
}

registerKind("dashboard", {
  icon: "dashboard", iconCls: "c-blue",
  title: () => t("dashboard.tab"),
  crumbs: () => [t("dashboard.tab")],
  render() {
    const s = app.state;
    return `<div class="dash">
      <header class="dash-head"><div class="dh-title"><h1>${esc(s.repo.name)} <span>${th("dashboard.title")}</span></h1>
        <div class="dh-sub"><a href="${esc(s.repo.url)}" target="_blank" rel="noopener">${icon("github")}${esc(s.repo.owner)}/${esc(s.repo.name)}</a>
        <span>${icon("branch")}${esc(s.repo.defaultBranch)}</span><span title="${esc(abs(s.generatedAt))}">${esc(t("dashboard.version", { v: s.version }))}</span><a href="#" data-action="open-graph">${icon("branch")}${esc(t("graph.title"))}</a></div></div></header>
      ${decisionsCard()}
      ${kpis(s)}
      <div class="local-line" data-fx="sync-ab">${icon("repo")}${s.local.behind ? `${esc(t("dashboard.local.behind", { n: s.local.behind }))} <button class="btn sm" data-action="git-pull">${esc(t("status.pull"))}</button>` : esc(t("dashboard.local.ok"))}</div>
      ${myTasksPanel()}
      ${aiDoingCard()}
      <div class="dash-row">
        <section class="card who"><div class="card-head"><h2>${th("dashboard.who.title")}</h2><span class="faint">${th("dashboard.who.sub")}</span></div>
          ${whoList(s)}</section>
        ${syncCard(s)}
      </div>
      <div class="dash-section-head"><h2>${th("dashboard.modules.title")}</h2><span class="legend">${["planned", "todo", "doing", "review", "done", "blocked"].filter((k) => k !== "planned").map((k) => `<span class="lg"><i class="tseg st-${k}"></i>${esc(taskLabel(k))}</span>`).join("")}</span></div>
      ${moduleGroups(s)}
      <section class="card"><div class="card-head"><h2>${th("dashboard.activity.title")}</h2><button class="btn secondary sm" data-action="show-view" data-id="activity">${th("dashboard.activity.all")}</button></div>${activityList(s)}</section>
    </div>`;
  },
});


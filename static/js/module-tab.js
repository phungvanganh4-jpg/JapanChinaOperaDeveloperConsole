// Module detail tab: header + progress, task kanban (click a task to edit status/owner/agent via POST /api/task),
// contributors, active branches, recent commits, local changes, paths, PRs and a texture strip.
import { app } from "./store.js";
import { registerKind, pinTab } from "./tabs.js";
import { registerActions, openDialog, runOp, requestRender } from "./core.js";
import { openDiff } from "./commands.js";
import { icon } from "./icons.js";
import { esc, avatar, relSpan, regionChip, statusBadge, byline, pname, TASK_ORDER, taskLabel, statusLabel, ms, basename, KIND_LETTER, kindLabel, pctOf, shaChip } from "./util.js";
import { t, th } from "./t.js";
import { apiCta } from "./account.js";
import { taskSegs } from "./dashboard.js";
import { ensureAssets, thumb } from "./side-assets.js";
import { pairAvatar, ownersOf, agentSquares, moduleAgents } from "./members.js";
import { typeChip, prioBadge, prioRank, canWrite, stepper, flowOf, meKey, sortTasks, typeSlot, prioSlot } from "./taskflow.js";
import { planBanner } from "./plan.js";

function taskCard(m, tk) {
  const claimer = tk.claimedBy || tk.owner;
  const agents = [tk.agent].filter((k) => k && app.state.people[k]);
  const squares = agents.length ? `<span class="agent-squares">${agents.map((a) => `<i class="hollow" style="--c:${esc(app.state.people[a].color)}" title="${esc(t("members.assignedTip", { agent: pname(a) }))}"></i>`).join("")}</span>` : "";
  return `<div class="tcard ${tk.status === "review" ? "attention" : ""} p-${esc(tk.priority || "none")}" data-key="t-${esc(tk.id)}" data-fx="task:${esc(m.id)}/${esc(tk.id)}" data-action="tf-open" data-dbl="tf-open" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}" tabindex="0" role="button"
      title="${esc(t("tf.cardTip", { title: tk.title }))}">
    <div class="tc-top">${typeSlot(m, tk)}${prioSlot(m, tk)}<span class="grow"></span>
      ${tk.issue ? `<span class="issue-ref" title="${esc(tk.issue.url)}">${icon("issue", "inline-ic")}#${tk.issue.number}${tk.issue.comments ? ` <span class="faint">${icon("comment", "inline-ic")}${tk.issue.comments}</span>` : ""}</span>` : tk.source === "issue" && tk.number ? `<span class="issue-ref">#${tk.number}</span>` : ""}</div>
    <div class="tt">${esc(tk.title)}</div>
    ${stepper(tk)}${tk.claimedBy && tk.claimedBy === meKey() && tk.status !== "done" ? `<div class="mine">${avatar(tk.claimedBy)}<b>${esc(t("flow.mine"))}</b></div>` : flowOf(tk).planOnly ? `<div class="plan-only">${esc(t("flow.planOnly"))}</div>` : ""}
    <div class="tm">${claimer ? avatar(claimer) : ""}${squares}<span class="who">${claimer ? esc(pname(claimer)) : `<span class="faint">${esc(t("module.task.unclaimed"))}</span>`}</span>
      <span class="grow"></span>${tk.pr ? `<a class="pr-ref" href="${esc(tk.pr.url)}" target="_blank" rel="noopener" title="${esc(t("tf.prState." + tk.pr.state))}">${icon("pr", "inline-ic")}#${tk.pr.number}</a>` : ""}${tk.updatedAt ? relSpan(tk.updatedAt, "", "faint") : ""}</div></div>`;
}

function commitsFor(id) {
  const s = app.state;
  const seen = new Set(), out = [];
  for (const c of [...s.local.outgoing, ...s.local.incoming, ...s.commits, ...s.branches.map((b) => b.lastCommit)]) {
    if (c && c.modules.includes(id) && !seen.has(c.sha)) { seen.add(c.sha); out.push(c); }
  }
  return out.sort((a, b) => ms(b.date) - ms(a.date)).slice(0, 12);
}

/** Contributors as humans with their agents as badges; agent-only contributors are marked unassigned. */
function contributorList(m) {
  const s = app.state;
  const isAgent = (k) => s.people[k] && s.people[k].kind === "agent";
  const humans = m.contributors.filter((c) => !isAgent(c.person));
  const agents = m.contributors.filter((c) => isAgent(c.person));
  const rows = humans.map((c) => ({ c, agents: agents.filter((a) => ownersOf(a.person).includes(c.person)) }));
  for (const a of agents) {
    if (rows.some((r) => r.agents.includes(a))) continue;
    const owner = ownersOf(a.person)[0];
    if (owner) rows.push({ c: { person: owner, commits: 0, lastAt: a.lastAt }, agents: [a] });
    else rows.push({ c: null, agents: [a] });
  }
  if (!rows.length) return `<div class="faint">${esc(t("module.noContributors"))}</div>`;
  return `<ul class="mlist">${rows.map(({ c, agents: ag }) => {
    const via = ag.map((a) => `${esc(pname(a.person))} ${a.commits}`).join(" · ");
    if (!c) return `<li data-key="ct-u-${esc(ag[0].person)}">${pairAvatar(null, [ag[0].person])}<span class="grow">${esc(pname(ag[0].person))}</span><span class="sub">${esc(t("module.commits", { n: ag[0].commits }))}</span>${relSpan(ag[0].lastAt, "", "sub")}</li>`;
    const last = [c.lastAt, ...ag.map((a) => a.lastAt)].filter(Boolean).sort().pop();
    return `<li data-key="ct-${esc(c.person)}">${pairAvatar(c.person, ag.map((a) => a.person))}<span class="grow">${esc(pname(c.person))}${ag.length ? ` <span class="sub">${esc(t("module.viaAgents", { agents: via }))}</span>` : ""}</span>
      <span class="sub">${esc(t("module.commits", { n: c.commits + ag.reduce((x, a) => x + a.commits, 0) }))}</span>${relSpan(last, "", "sub")}</li>`;
  }).join("")}</ul>`;
}

function declinedSection(m) {
  const list = sortTasks(m.tasks.filter((x) => x.status === "rejected"));
  if (!list.length) return "";
  const open = !!app.ui.expanded["declined:" + m.id];
  return `<div class="declined" data-key="declined"><button class="declined-head" data-action="toggle-declined" data-id="${esc(m.id)}" aria-expanded="${open}"><span class="twist ${open ? "open" : ""}">${icon("chevR")}</span>${esc(t("tf.declined", { n: list.length }))}</button>
    ${open ? list.map((tk) => `<div class="declined-row" data-key="dr-${esc(tk.id)}">${prioBadge(tk.priority)}${typeChip(tk.type)}<a href="#" data-action="tf-open" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}">${esc(tk.title)}</a>
      <span class="faint grow ell">${esc(tk.declineReason ? t("tf.declinedReason", { reason: tk.declineReason }) : "")}</span><button class="btn secondary sm" data-action="tf-restore" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}">${esc(t("tf.act.restore"))}</button></div>`).join("") : ""}</div>`;
}
function card(title, body, extra = "") { return `<section class="card"><div class="card-head"><h2>${esc(title)}</h2>${extra}</div>${body}</section>`; }

function render(tab) {
  const s = app.state;
  const m = app.mod(tab.params.id);
  if (!m) return `<div class="empty" style="padding:40px">${esc(t("module.missing", { id: tab.params.id }))}</div>`;
  const g = app.group(m.group);
  const pct = pctOf(m.progress);
  const cols = TASK_ORDER.map((st) => {
    const tasks = sortTasks(m.tasks.filter((x) => x.status === st));
    return `<div class="kcol ${st === "review" ? "attention" : ""}" data-key="col-${st}"><div class="kcol-head"><span class="dot st-${st}"></span><b>${esc(taskLabel(st))}</b><span class="n">${tasks.length}</span></div>
      ${tasks.map((tk) => taskCard(m, tk)).join("") || `<div class="kcol-empty">—</div>`}</div>`;
  }).join("");
  const contrib = contributorList(m);
  const brs = s.branches.filter((b) => m.activeBranches.includes(b.name));
  const branches = brs.length ? `<ul class="mlist">${brs.map((b) => `<li data-key="br-${esc(b.name)}" data-action="open-commit" data-sha="${esc(b.sha)}" tabindex="0" title="${esc(b.sha)}">${icon("branch")}
      <span class="grow mono" style="font-size:12px">${esc(b.name)}</span><span class="sub mono"><span style="color:var(--git-add)">↑${b.ahead}</span> <span style="color:#e5a03b">↓${b.behind}</span></span>${relSpan(b.lastCommit && b.lastCommit.date, "", "sub")}</li>`).join("")}</ul>`
    : `<div class="faint">${esc(t("module.noBranches"))}</div>`;
  const commits = commitsFor(m.id);
  const outgoing = new Set(s.local.outgoing.map((c) => c.sha));
  const commitList = commits.length ? `<ul class="mlist">${commits.map((c) => `<li data-key="c-${esc(c.sha)}" data-fx="c:${esc(c.sha)}" data-action="open-commit" data-sha="${esc(c.sha)}" tabindex="0" title="${esc(c.sha)}">
      ${icon("commit")}<span class="grow">${esc(c.subject)}</span>${outgoing.has(c.sha) ? `<span class="badge plain">${esc(t("module.unpushed"))}</span>` : ""}<span class="sub">${byline(c.person, c.agent, c.authorName)}</span>${relSpan(c.date, "", "sub")}</li>`).join("")}</ul>`
    : `<div class="faint">${esc(t("module.noCommits"))}</div>`;
  const changes = s.local.changes.filter((c) => c.modules.includes(m.id));
  const changeList = changes.length ? `<ul class="mlist">${changes.map((c) => { const L = KIND_LETTER[c.kind] || "M"; return `<li data-key="ch-${esc(c.path)}" data-action="mod-open-diff" data-path="${esc(c.path)}" data-staged="${c.staged && !c.unstaged ? 1 : 0}" tabindex="0" title="${esc(c.path)}">
      <span class="git-letter git-${L}" title="${esc(kindLabel(c.kind))}">${L}</span><span class="grow mono" style="font-size:12px">${esc(c.path)}</span>${c.staged ? `<span class="badge plain">${esc(t("module.staged"))}</span>` : ""}</li>`; }).join("")}</ul>` : "";
  const pulls = (s.pulls || []).filter((p) => m.pulls.includes(p.number));
  const prList = s.sync.api.mode === "none" ? `<div class="faint">${esc(t("module.apiOff"))}${apiCta(true)}</div>` : pulls.length ? `<ul class="mlist">${pulls.map((p) => `<li data-key="pr-${p.number}" data-action="open-url" data-url="${esc(p.url)}" tabindex="0" title="${esc(p.url)}">
      <span class="gh-ic ${p.state === "merged" ? "merged" : p.state === "closed" ? "closed" : p.draft ? "draft" : "open"}">${icon(p.state === "merged" ? "merge" : "pr")}</span><span class="grow">${esc(p.title)} <span class="faint">#${p.number}</span></span>${relSpan(p.updatedAt, "", "sub")}</li>`).join("")}</ul>`
    : `<div class="faint">${esc(t("module.noPulls"))}</div>`;
  ensureAssets();
  const texs = app.assets ? app.assets.textures.filter((x) => x.modules.includes(m.id)) : null;
  const texStrip = texs == null ? `<div class="faint">${esc(app.assetsErr ? t("common.loadFailed", { error: app.assetsErr }) : t("common.loading"))}</div>`
    : texs.length ? `<div class="tex-strip">${texs.map((x) => thumb(x)).join("")}</div>` : `<div class="faint">${esc(t("module.noTextures"))}</div>`;

  return `<div class="modview">${planBanner()}
    <header class="mod-head" data-fx="mod:${esc(m.id)}"><div class="grow">
      <h1>${esc(m.name)} ${statusBadge(m.status)}</h1>
      <div class="mh-desc">${esc(m.description)}</div>
      <div class="mh-meta"><span class="chip">${icon("modules", "inline-ic")}${esc(g ? g.name : m.group)}</span>${m.regions.map(regionChip).join("")}
        ${moduleAgents(m.id).length ? `<span class="mh-agents">${agentSquares(m.id)}<span class="faint" style="font-size:12px">${esc(t("members.agentsWorking", { n: moduleAgents(m.id).length }))}</span></span>` : ""}
        ${m.localChanges ? `<span class="dirty-ind">${esc(t("module.dirty", { n: m.localChanges }))}</span>` : ""}
        ${m.lastActivityAt ? `<span class="faint" style="font-size:12px">${esc(t("module.lastActivity"))} ${relSpan(m.lastActivityAt, "", "")}</span>` : ""}
        ${m.lastCommit ? `<span class="faint" style="font-size:12px">${esc(t("module.lastCommit"))}</span>${shaChip(m.lastCommit.sha, m.lastCommit.short)}` : ""}</div></div>
      <div class="mh-prog"><span><span class="num">${pct}</span><span class="faint">%</span></span>${taskSegs(m)}<span class="faint" style="font-size:12px">${esc(t("common.progressTip", { done: m.progress.done, total: m.progress.total, pct }))}</span></div>
    </header>
    <section><div class="card-head"><h2>${th("module.tasks")}</h2><span class="faint" style="font-size:12px">${th("tf.boardHint")}</span>
      <button class="btn sm" data-action="tf-new" data-mod="${esc(m.id)}" ${canWrite() ? "" : `disabled title="${esc(t("tf.guard.token"))}"`}>${icon("plus")}${esc(t("tf.act.new"))}</button></div>
      ${canWrite() ? "" : `<div class="banner warn" style="margin-bottom:8px">${icon("lock")}<div class="b-body">${esc(t("tf.readOnly"))} <a href="#" data-action="tf-open-account">${esc(t("tf.readOnlyLink"))}</a>${apiCta(true)}</div></div>`}<div class="kanban">${cols}</div>${declinedSection(m)}</section>
    <div class="mod-grid">
      ${card(t("module.contributors"), contrib)}
      ${card(t("module.branches"), branches)}
      ${card(t("module.recentCommits"), commitList)}
      ${changes.length ? card(t("module.localChanges"), changeList) : ""}
      ${card(t("module.textures"), texStrip, texs && texs.length ? `<button class="btn secondary sm" data-action="assets-filter-module" data-id="${esc(m.id)}">${th("module.texturesAll")}</button>` : "")}
      ${card(t("module.pulls"), prList)}
      ${card(t("module.paths"), `<div class="paths">${m.paths.map((p) => `<code>${esc(p)}</code>`).join("")}</div>`)}
    </div></div>`;
}

registerKind("module", {
  icon: "modules", iconCls: "c-blue",
  title: (tab) => app.mod(tab.params.id)?.name || tab.params.id,
  tooltip: (tab) => { const m = app.mod(tab.params.id); return m ? `${m.name} · ${statusLabel(m.status)}` : tab.params.id; },
  crumbs: (tab) => { const m = app.mod(tab.params.id); return m ? [app.group(m.group)?.name || m.group, m.name] : [tab.params.id]; },
  render,
});

function openTaskEditor(modId, taskId) {
  const m = app.mod(modId);
  const tk = m && m.tasks.find((x) => x.id === taskId);
  if (!tk) return;
  const people = Object.values(app.state.people);
  const humans = people.filter((p) => p.kind === "human"), agents = people.filter((p) => p.kind === "agent");
  const fromIssue = tk.source === "issue";
  let status = tk.status;
  const opt = (list, cur) => `<option value="" ${!cur ? "selected" : ""}>${esc(t("common.none"))}</option>` + list.map((p) => `<option value="${esc(p.key)}" ${cur === p.key ? "selected" : ""}>${esc(p.display)}</option>`).join("");
  openDialog(`<h3>${esc(tk.title)}</h3><div class="sub">${esc(m.name)} · <code>${esc(m.id)}/${esc(tk.id)}</code></div>
    <div class="field"><label>${esc(t("module.task.status"))}</label><div class="status-picks">${TASK_ORDER.map((st) => `<button type="button" data-st="${st}" class="${st === status ? "on" : ""}" ${fromIssue ? "disabled" : ""}><span class="dot st-${st}"></span>${esc(taskLabel(st))}</button>`).join("")}</div></div>
    <div class="field"><label>${esc(t("module.task.owner"))}</label><select class="select" name="owner">${opt(humans, tk.owner)}</select></div>
    <div class="field"><label>${esc(t("module.task.agent"))}</label><select class="select" name="agent">${opt(agents, tk.agent)}</select></div>
    <div class="note">${fromIssue ? th("module.task.issueNote", { n: tk.number }) : th("module.task.note", { file: `<code>${esc(app.state.roadmap.path)}</code>` })}</div>
    <div class="btns">${fromIssue && tk.url ? `<button class="btn secondary" data-k="gh">${icon("external")}${esc(t("common.openOnGithub"))}</button>` : ""}<button class="btn secondary" data-k="cancel">${esc(t("common.cancel"))}</button><button class="btn" data-k="save">${esc(t("common.save"))}</button></div>`,
  (dlg, close) => {
    dlg.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => { status = b.dataset.st; dlg.querySelectorAll("[data-st]").forEach((x) => x.classList.toggle("on", x === b)); }));
    dlg.querySelector('[data-k="cancel"]').onclick = close;
    const gh = dlg.querySelector('[data-k="gh"]'); if (gh) gh.onclick = () => window.open(tk.url, "_blank", "noopener");
    dlg.querySelector('[data-k="save"]').onclick = async () => {
      const owner = dlg.querySelector('[name="owner"]').value || null, agent = dlg.querySelector('[name="agent"]').value || null;
      const body = { moduleId: m.id, taskId: tk.id };
      if (status !== tk.status) body.status = status;
      if (owner !== (tk.owner || null)) body.owner = owner;
      if (agent !== (tk.agent || null)) body.agent = agent;
      close();
      if (Object.keys(body).length === 2) return;
      pinTab("module:" + m.id);
      await runOp("task", "/api/task", body, t("module.task.op", { module: m.name, task: tk.title }));
      requestRender();
    };
    (dlg.querySelector("[data-st].on") || dlg.querySelector("select")).focus();
  });
}

app.on("cmd-task-edit", (x) => openTaskEditor(x.mod, x.task));
registerActions({
  "toggle-declined": (el) => { app.ui.expanded["declined:" + el.dataset.id] = !app.ui.expanded["declined:" + el.dataset.id]; app.saveUi(); requestRender(); },
  "task-edit": (el) => openTaskEditor(el.dataset.mod, el.dataset.task),
  "mod-open-diff": (el) => openDiff(el.dataset.path, el.dataset.staged === "1", true),
});
export { basename };

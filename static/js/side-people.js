// Side-bar views: team (humans / agents), branches, timeline (activity feed) and GitHub (PRs / issues).
import { app } from "./store.js";
import { registerView, pane } from "./layout.js";
import { registerActions, requestRender } from "./core.js";
import { icon } from "./icons.js";
import { esc, avatar, relSpan, moduleChip, byline, pname, dayKey, ms, taskLabel, emptyState, abs } from "./util.js";
import { t, th } from "./t.js";
import { apiCta } from "./account.js";
import { actIcon } from "./dashboard.js";
import { membersOf, pairAvatar, isIdleAgent, idleAgents } from "./members.js";
import { agentCard, unassignedHint } from "./dashboard.js";
import { myTasksPanel } from "./taskflow.js";

// ---------- team: members (humans) with their agents nested underneath ----------
const live = (iso) => iso && Date.now() - ms(iso) < 15 * 60000;
function taskLines(keys) {
  return keys.map((k) => { const [mid, tid] = k.split("/"); const m = app.mod(mid); const tk = m && m.tasks.find((x) => x.id === tid); return m && tk ? `<div class="pc-task click" data-action="tf-open" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}" tabindex="0"><span class="dot st-${esc(tk.status)}" title="${esc(taskLabel(tk.status))}"></span> <b>${esc(m.name)}</b> · ${esc(tk.title)}</div>` : ""; }).join("");
}
const brSha = (b) => (app.state.branches.find((x) => x.name === b) || {}).sha || "";
const brChips = (names) => (names.length ? `<div class="pc-now">${names.map((b) => `<span class="chip branch" ${brSha(b) ? `data-action="open-commit" data-sha="${esc(brSha(b))}" tabindex="0"` : ""} title="${esc(b)}">${esc(b)}</span>`).join("")}</div>` : "");
function memberCard(mb) {
  const p = app.state.people[mb.person] || { display: mb.person };
  return `<div class="member" data-key="mb-${esc(mb.person)}"><div class="person-card" data-fx="p:${esc(mb.person)}">
    ${avatar(mb.person, "lg")}<div class="pc-body">
      <div class="pc-name"><span>${esc(p.display)}</span>${live(mb.current.lastActiveAt) ? `<span class="dot live" title="${esc(t("team.liveTip"))}"></span>` : ""}<span class="grow"></span>${relSpan(mb.current.lastActiveAt, "", "faint")}</div>
      <div class="pc-sub">${esc(p.github ? "@" + p.github : t("common.human"))}</div>
      ${taskLines(mb.current.tasks) || (mb.current.modules.length ? `<div class="pc-now">${mb.current.modules.map(moduleChip).join("")}</div>` : `<div class="pc-task faint">${esc(t("team.idle"))}</div>`)}${brChips(mb.current.branches)}
    </div></div>${mb.agents.some((w) => !isIdleAgent(w.agent)) ? `<div class="agent-list">${mb.agents.filter((w) => !isIdleAgent(w.agent)).map((w) => agentCard(w, mb.person)).join("")}</div>` : ""}</div>`;
}
registerView("team", {
  title: t("team.title"), icon: "team",
  badge: () => { const n = membersOf().members.filter((m) => live(m.current.lastActiveAt) || m.agents.some((w) => live(w.lastActiveAt))).length; return n ? { text: String(n) } : null; },
  render() {
    const { members, unassigned } = membersOf();
    return pane("team-my", t("tf.my.title"), `<div class="side-my">${myTasksPanel(true)}</div>`) + pane("team-m", t("team.members"), members.map(memberCard).join("") || `<div class="empty">${esc(t("team.none"))}</div>`, { count: members.length })
      + (unassigned.length ? pane("team-u", t("members.noOwnerTitle"), `<div class="sb-foot" style="border-top:0">${unassignedHint()}</div><div class="agent-list flat">${unassigned.map((w) => agentCard(w, null)).join("")}</div>`, { count: unassigned.length }) : "")
      + (idleAgents().length ? pane("team-idle", t("members.idleTitle"), `<div class="sb-foot" style="border-top:0">${esc(t("members.idleHint"))}</div><div class="agent-list flat">${idleAgents().map(({ w, owner }) => agentCard(w, owner)).join("")}</div>`, { count: idleAgents().length }) : "");
  },
});

// ---------- branches ----------
function branchCard(b) {
  const c = b.lastCommit;
  return `<div class="branch-card ${b.merged ? "merged" : ""}" data-key="b-${esc(b.name)}" data-fx="br:${esc(b.name)}" data-action="open-commit" data-sha="${esc(b.sha)}" tabindex="0"
      title="${esc(`${b.name}\n${b.sha}\n${c ? c.subject : ""}`)}">
    <div class="bc-top">${icon("branch")}<span class="bc-name">${esc(b.name)}</span>
      ${b.isDefault ? `<span class="badge default">${esc(t("branches.default"))}</span>` : b.merged ? `<span class="badge merged">${esc(t("branches.merged"))}</span>`
        : `<span class="bc-ab" title="${esc(t("branches.abTip", { ahead: b.ahead, behind: b.behind, base: app.state.repo.defaultBranch }))}"><span class="a">↑${b.ahead}</span> <span class="b">↓${b.behind}</span></span>`}</div>
    ${b.modules.length ? `<div class="pc-now">${b.modules.map(moduleChip).join("")}</div>` : ""}
    <div class="bc-sub">${b.person || b.agent ? `${pairAvatar(b.person, [b.agent])}<span>${byline(b.person, b.agent)}</span>` : ""}<span class="grow">${esc(c ? c.subject : "")}</span>${c ? relSpan(c.date, "", "faint") : ""}</div></div>`;
}
registerView("branches", {
  title: t("branches.title"), icon: "branch",
  actions: () => `<button class="icon-btn" data-action="git-fetch" title="${esc(t("scm.fetch"))}">${icon("fetch")}</button>`,
  render() {
    const bs = app.state.branches;
    const byDate = (a, b) => (ms(b.lastCommit && b.lastCommit.date) || 0) - (ms(a.lastCommit && a.lastCommit.date) || 0);
    const active = bs.filter((b) => !b.merged).sort((a, b) => b.isDefault - a.isDefault || byDate(a, b));
    const merged = bs.filter((b) => b.merged).sort(byDate);
    return pane("br-active", t("branches.active"), active.map(branchCard).join("") || `<div class="empty">${esc(t("branches.none"))}</div>`, { count: active.length })
      + pane("br-merged", t("branches.mergedPane"), merged.map(branchCard).join("") || `<div class="empty">${esc(t("branches.noneMerged"))}</div>`, { count: merged.length, open: false })
      + `<div class="sb-foot">${th("branches.convention", { pattern: "<code>&lt;who&gt;/&lt;moduleId&gt;/&lt;topic&gt;</code>" })}</div>`;
  },
});

// ---------- timeline ----------
const TL_FILTERS = { all: null, commit: ["commit"], branch: ["branch_created", "branch_updated", "branch_deleted", "force_push"], pr: ["pr"], issue: ["issue"] };
registerView("activity", {
  title: t("timeline.title"), icon: "pulse",
  actions: () => `<select class="select" data-change="tl-filter" style="height:22px" title="${esc(t("timeline.filterTip"))}">${Object.keys(TL_FILTERS).map((k) => `<option value="${k}" ${(app.ui.tlFilter || "all") === k ? "selected" : ""}>${esc(t("timeline.filter." + k))}</option>`).join("")}</select>`,
  render() {
    const f = TL_FILTERS[app.ui.tlFilter || "all"];
    const items = app.state.activity.filter((a) => !f || f.includes(a.type));
    if (!items.length) return emptyState("pulse", t("timeline.empty"));
    let day = null, out = "";
    for (const a of items) {
      const d = dayKey(a.ts);
      if (d !== day) { day = d; out += `<div class="tl-day" data-key="d-${esc(d)}">${esc(d)}</div>`; }
      out += `<div class="tl-item act t-${esc(a.type)}" data-key="a-${esc(a.id)}" data-fx="act:${esc(a.id)}" ${a.sha ? `data-action="open-commit" data-sha="${esc(a.sha)}" tabindex="0"` : ""} title="${esc(abs(a.ts) + (a.sha ? "\n" + a.sha : ""))}">
        <span class="act-ic">${icon(actIcon(a.type))}</span><div class="act-body"><div class="act-text">${esc(a.text)}</div>
        <div class="act-meta">${byline(a.person, a.agent)} · ${relSpan(a.ts, "", "")}</div>
        ${a.modules.length ? `<div class="pc-now" style="margin-top:3px">${a.modules.map(moduleChip).join("")}</div>` : ""}</div></div>`;
    }
    return out;
  },
});

// ---------- GitHub ----------
const PR_ICON = (p) => (p.state === "merged" ? ["merge", "merged"] : p.state === "closed" ? ["pr", "closed"] : p.draft ? ["prDraft", "draft"] : ["pr", "open"]);
const taskOfIssue = (n) => { for (const m of app.state.modules) for (const tk of m.tasks) if ((tk.issue && tk.issue.number === n) || (tk.source === "issue" && tk.number === n)) return { m: m.id, t: tk.id }; return null; };
registerView("github", {
  title: t("github.title"), icon: "github",
  badge: () => { const s = app.state; if (s.sync.api.mode === "none") return null; const n = s.pulls.filter((p) => p.state === "open").length; return n ? { text: String(n) } : null; },
  render() {
    const s = app.state, api = s.sync.api;
    if (api.mode === "none") return emptyState("github", t("github.disabled"), esc(t("github.disabledBody")) + apiCta());
    const err = !api.ok ? `<div class="banner error" style="margin:8px 12px">${icon("error")}<div class="b-body">${esc(t("github.apiError"))}<br><span class="faint">${esc(api.error || "")}</span></div></div>` : "";
    const pulls = [...s.pulls].sort((a, b) => (a.state === "open" ? 0 : 1) - (b.state === "open" ? 0 : 1) || ms(b.updatedAt) - ms(a.updatedAt));
    const prs = pulls.map((p) => { const [ic, cls] = PR_ICON(p); return `<div class="gh-item" data-key="pr-${p.number}" data-fx="pr:${p.number}" data-action="open-url" data-url="${esc(p.url)}" tabindex="0" title="${esc(t("github.openTip", { url: p.url }))}">
        <span class="gh-ic ${cls}">${icon(ic)}</span><div class="gh-body"><div class="gh-title">${esc(p.title)} <span class="faint">#${p.number}</span></div>
        <div class="gh-sub"><span class="mono">${esc(p.branch)} → ${esc(p.base)}</span> · ${esc(p.author ? pname(p.author) : t("common.unknown"))} · ${relSpan(p.updatedAt, "", "")}</div>
        ${p.modules.length ? `<div class="pc-now" style="margin-top:3px">${p.modules.map(moduleChip).join("")}</div>` : ""}</div></div>`; }).join("");
    const issues = [...s.issues].sort((a, b) => (a.state === "open" ? 0 : 1) - (b.state === "open" ? 0 : 1) || ms(b.updatedAt) - ms(a.updatedAt)).map((i) => { const own = taskOfIssue(i.number); return `<div class="gh-item" data-key="is-${i.number}" ${own ? `data-action="tf-open" data-mod="${esc(own.m)}" data-task="${esc(own.t)}"` : `data-action="open-url" data-url="${esc(i.url)}"`} tabindex="0" title="${esc(own ? t("ctx.openTask") : t("github.openTip", { url: i.url }))}">
        <span class="gh-ic ${i.state === "open" ? "open" : "merged"}">${icon(i.state === "open" ? "issue" : "issueClosed")}</span><div class="gh-body"><div class="gh-title">${esc(i.title)} <span class="faint">#${i.number}</span>${i.labels.map((l) => `<span class="label-chip">${esc(l)}</span>`).join("")}</div>
        <div class="gh-sub">${i.assignees.length ? esc(i.assignees.map(pname).join(t("common.listSep"))) + " · " : ""}${relSpan(i.updatedAt, "", "")}</div></div></div>`; }).join("");
    const rl = api.rateLimit;
    return err + pane("gh-prs", t("github.pulls"), prs || `<div class="empty">${esc(t("github.noPulls"))}</div>`, { count: s.pulls.filter((p) => p.state === "open").length })
      + pane("gh-issues", t("github.issues"), issues || `<div class="empty">${esc(t("github.noIssues"))}</div>`, { count: s.issues.filter((i) => i.state === "open").length })
      + (rl ? `<div class="sb-foot" title="${esc(abs(rl.resetAt))}">${esc(t("github.rate", { remaining: rl.remaining, limit: rl.limit }))}</div>` : "");
  },
});

registerActions({ "tl-filter": (el) => { app.ui.tlFilter = el.value; app.saveUi(); requestRender(); } });

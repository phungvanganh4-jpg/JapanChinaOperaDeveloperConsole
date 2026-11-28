// Commit detail tab (GET /api/commit) and the push preview tab (GET /api/push/preview -> explicit confirm -> POST /api/push).
// The confirm button always sends the expectHead shown on screen, and is disabled while the preview is stale.
import { app } from "./store.js";
import { registerKind, reloadTab } from "./tabs.js";
import { registerActions, requestRender, runOp, toast } from "./core.js";
import { openCommit } from "./commands.js";
import { icon } from "./icons.js";
import { esc, avatar, relSpan, abs, byline, moduleChip, shaChip, copyText, pname } from "./util.js";
import { t, th } from "./t.js";
import { parseDiff, renderFiles } from "./diff.js";
import { pairAvatar } from "./members.js";

// ---------- commit detail ----------
function loadCommit(tab) {
  tab.err = null; tab.data = null;
  app.api.get("/api/commit", { sha: tab.params.sha })
    .then((d) => { tab.data = d; })
    .catch((e) => { tab.err = e.message || String(e); })
    .finally(() => { tab._last = null; requestRender(); });
}
function churn(a, d) {
  const tot = a + d; if (!tot) return "";
  const blocks = 5, na = Math.round((a / tot) * blocks), nd = Math.min(blocks - na, Math.round((d / tot) * blocks));
  return `<span class="churn">${"<i class='a'></i>".repeat(na)}${"<i class='d'></i>".repeat(nd)}${"<i></i>".repeat(blocks - na - nd)}</span>`;
}
registerKind("commit", {
  icon: "commit", iconCls: "c-blue",
  title: (tab) => (tab.data ? `${tab.params.sha.slice(0, 7)} ${tab.data.subject}` : tab.params.sha.slice(0, 7)),
  tooltip: (tab) => `${tab.params.sha}${tab.data ? "\n" + tab.data.subject : ""}`,
  crumbs: (tab) => [t("commit.crumb"), tab.params.sha.slice(0, 7)],
  load: loadCommit,
  render(tab) {
    if (tab.err) return `<div class="doc"><div class="diff-note warn">${icon("warning")}${esc(t("common.loadFailed", { error: tab.err }))}</div></div>`;
    const c = tab.data;
    if (!c) return `<div class="doc"><div class="diff-note">${esc(t("common.loading"))}</div></div>`;
    const files = parseDiff(c.diff);
    const s = app.state;
    const where = s.local.outgoing.some((x) => x.sha === c.sha) ? t("commit.unpushed") : s.local.incoming.some((x) => x.sha === c.sha) ? t("commit.incoming") : "";
    return `<div class="doc">
      <div class="commit-meta">${pairAvatar(c.person, [c.agent], "xl")}<div class="grow">
        <h1>${esc(c.subject)}</h1>
        <div class="cm-line"><span>${byline(c.person, c.agent, c.authorName)}</span><span class="faint" title="${esc(c.authorEmail)}">${esc(c.authorName)} &lt;${esc(c.authorEmail)}&gt;</span>
          <span title="${esc(abs(c.date))}">${esc(abs(c.date))} · ${relSpan(c.date, "", "")}</span></div>
        <div class="cm-line" style="margin-top:6px"><code class="sel" title="${esc(t("commit.fullSha"))}">${esc(c.sha)}</code>
          <button class="icon-btn" data-action="copy-sha" data-sha="${esc(c.sha)}" title="${esc(t("common.copy"))}">${icon("copy")}</button>
          ${c.parents && c.parents.length ? `<span>${esc(t("commit.parents"))}</span>${c.parents.map((p) => shaChip(p)).join("")}` : ""}
          ${c.refs.map((r) => `<span class="badge default">${esc(r)}</span>`).join("")}${where ? `<span class="badge plain">${esc(where)}</span>` : ""}</div>
        ${c.modules.length ? `<div class="cm-line" style="margin-top:6px">${c.modules.map(moduleChip).join("")}</div>` : ""}
        ${c.body ? `<pre class="body">${esc(c.body)}</pre>` : ""}</div></div>
      ${c.files && c.files.length ? `<table class="files-table"><tbody>${c.files.map((f, i) => `<tr data-action="scroll-file" data-idx="${files.findIndex((x) => x.path === f.path)}" title="${esc(f.path)}">
        <td><span class="git-letter git-${esc(f.status[0] === "?" ? "U" : f.status[0])}">${esc(f.status[0])}</span></td><td class="fp">${esc(f.path)}</td>
        <td style="white-space:nowrap;text-align:right"><span class="num-add">+${f.additions}</span> <span class="num-del">-${f.deletions}</span>${churn(f.additions, f.deletions)}</td></tr>`).join("")}</tbody></table>` : ""}
      ${c.truncated ? `<div class="diff-note warn">${icon("warning")}${esc(t("diff.truncated"))}</div>` : ""}
      ${files.length ? renderFiles(files) : `<div class="diff-note">${esc(t("commit.noDiff"))}</div>`}</div>`;
  },
});

// ---------- push preview ----------
function loadPush(tab) {
  const l = app.state.local;
  tab.basis = `${l.head}|${l.ahead}|${l.behind}|${app.state.sync.remoteHead}`;
  tab.loading = true;
  tab.err = null;
  app.api.get("/api/push/preview")
    .then((d) => { tab.data = d; })
    .catch((e) => { tab.err = e.message || String(e); })
    .finally(() => { tab.loading = false; tab._last = null; requestRender(); });
}
registerKind("push", {
  icon: "push", iconCls: "c-orange",
  title: () => t("push.tab"),
  crumbs: () => [t("push.tab")],
  load: loadPush,
  onSnapshot(tab, prev, next) {
    const l = next.local;
    const basis = `${l.head}|${l.ahead}|${l.behind}|${next.sync.remoteHead}`;
    if (basis !== tab.basis && !tab.pushing) loadPush(tab);
  },
  render(tab) {
    const s = app.state, d = tab.data;
    const l = s.local;
    const stale = !d || tab.loading || d.head !== l.head;
    const pushing = !!tab.pushing;
    const can = d && d.canPush && !stale && !pushing;
    const target = (d && d.upstream) || l.upstream || "origin/" + s.repo.defaultBranch;
    const mods = d ? [...new Set(d.commits.flatMap((c) => c.modules))] : [];
    const r = tab.result;
    const resultBanner = r ? `<div class="banner ${r.ok ? "ok" : "error"}">${icon(r.ok ? "pass" : "error")}<div class="b-body"><b>${esc(r.message || "")}</b>${r.output ? `<pre>${esc(r.output)}</pre>` : ""}</div>
      <button class="icon-btn" data-action="push-dismiss" title="${esc(t("common.tab.close"))}">${icon("close")}</button></div>` : "";
    const reason = d && !d.canPush && (d.commits.length || d.behind > 0) ? `<div class="banner warn">${icon("warning")}<div class="b-body"><b>${esc(t("push.blocked"))}</b><br>${esc(d.reason || "")}
        <div style="margin-top:8px;display:flex;gap:8px">${d.behind > 0 ? `<button class="btn secondary sm" data-action="git-pull">${icon("pull")}${esc(t("push.pullFirst", { n: d.behind }))}</button>` : ""}
        <button class="btn secondary sm" data-action="git-fetch">${icon("fetch")}${esc(t("push.fetch"))}</button><button class="btn secondary sm" data-action="show-problems">${esc(t("push.problems"))}</button></div></div></div>` : "";
    const list = d ? (d.commits.length ? `<div class="push-commits">${d.commits.map((c) => `<div class="pc" data-key="pc-${esc(c.sha)}" data-action="open-commit" data-sha="${esc(c.sha)}" tabindex="0" title="${esc(c.sha)}">
        ${pairAvatar(c.person, [c.agent])}<div class="grow"><div class="subj">${esc(c.subject)}</div><div class="meta">${byline(c.person, c.agent, c.authorName)} · ${relSpan(c.date, "", "")}</div></div>
        ${c.modules.slice(0, 2).map(moduleChip).join("")}<span class="mono faint">${esc(c.short)}</span></div>`).join("")}</div>` : `<div class="faint">${esc(t("push.nothing"))}</div>`) : "";
    return `<div class="push">
      <h1>${icon("push")}${esc(t("push.title"))}</h1>
      <div class="push-route"><span class="ref">${icon("branch", "inline-ic")}${esc((d && d.branch) || l.branch || "HEAD")}</span>${icon("chevR")}<span class="ref">${icon("cloud", "inline-ic")}${esc(target)}</span>
        <span class="faint">${esc(t("push.ab", { ahead: d ? d.ahead : l.ahead, behind: d ? d.behind : l.behind }))}</span><span class="grow"></span>
        <button class="btn secondary sm" data-action="push-refresh">${icon("refresh")}${esc(t("push.refresh"))}</button></div>
      ${resultBanner}
      ${tab.err ? `<div class="banner error">${icon("error")}<div class="b-body">${esc(t("common.loadFailed", { error: tab.err }))}</div></div>` : ""}
      ${!d && !tab.err ? `<div class="faint">${esc(t("push.loading"))}</div>` : ""}
      ${d && d.head !== l.head && !tab.loading ? `<div class="banner info">${icon("info")}<div class="b-body">${esc(t("push.staleHead"))}</div></div>` : ""}
      ${reason}
      ${d ? `<div class="card-head"><h2>${esc(t("push.commits", { n: d.commits.length }))}</h2>${mods.length ? `<span class="pc-now">${mods.map(moduleChip).join("")}</span>` : ""}</div>${list}` : ""}
      <div class="push-confirm">
        <button class="btn lg ${d && !d.canPush ? "secondary" : ""}" data-action="push-confirm" ${can ? "" : "disabled"}>${pushing ? icon("sync", "spin") : icon("push")}${esc(pushing ? t("push.pushing") : t("push.confirm", { n: d ? d.commits.length : 0, target }))}</button>
        <div class="note">${th("push.note", { head: d ? `<code title="${esc(d.head)}">${esc(d.head.slice(0, 7))}</code>` : "—" })}</div></div>
    </div>`;
  },
});

registerActions({
  "copy-sha": (el) => { copyText(el.dataset.sha); toast("info", t("common.copied"), el.dataset.sha, 2500); },
  "scroll-file": (el) => { const i = +el.dataset.idx; const tgt = i >= 0 && document.querySelector(`.ed-pane:not([hidden]) #dfile-${i}`); if (tgt) tgt.scrollIntoView({ block: "start" }); },
  "push-refresh": () => { const tb = app.ui.tabs.find((x) => x.kind === "push"); if (tb) { tb.result = null; reloadTab(tb); } },
  "push-dismiss": () => { const tb = app.ui.tabs.find((x) => x.kind === "push"); if (tb) { tb.result = null; requestRender(); } },
  "push-confirm": async () => {
    const tb = app.ui.tabs.find((x) => x.kind === "push");
    if (!tb || !tb.data || !tb.data.canPush || tb.pushing || tb.loading) return;
    tb.pushing = true; tb.result = null; requestRender();
    try {
      tb.result = await runOp("push", "/api/push", { expectHead: tb.data.head, expectBranch: tb.data.branch }, t("push.op", { n: tb.data.commits.length, target: tb.data.upstream || "origin" }));
    } finally {
      tb.pushing = false;
      loadPush(tb);
    }
  },
});
export { openCommit, pname };

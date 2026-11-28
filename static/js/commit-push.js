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

registerActions({
  "copy-sha": (el) => { copyText(el.dataset.sha); toast("info", t("common.copied"), el.dataset.sha, 2500); },
  "scroll-file": (el) => { const i = +el.dataset.idx; const tgt = i >= 0 && document.querySelector(`.ed-pane:not([hidden]) #dfile-${i}`); if (tgt) tgt.scrollIntoView({ block: "start" }); },
});
export { openCommit, pname };

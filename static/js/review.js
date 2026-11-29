// 「审核」 (contract v11): what a task changed, shown in the task drawer above 确认完成 / 退回修改 (and, collapsed, while
// 进行中 once a branch exists). One click per file: code / data / lang / model → unified diff tab; texture → image
// compare tab (改动前 vs 改动后, side by side / swipe / onion skin). Commits open the existing commit tab.
import { app } from "./store.js";
import { registerKind, openTab, reloadTab } from "./tabs.js";
import { registerActions, requestRender } from "./core.js";
import { icon } from "./icons.js";
import { esc, relSpan, pname, basename, dirname } from "./util.js";
import { t } from "./t.js";
import { parseDiff, renderFiles, imageDiff, loadImagePair } from "./diff.js";

const KINDS = ["code", "texture", "model", "data", "lang", "other"];
const KIND_IC = { code: "file", texture: "texture", model: "cube", data: "list", lang: "comment", other: "file" };
const isPng = (p) => /\.png$/i.test(p || "");
const cache = new Map(); // "mid/tid" -> { loading, data, err, at, open, commits }
const keyOf = (mid, tid) => `${mid}/${tid}`;
const rawUrl = (path, ref, mid, tid) => (app.api.reviewRawUrl ? app.api.reviewRawUrl(path, ref, mid, tid) : null);
const repaint = () => { app.emit("rerender"); requestRender(); };

/** Fetch /api/review once per drawer visit (or when forced); cached so re-renders don't refetch. */
export function loadReview(mid, tid, force = false) {
  const k = keyOf(mid, tid);
  let r = cache.get(k);
  if (r && !force && (r.loading || r.err || (r.data && Date.now() - r.at < 60e3))) return r;   // an error waits for 重试 (no refetch loop)
  r = { open: null, commits: false, ...(r || {}), loading: true, err: null };
  cache.set(k, r);
  app.api.get("/api/review", { moduleId: mid, taskId: tid })
    .then((d) => { r.data = d; r.at = Date.now(); })
    .catch((e) => { r.err = e.message || String(e); })
    .finally(() => { r.loading = false; repaint(); });
  return r;
}

const lines = (a, d) => `<span class="rv-add">+${a || 0}</span> <span class="rv-del">−${d || 0}</span>`;
function fileRow(mid, tid, f) {
  const thumbPath = f.status === "D" ? f.oldPath || f.path : f.path;
  const thumbRef = f.status === "D" ? "review-base" : "review-head";
  const thumb = f.kind === "texture" && isPng(f.path) && rawUrl(thumbPath, thumbRef, mid, tid)
    ? `<img class="rv-thumb" src="${esc(rawUrl(thumbPath, thumbRef, mid, tid))}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'rv-thumb none'}))">`
    : `<span class="rv-kic">${icon(KIND_IC[f.kind] || "file")}</span>`;
  const dir = dirname(f.path);
  return `<div class="rv-file" data-action="rv-open" data-mod="${esc(mid)}" data-task="${esc(tid)}" data-path="${esc(f.path)}" data-old="${esc(f.oldPath || "")}" data-status="${esc(f.status)}" data-kind="${esc(f.kind)}" tabindex="0" title="${esc((f.oldPath ? f.oldPath + " → " : "") + f.path)}">
    ${thumb}<span class="rv-name">${esc(basename(f.path))}</span><span class="rv-dir">${esc(dir.split("/").slice(-2).join("/"))}</span>
    <span class="rv-st st-${esc(f.status)}" title="${esc(t("rv.st." + f.status))}">${esc(f.status)}</span>${f.binary ? "" : `<span class="rv-lines">${lines(f.additions, f.deletions)}</span>`}</div>`;
}

/** Drawer section. step: 1 = 进行中 (shown collapsed, only when a branch exists), 2 = 待人工确认 (open, always shown). */
export function reviewBlock(m, tk, step) {
  if (step !== 1 && step !== 2) return "";
  const r = loadReview(m.id, tk.id);
  const ids = `data-mod="${esc(m.id)}" data-task="${esc(tk.id)}"`;
  const d = r.data;
  if (step === 1 && !(d && d.branch)) return "";                   // 进行中 without a pushed branch: nothing to review yet
  const open = r.open == null ? step === 2 : r.open;
  const head = (summary) => `<div class="rv-head" data-action="rv-toggle" ${ids} role="button" tabindex="0" aria-expanded="${open}">
      <span class="chev ${open ? "open" : ""}">${icon("chevR")}</span><b>${esc(t("rv.title"))}</b><span class="rv-sum">${summary}</span><span class="grow"></span>
      <button class="icon-btn" data-action="rv-reload" ${ids} title="${esc(t("common.refresh"))}">${icon(r.loading ? "sync" : "refresh", r.loading ? "spin" : "")}</button></div>`;
  if (r.loading && !d) return `<section class="rv">${head(`<span class="faint">${icon("sync", "spin inline-ic")}${esc(t("rv.loading"))}</span>`)}</section>`;
  if (r.err && !d) return `<section class="rv">${head("")}<div class="rv-none err">${esc(t("rv.failed", { error: r.err }))} <button class="btn secondary sm" data-action="rv-reload" ${ids}>${esc(t("common.retry"))}</button></div></section>`;
  if (!d || !d.branch) return `<section class="rv">${head("")}<div class="rv-none">${icon("info")}<div><div>${esc((d && d.reason) || t("rv.noBranch"))}</div><div class="faint">${esc(t("rv.noBranchHint"))}</div></div></div></section>`;
  const files = d.files || [], sm = d.summary || {};
  const counts = KINDS.filter((k) => sm[k]).map((k) => `${t("rv.kind." + k)} ${sm[k]}`).join(" · ");
  const summary = `${esc(t("rv.changed", { n: files.length }))}${counts ? "：" + esc(counts) : ""} · ${lines(sm.additions, sm.deletions)}`;
  if (!open) return `<section class="rv closed">${head(summary)}</section>`;
  const pr = d.pr || tk.pr;
  const links = `<div class="rv-links">${pr ? `<a href="${esc(pr.url)}" target="_blank" rel="noopener">${icon("pr", "inline-ic")}${esc(t("rv.pr", { n: pr.number }))}</a>` : ""}
    ${(d.commits || []).length ? `<button class="linkish" data-action="rv-commits" ${ids} aria-expanded="${!!r.commits}">${icon("commit", "inline-ic")}${esc(t("rv.commits", { n: d.commits.length }))}</button>` : ""}
    <span class="faint mono" title="${esc(t("rv.branchTip"))}">${esc(d.branch)}</span></div>`;
  const commits = r.commits ? `<div class="rv-commits">${d.commits.map((c) => `<div class="rv-commit" data-action="open-commit" data-sha="${esc(c.sha)}" tabindex="0" title="${esc(c.subject)}">
      <span class="mono faint">${esc(c.short || c.sha.slice(0, 7))}</span><span class="rv-csub">${esc(c.subject)}</span><span class="faint">${esc(c.person ? pname(c.person) : "")}${c.agent ? " · " + esc(pname(c.agent)) : ""}</span>${relSpan(c.date, "", "faint")}</div>`).join("")}</div>` : "";
  const groups = KINDS.map((k) => {
    const fs = files.filter((f) => (KINDS.includes(f.kind) ? f.kind : "other") === k);
    return fs.length ? `<div class="rv-group"><div class="rv-gt">${esc(t("rv.kind." + k))} <span class="count">${fs.length}</span></div>${fs.map((f) => fileRow(m.id, tk.id, f)).join("")}</div>` : "";
  }).join("");
  return `<section class="rv">${head(summary)}${links}${commits}${groups || `<div class="rv-none faint">${esc(t("rv.noFiles"))}</div>`}</section>`;
}

// ---------- review diff tab ----------
function load(tab) {
  const p = tab.params;
  tab.err = null; tab.data = null; tab._last = null;
  if (p.kind === "texture" && isPng(p.path)) {
    loadImagePair(tab, p.status === "A" ? null : rawUrl(p.oldPath || p.path, "review-base", p.mid, p.tid), p.status === "D" ? null : rawUrl(p.path, "review-head", p.mid, p.tid), "review-base", "review-head");
    return;
  }
  tab.loading = true;
  app.api.get("/api/review/diff", { moduleId: p.mid, taskId: p.tid, path: p.path })
    .then((d) => { tab.data = d; })
    .catch((e) => { tab.err = e.message || String(e); })
    .finally(() => { tab.loading = false; tab._last = null; requestRender(); });
}
registerKind("rdiff", {
  icon: (tab) => (tab.params.kind === "texture" ? "texture" : tab.params.kind === "model" ? "cube" : "diff"),
  iconCls: () => "c-purple",
  title: (tab) => basename(tab.params.path),
  desc: () => t("rv.tabDesc"),
  tooltip: (tab) => `${tab.params.path} · ${t("rv.tabDesc")}`,
  crumbs: (tab) => { const m = app.mod(tab.params.mid), tk = m && m.tasks.find((x) => x.id === tab.params.tid); return [t("rv.title"), tk ? tk.title : tab.params.tid, basename(tab.params.path)]; },
  load,
  dispose() {},
  render(tab) {
    const p = tab.params, m = app.mod(p.mid), tk = m && m.tasks.find((x) => x.id === p.tid);
    const head = `<div class="doc-head"><span class="rv-st st-${esc(p.status)}" title="${esc(t("rv.st." + p.status))}">${esc(p.status)}</span>
      <span class="dh-path" title="${esc(p.path)}">${p.oldPath ? esc(p.oldPath) + " → " : ""}${esc(p.path)}</span><span class="badge plain">${esc(t("rv.kind." + (p.kind || "other")))}</span>
      ${tk ? `<span class="chip" data-action="tf-open" data-mod="${esc(p.mid)}" data-task="${esc(p.tid)}" title="${esc(t("ctx.openTask"))}">${icon("kanban", "inline-ic")}${esc(tk.title)}</span>` : ""}
      <span class="grow"></span><button class="icon-btn" data-action="rv-tab-reload" data-id="${esc(tab.id)}" title="${esc(t("common.refresh"))}">${icon("refresh")}</button></div>`;
    if (tab.err) return `<div class="doc">${head}<div class="diff-note warn">${icon("warning")}${esc(t("common.loadFailed", { error: tab.err }))}</div></div>`;
    if (p.kind === "texture" && isPng(p.path)) return `<div class="doc">${head}${imageDiff(tab)}</div>`;
    const d = tab.data;
    if (!d) return `<div class="doc">${head}<div class="diff-note">${icon("sync", "spin")}${esc(t("common.loading"))}</div></div>`;
    if (d.binary) return `<div class="doc">${head}<div class="diff-note">${icon("info")}${esc(t("diff.binary"))}</div></div>`;
    const files = parseDiff(d.diff || "");
    return `<div class="doc">${head}${d.truncated ? `<div class="diff-note warn">${icon("warning")}${esc(t("diff.truncated"))}</div>` : ""}
      ${files.length ? renderFiles(files, { headers: false }) : `<div class="diff-note">${icon("info")}${esc(t("diff.empty"))}</div>`}</div>`;
  },
});

const entry = (el) => cache.get(keyOf(el.dataset.mod, el.dataset.task));
registerActions({
  "rv-toggle": (el, ev) => {
    if (ev && ev.target.closest && ev.target.closest("button, a")) return;   // the refresh button inside the header
    const r = entry(el); if (!r) return;
    r.open = !(el.getAttribute("aria-expanded") === "true"); repaint();
  },
  "rv-reload": (el, ev) => { if (ev) ev.stopPropagation(); loadReview(el.dataset.mod, el.dataset.task, true); repaint(); },
  "rv-commits": (el) => { const r = entry(el); if (r) { r.commits = !r.commits; repaint(); } },
  "rv-open": (el) => {
    const d = el.dataset;
    openTab({ id: `rdiff:${d.mod}/${d.task}:${d.path}`, kind: "rdiff", params: { mid: d.mod, tid: d.task, path: d.path, oldPath: d.old || null, status: d.status, kind: d.kind } }, { preview: true });
  },
  "rv-tab-reload": (el) => { const tb = app.ui.tabs.find((x) => x.id === el.dataset.id); if (tb) reloadTab(tb); },
});

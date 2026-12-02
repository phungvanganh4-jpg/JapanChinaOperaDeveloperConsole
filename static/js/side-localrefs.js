// v13 §13.3: local branches, worktrees and integration branches, appended to the existing 分支 side view
// (side-people.js owns that view; this module wraps its render() and adds three panes before the footer).
//   集成分支  branch cards: 「领先 origin N 个 · 可推送」 + [推送] (confirm → POST /api/branch/push {branch, sha})
//   本地分支  grouped by prefix (a/b/c → a/ → a/b/), collapsible; badges 未推送 / 领先 N / 落后 N / 已合入 <integration>
//   工作树    path, change count, modified time
// Single click opens the tip commit, folders toggle, right-click opens a custom menu (data-ctx).
import { app } from "./store.js";
import "./side-people.js";   // defines views.branches, which this module extends
import { views, pane } from "./layout.js";
import { registerActions, requestRender, openDialog, openMenu, runOp, busyButton, toast } from "./core.js";
import { icon } from "./icons.js";
import { esc, relSpan, abs, copyText, ms } from "./util.js";
import { t } from "./t.js";
import { openCommit } from "./commands.js";

const refs = () => (app.state && app.state.refs) || null;
const short = (sha) => (sha || "").slice(0, 7);
const tail = (p) => String(p || "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();

function badges(b) {
  const out = [];
  if (!b.onOrigin) out.push(`<span class="badge lr-b warn">${esc(t("lr.unpushed"))}</span>`);
  else if (b.ahead != null || b.behind != null) {
    const tip = esc(t("lr.abTip", { upstream: b.upstream || "origin/" + b.name, ahead: b.ahead || 0, behind: b.behind || 0 }));
    if (b.ahead) out.push(`<span class="badge lr-b add" title="${tip}">${esc(t("lr.ahead", { n: b.ahead }))}</span>`);
    if (b.behind) out.push(`<span class="badge lr-b warn" title="${tip}">${esc(t("lr.behind", { n: b.behind }))}</span>`);
  }
  const mi = b.mergedInto || [];
  if (mi.length) out.push(`<span class="badge merged lr-b lr-mi" title="${esc(t("lr.mergedIntoTip", { names: mi.join(t("common.listSep")) }))}">${esc(t("lr.mergedInto", { name: mi[0] }) + (mi.length > 1 ? ` +${mi.length - 1}` : ""))}</span>`);
  return out.join("");
}

// ---------- 本地分支: prefix tree ----------
function trie(list) {
  const root = { dirs: new Map(), leaves: [], n: 0, unp: 0 };
  for (const b of list) {
    const segs = b.name.split("/");
    let node = root;
    node.n++; if (!b.onOrigin) node.unp++;
    for (const s of segs.slice(0, -1)) {
      if (!node.dirs.has(s)) node.dirs.set(s, { dirs: new Map(), leaves: [], n: 0, unp: 0 });
      node = node.dirs.get(s);
      node.n++; if (!b.onOrigin) node.unp++;
    }
    node.leaves.push({ b, leaf: segs[segs.length - 1] });
  }
  return root;
}
function leafRow(b, label, depth) {
  const wt = b.worktree ? `<span class="lr-wtm" title="${esc(t("lr.inWt", { path: b.worktree }))}">${icon("files")}</span>` : "";
  return `<div class="row tree-row lr-row" style="--d:${depth}" data-key="lr-b-${esc(b.name)}" data-action="open-commit" data-sha="${esc(b.sha)}" data-ctx="lr-ctx" data-branch="${esc(b.name)}" tabindex="0" role="treeitem"
    title="${esc(`${b.name}\n${b.sha}${b.date ? "\n" + abs(b.date) : ""}${b.upstream ? "\n→ " + b.upstream : ""}`)}">
    <span class="indent"></span><span class="twist"></span><span class="ficon">${icon("branch")}</span><span class="label">${esc(label)}</span><span class="end">${wt}${badges(b)}</span></div>`;
}
function renderNode(node, prefix, depth) {
  let html = "";
  for (const [seg, child] of [...node.dirs].sort((a, b) => a[0].localeCompare(b[0]))) {
    const key = "lr:" + prefix + seg + "/", def = depth === 0;
    const open = app.ui.expanded[key] ?? def;
    html += `<div class="row tree-row group" style="--d:${depth}" data-key="${esc(key)}" data-action="lr-toggle" data-id="${esc(key)}" data-def="${def ? 1 : 0}" tabindex="0" role="treeitem" aria-expanded="${open}" title="${esc(prefix + seg + "/")}">
      <span class="indent"></span><span class="twist ${open ? "open" : ""}">${icon("chevR")}</span><span class="label">${esc(seg)}/</span>
      <span class="end">${child.unp ? `<span class="lr-unpn">${esc(t("lr.unpushedN", { n: child.unp }))}</span>` : ""}<span class="faint" style="font-size:11px">${child.n}</span></span></div>`;
    if (open) html += renderNode(child, prefix + seg + "/", depth + 1);
  }
  for (const { b, leaf } of node.leaves.sort((a, c) => a.leaf.localeCompare(c.leaf))) html += leafRow(b, leaf, depth);
  return html;
}

// ---------- 集成分支 ----------
function intCard(x, l) {
  const date = l && l.date;
  const st = x.ahead == null ? t("lr.int.newPushable") : x.pushable ? t("lr.int.pushable", { n: x.ahead }) : x.behind ? t("lr.int.behind", { n: x.behind }) : t("lr.int.synced");
  return `<div class="branch-card lr-int" data-key="lr-i-${esc(x.name)}" data-action="open-commit" data-sha="${esc(x.sha)}" data-ctx="lr-ctx" data-branch="${esc(x.name)}" tabindex="0"
      title="${esc(`${x.name}\n${x.sha}${l && l.worktree ? "\n" + t("lr.inWt", { path: l.worktree }) : ""}`)}">
    <div class="bc-top">${icon("branch")}<span class="bc-name">${esc(x.name)}</span>
      ${x.pushable ? `<button class="btn sm lr-push" data-action="lr-push" data-branch="${esc(x.name)}" data-sha="${esc(x.sha)}" title="${esc(t("lr.pushTip", { name: x.name }))}">${icon("push")}${esc(t("lr.push"))}</button>` : ""}</div>
    <div class="bc-sub"><span class="lr-st ${x.pushable ? "ok" : ""}">${esc(st)}</span><span class="grow"></span>${date ? relSpan(date, "", "faint") : ""}</div></div>`;
}

// ---------- 工作树 ----------
function wtRow(w) {
  const n = w.dirty;
  const ch = n == null ? `<span class="faint">${esc(t("lr.wt.counting"))}</span>` : n ? `<span class="lr-dirty">${esc(t("lr.wt.changes", { n }))}</span>` : `<span class="faint">${esc(t("lr.wt.clean"))}</span>`;
  const br = w.branch || t("lr.wt.detached");
  return `<div class="row tree-row lr-wt" style="--d:0" data-key="lr-w-${esc(w.path)}" ${w.sha ? `data-action="open-commit" data-sha="${esc(w.sha)}"` : ""} data-ctx="lr-ctx" data-path="${esc(w.path)}" data-branch="${esc(w.branch || "")}" tabindex="0" role="treeitem"
    title="${esc(t("lr.wt.tip", { path: w.path, branch: br, time: w.modified ? abs(w.modified) : "—" }))}">
    <span class="indent"></span><span class="twist"></span><span class="ficon">${icon("files")}</span><span class="label">${esc(tail(w.path))} <span class="faint">${esc(br)}</span></span>
    <span class="end">${w.main ? `<span class="badge plain" title="${esc(t("lr.wt.mainTip"))}">${esc(t("lr.wt.main"))}</span>` : ""}${ch}${relSpan(w.modified, "", "faint")}</span></div>`;
}

function localPanes() {
  const r = refs();
  if (!r) return "";
  const local = r.local || [], ints = r.integration || [], wts = r.worktrees || [];
  const byName = new Map(local.map((b) => [b.name, b]));
  const plain = local.filter((b) => !b.integration);
  const wsorted = [...wts].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0) || (ms(b.modified) || 0) - (ms(a.modified) || 0));
  return pane("lr-int", t("lr.int.title"), ints.map((x) => intCard(x, byName.get(x.name))).join("") || `<div class="empty">${esc(t("lr.int.none"))}</div>`, { count: ints.length })
    + pane("lr-local", t("lr.local.title"), plain.length ? `<div role="tree">${renderNode(trie(plain), "", 0)}</div>` : `<div class="empty">${esc(t("lr.none"))}</div>`, { count: plain.length })
    + pane("lr-wt", t("lr.wt.title"), wsorted.map(wtRow).join("") || `<div class="empty">${esc(t("lr.wt.none"))}</div>`, { count: wts.length });
}

const base = views.branches;
if (base) {
  views.branches = { ...base, render() {
    const html = base.render(), extra = localPanes();
    if (!extra) return html;
    const i = html.lastIndexOf('<div class="sb-foot">');
    return i < 0 ? html + extra : html.slice(0, i) + extra + html.slice(i);
  } };
}

// ---------- push (confirm → POST /api/branch/push) ----------
export function confirmPush(name, sha) {
  const r = refs() || {};
  const x = (r.integration || []).find((y) => y.name === name) || (r.local || []).find((y) => y.name === name);
  if (!x) return;
  const body = x.ahead == null ? t("lr.dlg.bodyNew", { name, sha: short(sha) }) : t("lr.dlg.body", { name, sha: short(sha), n: x.ahead });
  openDialog(`<h3>${esc(t("lr.dlg.title", { name }))}</h3><div class="note">${esc(body)}</div>
    <div class="btns"><button class="btn secondary" data-k="cancel">${esc(t("common.cancel"))}</button><button class="btn" data-k="ok">${icon("push")}${esc(t("lr.push"))}</button></div>`, (dlg, close) => {
    dlg.querySelector('[data-k="cancel"]').onclick = close;
    const ok = dlg.querySelector('[data-k="ok"]');
    ok.onclick = () => {
      close();
      const btn = document.querySelector(`.lr-push[data-branch="${CSS.escape(name)}"]`);
      const done = busyButton(btn);
      runOp("push", "/api/branch/push", { branch: name, sha }, t("lr.op.push", { name })).finally(done);
    };
    ok.focus();
  });
}

const copy = (text, what) => { copyText(text); toast("ok", t("ctx.copied", { what }), text, 2500); };
registerActions({
  "lr-toggle": (el) => { const k = el.dataset.id; app.ui.expanded[k] = !(app.ui.expanded[k] ?? el.dataset.def === "1"); app.saveUi(); requestRender(); },
  "lr-push": (el, ev) => { if (ev) ev.stopPropagation(); confirmPush(el.dataset.branch, el.dataset.sha); },
  "lr-ctx": (el, ev) => {
    const name = el.dataset.branch, path = el.dataset.path, sha = el.dataset.sha;
    const r = refs() || {};
    const x = name && (r.integration || []).find((y) => y.name === name);
    const items = [
      sha && { label: t("ctx.viewCommit"), icon: "commit", run: () => openCommit(sha) },
      x && x.pushable && !path && { label: t("lr.ctx.push"), icon: "push", run: () => confirmPush(x.name, x.sha) },
      { sep: true },
      name && { label: t("ctx.copyBranch"), icon: "copy", run: () => copy(name, t("ctx.branch")) },
      path && { label: t("lr.ctx.copyPath"), icon: "copy", run: () => copy(path, t("ctx.path")) },
    ].filter(Boolean);
    while (items.length && items[0].sep) items.shift();
    while (items.length && items[items.length - 1].sep) items.pop();
    if (items.length) openMenu(ev ? ev.clientX : 0, ev ? ev.clientY : 0, items);
  },
});

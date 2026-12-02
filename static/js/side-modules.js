// Explorer view (模块): groups -> modules -> tasks, a VS Code-style tree with thin indent guides (12 px per level).
// Calm at rest: no twisties. A module's status dot turns into a chevron on hover / keyboard focus; a collapsed module
// that still hides open tasks keeps its chevron. Finished modules sit in 「已完成（n）」 per group, done / declined tasks
// in folds per module. Task rows: [type][P] 名称 … [我 / claimer][status]; type and P are click-to-set slots.
// Mouse: single click OPENS (module → module tab, task → drawer); the chevron (shown on hover, or pinned while it hides
// open tasks), double-click and ←/→ expand or collapse. Groups and 已完成 folds have nothing to open, so a click toggles.
// Keyboard: ↑↓ Home End move, → expand/enter, ← collapse/parent, Enter open, Space toggle, F2 edit, Shift+F10 menu.
import { app } from "./store.js";
import { registerView } from "./layout.js";
import { registerActions, requestRender, openMenu } from "./core.js";
import { icon } from "./icons.js";
import { esc, avatar, pname, progressBar, pctOf, statusLabel } from "./util.js";
import { t } from "./t.js";
import { agentSquares } from "./members.js";
import { typeStack } from "./tasktypes.js";
import { sortTasks, prioBadge, prioRank, flowOf, flowLabel, typeSlot, prioSlot, meKey, drawerKey, isBusy, openTaskPanel, moreItems } from "./taskflow.js";
import { openModule } from "./commands.js";
import { moduleDialog, groupDialog } from "./structure.js";
import { moduleItems, aiItems, childrenOf, topLevel, sortLocal, statusMark, aiBadge, typeMark, prioMark, attachedBadge, localSel, openLocalPanel } from "./localwork.js";

const OPEN = (tk) => !["done", "rejected"].includes(tk.status);
const exp = (k, def) => app.ui.expanded[k] ?? def; // "t3*" keys: tree state reset once for the v3 defaults
const chev = `<span class="chev">${icon("chevR")}</span>`;
const ST = { claim: ["circle", "st-claim"], doing: ["circle", "st-doing"], review: ["warning", "st-review"], done: ["check", "st-done"], rejected: ["close", "st-rejected"] };

function statusIcon(m, tk) {
  if (isBusy(m.id, tk.id)) return `<span class="tst busy" title="${esc(t("common.busy"))}">${icon("sync", "spin")}</span>`;
  const key = tk.status === "rejected" ? "rejected" : ["claim", "doing", "review", "done"][flowOf(tk).step];
  return `<span class="tst ${ST[key][1]}">${icon(ST[key][0])}</span>`;
}
function claimer(tk) {
  if (!tk.claimedBy || tk.status === "done" || tk.status === "rejected") return "";
  if (tk.claimedBy === meKey()) return `<span class="me-pill" title="${esc(t("flow.mine"))}">${esc(t("explorer.me"))}</span>`;
  return avatar(tk.claimedBy, "xs", t("explorer.claimedBy"));
}

/* Rows are collected first ({key, anc, sel, html(guides)}) so the guide under the selected row's parent can be lit. */
function build(s) {
  const rows = [];
  const selTask = drawerKey();
  const selMod = !selTask && (app.ui.active || "").startsWith("module:") ? app.ui.active.slice(7) : null;
  const push = (key, anc, sel, html) => rows.push({ key, anc, sel, html });
  const lead = (rest, { can = false, pin = false, tog = "" } = {}) => `<span class="lead ${can ? "can" : ""} ${pin ? "pin" : ""}" ${can && tog ? `${tog} title="${esc(t("explorer.toggleTip"))}"` : ""}>${rest}${can ? chev : ""}</span>`;
  const attrs = (key, anc, extra) => `data-tk="${esc(key)}" data-parent="${esc(anc[anc.length - 1] || "")}" role="treeitem" aria-level="${anc.length + 1}" ${extra}`;

  const taskRow = (m, tk, anc) => {
    const key = `t:${m.id}/${tk.id}`, sel = selTask === `${m.id}/${tk.id}`;
    const tip = [tk.title, flowLabel(tk), tk.claimedBy ? pname(tk.claimedBy) : ""].filter(Boolean).join(" · ");
    push(key, anc, sel, (g) => `<div class="row tree-row t-row ${sel ? "selected" : ""} ${tk.status === "rejected" ? "declined" : ""}" data-key="t-${esc(m.id)}-${esc(tk.id)}" data-fx="task:${esc(m.id)}/${esc(tk.id)}"
      ${attrs(key, anc, `data-action="tf-open" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}"`)} title="${esc(tip)}">${g}${typeSlot(m, tk)}${prioSlot(m, tk)}<span class="label">${esc(tk.title)}</span><span class="end">${attachedBadge(m.id, tk.id)}${claimer(tk)}${statusIcon(m, tk)}</span></div>`);
  };
  // v13: agent-reported work as 需求-like rows (AI / 你交代的 badge, 失败 in red, children fold under the parent)
  const localRow = (it, anc) => {
    const key = "l:" + it.id, sel = localSel() === it.id, kids = childrenOf(it), ek = "t3l:" + it.id;
    const has = kids.length > 0, def = kids.some((c) => c.status !== "done"), expanded = has && exp(ek, def);
    const tog = `data-action="tree-toggle-key" data-id2="${esc(ek)}" data-def="${def ? 1 : 0}"`;
    const tip = [it.title, t("lw.st." + it.status), it.agent ? pname(it.agent) : ""].filter(Boolean).join(" · ");
    push(key, anc, sel, (g) => `<div class="row tree-row t-row lw-row ${sel ? "selected" : ""} ${it.status === "failed" ? "failed" : ""}" data-key="l-${esc(it.id)}"
      ${attrs(key, anc, `data-action="lw-open" data-id="${esc(it.id)}" ${has ? `data-dbl="tree-toggle-key" data-id2="${esc(ek)}" data-def="${def ? 1 : 0}" aria-expanded="${expanded}"` : ""}`)} title="${esc(tip)}">
      ${g}${has ? `<span class="lw-tw" style="left:${4 + (anc.length - 1) * 12}px">${lead("", { can: true, pin: true, tog })}</span>` : ""}<span class="slot ro">${typeMark(it)}</span><span class="slot ro">${prioMark(it)}</span><span class="label">${esc(it.title)}</span>
      <span class="end">${aiBadge(it)}${it.agent ? avatar(it.agent, "xs") : ""}${statusMark(it)}</span></div>`);
    if (expanded) sortLocal(kids).forEach((c) => localRow(c, [...anc, key]));
  };
  const fold = (kind, id, anc, label, children) => {
    const key = `f:${kind}:${id}`, ek = "t3" + key, open = exp(ek, false);
    push(key, anc, false, (g) => `<div class="row tree-row f-row" data-key="${esc(key)}" ${attrs(key, anc, `data-action="tree-toggle-key" data-id2="${esc(ek)}" data-def="0" aria-expanded="${open}"`)}>
      ${g}${lead(icon(kind === "r" ? "close" : "check", "rest"), { can: true })}<span class="label">${esc(label)}</span></div>`);
    if (open) children([...anc, key]);
  };
  const moduleRow = (m, anc) => {
    const key = "m:" + m.id, ek = "t3m:" + m.id;
    const loc = topLevel(moduleItems(m.id)), locOpen = loc.filter((x) => x.status !== "done"), locDone = loc.filter((x) => x.status === "done");
    const open = m.tasks.filter(OPEN), has = m.tasks.length > 0 || loc.length > 0, nOpen = open.length + locOpen.length, expanded = has && exp(ek, nOpen > 0);
    const top = open.reduce((best, tk) => (tk.priority && prioRank(tk.priority) < prioRank(best) ? tk.priority : best), null);
    const types = sortTasks(open).map((tk) => tk.type).filter(Boolean);
    const sel = selMod === m.id;
    const tip = `${m.name} · ${statusLabel(m.status)} · ${t("common.progressTip", { done: m.progress.done, total: m.progress.total, pct: pctOf(m.progress) })}`;
    const tog = `data-action="tree-toggle-key" data-id2="${esc(ek)}" data-def="${nOpen ? 1 : 0}"`;
    push(key, anc, sel, (g) => `<div class="row tree-row m-row ${sel ? "selected" : ""}" data-key="m-${esc(m.id)}" data-fx="mod:${esc(m.id)}" data-id="${esc(m.id)}"
      ${attrs(key, anc, `data-action="open-module" ${has ? `data-dbl="tree-toggle-key" data-id2="${esc(ek)}" data-def="${nOpen ? 1 : 0}" aria-expanded="${expanded}"` : ""}`)} title="${esc(tip)}">
      ${g}${lead(`<span class="dot st-${esc(m.status)}"></span>`, { can: has, pin: has && !expanded && nOpen > 0, tog })}<span class="label">${esc(m.name)}</span>
      <span class="end">${top ? prioBadge(top) : ""}${nOpen ? `<span class="ocount" title="${esc(t("explorer.openTasks", { n: nOpen }))}">${nOpen}</span>` : ""}${typeStack(types)}${agentSquares(m.id, { hollow: false })}
        <span class="hide-on-hover">${progressBar(m.progress, "mini")}</span><span class="hover-actions"><button class="icon-btn xs" data-action="tf-new" data-mod="${esc(m.id)}" title="${esc(t("tf.act.new"))}" aria-label="${esc(t("tf.act.new"))}">${icon("plus")}</button></span></span></div>`);
    if (!expanded) return;
    const kids = [...anc, key], tasks = sortTasks(m.tasks);
    // 你交代的 first; then requirements and AI work mixed by priority (stable: requirements before AI on ties)
    const pinned = sortLocal(locOpen.filter((x) => x.requestedBy === "user")), rest = sortLocal(locOpen.filter((x) => x.requestedBy !== "user"));
    pinned.forEach((it) => localRow(it, kids));
    const mixed = [...tasks.filter(OPEN).map((tk, i) => ({ p: prioRank(tk.priority), i, run: () => taskRow(m, tk, kids) })),
      ...rest.map((it, i) => ({ p: prioRank(it.priority), i: 1000 + i, run: () => localRow(it, kids) }))].sort((a, b) => a.p - b.p || a.i - b.i);
    mixed.forEach((x) => x.run());
    if (app.ui.treeOpenOnly) return;
    const done = tasks.filter((x) => x.status === "done"), rej = tasks.filter((x) => x.status === "rejected");
    if (done.length || locDone.length) fold("d", m.id, kids, t("explorer.doneN", { n: done.length + locDone.length }), (a) => { done.forEach((tk) => taskRow(m, tk, a)); locDone.forEach((it) => localRow(it, a)); });
    if (rej.length) fold("r", m.id, kids, t("explorer.rejectedN", { n: rej.length }), (a) => rej.forEach((tk) => taskRow(m, tk, a)));
  };

  for (const g of s.groups) {
    const mods = g.moduleIds.map((id) => app.mod(id)).filter(Boolean);
    const active = mods.filter((m) => m.status !== "done"), finished = mods.filter((m) => m.status === "done");
    const key = "g:" + g.id, ek = "t3g:" + g.id, open = exp(ek, active.length > 0);
    push(key, [], false, () => `<div class="row tree-row g-row" data-key="g-${esc(g.id)}" data-fx="grp:${esc(g.id)}" data-id="${esc(g.id)}"
      ${attrs(key, [], `data-action="tree-toggle-key" data-id2="${esc(ek)}" data-def="${active.length ? 1 : 0}" aria-expanded="${open}"`)} title="${esc([g.description, g.path].filter(Boolean).join(" · "))}">
      ${lead("", { can: true, pin: !open })}<span class="label">${esc(g.name)}</span><span class="end"><span class="mini-pct" title="${esc(t("common.progressTip", { done: g.progress.done, total: g.progress.total, pct: pctOf(g.progress) }))}">${pctOf(g.progress)}%</span></span></div>`);
    if (!open) continue;
    active.forEach((m) => moduleRow(m, [key]));
    if (finished.length && !app.ui.treeOpenOnly) fold("gd", g.id, [key], t("explorer.doneN", { n: finished.length }), (a) => finished.forEach((m) => moduleRow(m, a)));
  }
  const listed = new Set(s.groups.flatMap((g) => g.moduleIds));
  const orphans = s.modules.filter((m) => !listed.has(m.id) && m.tasks.length);
  if (orphans.length) {
    const key = "g:__unsorted", ek = "t3g:__unsorted", open = exp(ek, true), n = orphans.reduce((a, m) => a + m.tasks.filter(OPEN).length, 0);
    push(key, [], false, () => `<div class="row tree-row g-row unsorted" data-key="g-__unsorted" ${attrs(key, [], `data-action="tree-toggle-key" data-id2="${esc(ek)}" data-def="1" aria-expanded="${open}"`)} title="${esc(t("explorer.unsortedTip"))}">
      ${lead("", { can: true, pin: !open })}<span class="label">${esc(t("explorer.unsorted"))}</span><span class="end">${n ? `<span class="ocount">${n}</span>` : ""}</span></div>`);
    if (open) for (const m of orphans) {
      // the backend's 未归类 pseudo-module: list its requirements directly instead of a second 未归类 row
      if (/^_|unsorted|uncategor/i.test(m.id) || m.name === t("explorer.unsorted")) sortTasks(m.tasks).forEach((tk) => taskRow(m, tk, [key]));
      else moduleRow(m, [key]);
    }
  }
  const ai = topLevel(aiItems());
  if (ai.length) {
    const key = "g:__ai", ek = "t3g:__ai", open = exp(ek, true), aOpen = sortLocal(ai.filter((x) => x.status !== "done")), aDone = ai.filter((x) => x.status === "done");
    push(key, [], false, () => `<div class="row tree-row g-row ai-node" data-key="g-__ai" ${attrs(key, [], `data-action="tree-toggle-key" data-id2="${esc(ek)}" data-def="1" aria-expanded="${open}"`)} title="${esc(t("lw.aiModuleTip"))}">
      ${lead("", { can: true, pin: !open })}<span class="label">${esc(t("lw.aiModule"))}</span><span class="end">${aOpen.length ? `<span class="ocount">${aOpen.length}</span>` : ""}</span></div>`);
    if (open) {
      aOpen.forEach((it) => localRow(it, [key]));
      if (aDone.length && !app.ui.treeOpenOnly) fold("ad", "_ai", [key], t("explorer.doneN", { n: aDone.length }), (a) => aDone.forEach((it) => localRow(it, a)));
    }
  }
  return rows;
}

registerView("modules", {
  title: t("explorer.title"), icon: "modules", kbd: "Ctrl+Shift+E",
  actions: () => `<button class="btn sm sb-new" data-action="tf-new" title="${esc(t("tf.act.new"))}">${icon("plus")}${esc(t("tf.act.new"))}</button>
    <button class="btn secondary sm sb-new" data-action="st-new-group" title="${esc(t("st.act.newGroup"))}">${esc(t("st.act.newGroup"))}</button>
    <button class="icon-btn ${app.ui.treeOpenOnly ? "on" : ""}" data-action="tree-open-only" aria-pressed="${!!app.ui.treeOpenOnly}" title="${esc(t("explorer.openOnly"))}">${icon("filter")}</button>
    <button class="icon-btn" data-action="tree-more" title="${esc(t("explorer.more"))}" aria-label="${esc(t("explorer.more"))}">${icon("ellipsis")}</button>`,
  render() {
    const s = app.state;
    if (!s.groups.length) return `<div class="empty">${esc(t("explorer.empty"))}</div>`;
    const rows = build(s);
    const sel = rows.find((r) => r.sel), hot = sel ? sel.anc[sel.anc.length - 1] : null;
    const focusKey = (sel || rows[0] || {}).key;
    const guides = (anc) => anc.map((k) => `<i class="ig ${k === hot ? "on" : ""}" data-g="${esc(k)}"></i>`).join("");
    // roving tabindex: one row in the tab order, arrows move between rows
    return `<div role="tree" class="mod-tree" aria-label="${esc(t("explorer.title"))}">${rows.map((r) => r.html(guides(r.anc)).replace('role="treeitem"', `role="treeitem" tabindex="${r.key === focusKey ? 0 : -1}"`)).join("")}</div>`;
  },
});

// expansion keys
const setAll = (v) => { for (const g of app.state.groups) app.ui.expanded["t3g:" + g.id] = v; for (const m of app.state.modules) app.ui.expanded["t3m:" + m.id] = v; app.saveUi(); requestRender(); };
export function toggleKey(k, def) { app.ui.expanded[k] = !exp(k, def); app.saveUi(); requestRender(); }
export const moduleKey = (id) => "t3m:" + id;
export const groupKey = (id) => "t3g:" + id;
registerActions({
  "tree-toggle-key": (el) => toggleKey(el.dataset.id2, el.dataset.def === "1"),
  "tree-expand": () => setAll(true),
  "tree-collapse": () => setAll(false),
  "tree-open-only": () => { app.ui.treeOpenOnly = !app.ui.treeOpenOnly; app.saveUi(); requestRender(); },
  "tree-more": (el) => { const r = el.getBoundingClientRect(); openMenu(r.left, r.bottom + 4, [
    { label: t("st.act.newModule") + "…", icon: "plus", run: () => moduleDialog(null) },
    { label: t("st.act.newGroup") + "…", icon: "plus", run: () => groupDialog(null) },
    { sep: true },
    { label: t("explorer.expandAll"), icon: "expand", run: () => setAll(true) },
    { label: t("explorer.collapseAll"), icon: "collapse", run: () => setAll(false) }]); },
});

// hover: light the guide of the hovered row's parent (a <style> rule survives re-renders)
let hlStyle = null, hlKey = null;
document.addEventListener("mouseover", (ev) => {
  const row = ev.target.closest && ev.target.closest(".mod-tree .tree-row");
  const k = row ? row.dataset.parent || null : null;
  if (k === hlKey) return;
  hlKey = k;
  if (!hlStyle) { hlStyle = document.createElement("style"); document.head.appendChild(hlStyle); }
  hlStyle.textContent = k ? `.mod-tree .ig[data-g="${CSS.escape(k)}"]::before{background:var(--guide-hl)}` : "";
});

// keyboard (capture phase so core's Enter/Space → data-action does not also fire)
document.addEventListener("keydown", (ev) => {
  const row = ev.target;
  if (!row.matches || !row.matches(".mod-tree .tree-row")) return;
  const rows = [...row.closest(".mod-tree").querySelectorAll(".tree-row")], i = rows.indexOf(row);
  const go = (r) => { if (r) { r.focus(); r.scrollIntoView({ block: "nearest" }); } };
  const tog = row.dataset.id2, expanded = row.getAttribute("aria-expanded") === "true";
  const toggle = () => tog && toggleKey(tog, row.dataset.def === "1");
  const isTask = !!row.dataset.task, isMod = row.classList.contains("m-row"), isLocal = row.classList.contains("lw-row");
  const open = () => { if (isTask) openTaskPanel(row.dataset.mod, row.dataset.task); else if (isLocal) openLocalPanel(row.dataset.id); else if (isMod) openModule(row.dataset.id, false); else toggle(); };
  const menu = () => { const r = row.getBoundingClientRect(); row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 48, clientY: r.bottom })); };
  if (ev.key === "ArrowDown") go(rows[i + 1]);
  else if (ev.key === "ArrowUp") go(rows[i - 1]);
  else if (ev.key === "Home") go(rows[0]);
  else if (ev.key === "End") go(rows[rows.length - 1]);
  else if (ev.key === "ArrowRight") { if (tog && !expanded) toggle(); else if (tog) go(rows[i + 1]); else return; }
  else if (ev.key === "ArrowLeft") { if (tog && expanded) toggle(); else go(rows.find((r) => r.dataset.tk === row.dataset.parent)); }
  else if (ev.key === "Enter") open();
  else if (ev.key === " ") { if (tog) toggle(); else open(); }
  else if (ev.key === "F2" && isTask) { const m = app.mod(row.dataset.mod), tk = m && m.tasks.find((x) => x.id === row.dataset.task), edit = tk && moreItems(m, tk)[0]; if (edit && !edit.disabled) edit.run(); }
  else if (ev.key === "ContextMenu" || (ev.key === "F10" && ev.shiftKey)) menu();
  else return;
  ev.preventDefault(); ev.stopPropagation();
}, true);

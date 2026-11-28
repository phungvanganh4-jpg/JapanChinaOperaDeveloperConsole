// Explorer view: groups (mods) -> modules -> tasks. Module rows show the highest open priority, the open-task count,
// type chips, agent squares and progress; modules expand into task rows (sorted P0..P3, then type). Finished things
// start collapsed (done groups, done modules, and the 已完成 / 已驳回 sub-rows); manual expand/collapse is remembered.
import { app } from "./store.js";
import { registerView } from "./layout.js";
import { registerActions, requestRender } from "./core.js";
import { icon } from "./icons.js";
import { esc, avatar, avatarStack, progressBar, pctOf, statusLabel } from "./util.js";
import { t } from "./t.js";
import { agentSquares } from "./members.js";
import { typeIcon } from "./tasktypes.js";
import { sortTasks, prioBadge, prioRank, flowOf } from "./taskflow.js";

const OPEN = (tk) => !["done", "rejected"].includes(tk.status);
const exp = (k, def) => app.ui.expanded[k] ?? def;
const ST_ICON = { claim: ["circle", "st-claim"], doing: ["circle", "st-doing"], review: ["warning", "st-review"], done: ["check", "st-done"], rejected: ["close", "st-rejected"] };
function statusIcon(tk) {
  const key = tk.status === "rejected" ? "rejected" : ["claim", "doing", "review", "done"][flowOf(tk).step];
  const [ic, cls] = ST_ICON[key];
  return `<span class="tst ${cls}" title="${esc(tk.status === "rejected" ? t("common.task.rejected") : t("flow." + key))}">${icon(ic)}</span>`;
}
function taskRow(m, tk, depth) {
  return `<div class="row tree-row task-row" style="--d:${depth}" data-key="t-${esc(m.id)}-${esc(tk.id)}" data-fx="task:${esc(m.id)}/${esc(tk.id)}" data-action="tf-open" data-mod="${esc(m.id)}" data-task="${esc(tk.id)}" tabindex="0" role="treeitem" title="${esc(tk.title)}">
    <span class="indent"></span>${typeIcon(tk.type)}${prioBadge(tk.priority)}<span class="label">${esc(tk.title)}</span><span class="end">${statusIcon(tk)}</span></div>`;
}
function subFolder(key, label, list, m) {
  if (!list.length) return "";
  const open = exp(key, false);
  return `<div class="row tree-row sub-row" style="--d:3" data-key="${esc(key)}" data-action="tree-toggle-key" data-id="${esc(key)}" tabindex="0" role="treeitem" aria-expanded="${open}">
    <span class="indent"></span><span class="twist ${open ? "open" : ""}">${icon("chevR")}</span><span class="label faint">${esc(label)}</span></div>${open ? list.map((tk) => taskRow(m, tk, 4)).join("") : ""}`;
}
function moduleRow(m) {
  const onlyOpen = !!app.ui.treeOpenOnly;
  const open = m.tasks.filter(OPEN);
  const top = open.reduce((best, tk) => (prioRank(tk.priority) < prioRank(best) ? tk.priority : best), null);
  const types = [...new Set(sortTasks(open).map((tk) => tk.type).filter(Boolean))];
  const key = "tree:m:" + m.id;
  const expanded = exp(key, !["done", "planned"].includes(m.status));
  const tip = `${m.name} · ${statusLabel(m.status)} · ${t("common.progressTip", { done: m.progress.done, total: m.progress.total, pct: pctOf(m.progress) })}`;
  const humans = m.owners.filter((k) => app.state.people[k] && app.state.people[k].kind === "human");
  const row = `<div class="row tree-row mod-row ${app.ui.active === "module:" + m.id ? "selected" : ""}" style="--d:1" data-key="m-${esc(m.id)}" data-fx="mod:${esc(m.id)}" data-action="open-module" data-dbl="open-module-pinned" data-id="${esc(m.id)}" tabindex="0" role="treeitem" aria-expanded="${expanded}" title="${esc(tip)}">
    <span class="indent"></span><span class="twist ${expanded ? "open" : ""}" data-action="tree-toggle-key" data-id="${esc(key)}" data-def="${expanded ? 1 : 0}">${m.tasks.length ? icon("chevR") : ""}</span><span class="dot st-${esc(m.status)}"></span>
    <span class="label">${esc(m.name)}</span>
    <span class="end">${top ? prioBadge(top) : ""}${open.length ? `<span class="ocount" title="${esc(t("explorer.openTasks", { n: open.length }))}">${open.length}</span>` : ""}
      ${types.slice(0, 3).map((ty) => typeIcon(ty)).join("")}${types.length > 3 ? `<span class="faint more">+${types.length - 3}</span>` : ""}
      ${m.localChanges ? `<span class="dirty-ind" title="${esc(t("explorer.dirtyTip", { n: m.localChanges }))}">${m.localChanges}</span>` : ""}${agentSquares(m.id, { hollow: false })}${progressBar(m.progress, "mini")}</span></div>`;
  if (!expanded || !m.tasks.length) return row;
  const tasks = sortTasks(m.tasks);
  return row + tasks.filter(OPEN).map((tk) => taskRow(m, tk, 3)).join("")
    + (onlyOpen ? "" : subFolder("tree:done:" + m.id, t("explorer.doneN", { n: tasks.filter((x) => x.status === "done").length }), tasks.filter((x) => x.status === "done"), m)
      + subFolder("tree:rej:" + m.id, t("explorer.rejectedN", { n: tasks.filter((x) => x.status === "rejected").length }), tasks.filter((x) => x.status === "rejected"), m));
}

registerView("modules", {
  title: t("explorer.title"), icon: "modules", kbd: "Ctrl+Shift+E",
  actions: () => `<button class="btn sm sb-new" data-action="tf-new" title="${esc(t("tf.act.new"))}">${icon("plus")}${esc(t("tf.act.new"))}</button>
    <button class="icon-btn ${app.ui.treeOpenOnly ? "on" : ""}" data-action="tree-open-only" aria-pressed="${!!app.ui.treeOpenOnly}" title="${esc(t("explorer.openOnly"))}">${icon("filter")}</button>
    <button class="icon-btn" data-action="tree-expand" title="${esc(t("explorer.expandAll"))}">${icon("expand")}</button>
    <button class="icon-btn" data-action="tree-collapse" title="${esc(t("explorer.collapseAll"))}">${icon("collapse")}</button>`,
  render() {
    const s = app.state;
    if (!s.groups.length) return `<div class="empty">${esc(t("explorer.empty"))}</div>`;
    return `<div role="tree" class="mod-tree">${s.groups.map((g) => {
      const open = exp("tree:" + g.id, pctOf(g.progress) < 100);
      let mods = g.moduleIds.map((id) => app.mod(id)).filter(Boolean);
      if (app.ui.treeOpenOnly) mods = mods.filter((m) => m.status !== "done");
      const dirty = mods.reduce((a, m) => a + m.localChanges, 0);
      return `<div class="row tree-row group" style="--d:0" data-key="g-${esc(g.id)}" data-fx="grp:${esc(g.id)}" data-action="tree-toggle" data-id="${esc(g.id)}" data-def="${open ? 1 : 0}" tabindex="0" role="treeitem" aria-expanded="${open}" title="${esc(g.description)}">
          <span class="indent"></span><span class="twist ${open ? "open" : ""}">${icon("chevR")}</span><span class="label">${esc(g.name)}</span>
          <span class="desc">${esc(g.path)}</span><span class="end">${dirty ? `<span class="dirty-ind" title="${esc(t("explorer.dirtyTip", { n: dirty }))}"></span>` : ""}<span class="mini-pct">${pctOf(g.progress)}%</span></span></div>
        ${open ? mods.map(moduleRow).join("") : ""}`;
    }).join("")}</div>`;
  },
});

const setAll = (v) => { for (const g of app.state.groups) app.ui.expanded["tree:" + g.id] = v; for (const m of app.state.modules) app.ui.expanded["tree:m:" + m.id] = v; app.saveUi(); requestRender(); };
export function toggleKey(k, def) { app.ui.expanded[k] = !exp(k, def); app.saveUi(); requestRender(); }
registerActions({
  "tree-toggle": (el) => { const g = app.group(el.dataset.id); toggleKey("tree:" + el.dataset.id, g ? pctOf(g.progress) < 100 : true); },
  "tree-toggle-key": (el, ev) => { if (ev) ev.stopPropagation(); toggleKey(el.dataset.id, el.dataset.def === "1"); },
  "tree-expand": () => setAll(true),
  "tree-collapse": () => setAll(false),
  "tree-open-only": () => { app.ui.treeOpenOnly = !app.ui.treeOpenOnly; app.saveUi(); requestRender(); },
});

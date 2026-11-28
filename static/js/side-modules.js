// Explorer view: groups (mods) -> modules, with status dot, mini progress, owner avatars and dirty-file marker.
import { app } from "./store.js";
import { registerView } from "./layout.js";
import { registerActions, requestRender } from "./core.js";
import { icon } from "./icons.js";
import { esc, avatarStack, progressBar, pctOf, statusLabel } from "./util.js";
import { t } from "./t.js";
import { agentSquares } from "./members.js";

function moduleRow(m) {
  const active = app.ui.active === "module:" + m.id;
  const owners = m.owners.length ? m.owners : m.contributors.map((c) => c.person);
  const tip = `${m.name} · ${statusLabel(m.status)} · ${t("common.progressTip", { done: m.progress.done, total: m.progress.total, pct: pctOf(m.progress) })}\n${m.description}`;
  return `<div class="row tree-row ${active ? "selected" : ""}" style="--d:2" data-key="m-${esc(m.id)}" data-fx="mod:${esc(m.id)}" data-action="open-module" data-dbl="open-module-pinned" data-id="${esc(m.id)}" tabindex="0" role="treeitem" title="${esc(tip)}">
    <span class="indent"></span><span class="twist"></span><span class="dot st-${esc(m.status)}" title="${esc(statusLabel(m.status))}"></span>
    <span class="label">${esc(m.name)}</span>
    <span class="end">${m.localChanges ? `<span class="dirty-ind" title="${esc(t("explorer.dirtyTip", { n: m.localChanges }))}">${m.localChanges}</span>` : ""}
      ${agentSquares(m.id)}${avatarStack(owners.filter((k) => app.state.people[k] && app.state.people[k].kind === "human"), 3)}${progressBar(m.progress, "mini")}</span></div>`;
}

registerView("modules", {
  title: t("explorer.title"), icon: "modules", kbd: "Ctrl+Shift+E",
  actions: () => `<button class="icon-btn" data-action="tree-expand" title="${esc(t("explorer.expandAll"))}">${icon("expand")}</button>
    <button class="icon-btn" data-action="tree-collapse" title="${esc(t("explorer.collapseAll"))}">${icon("collapse")}</button>
    <button class="icon-btn" data-action="open-dashboard" title="${esc(t("explorer.openDashboard"))}">${icon("dashboard")}</button>`,
  render() {
    const s = app.state;
    if (!s.groups.length) return `<div class="empty">${esc(t("explorer.empty"))}</div>`;
    return `<div role="tree">${s.groups.map((g) => {
      const open = app.ui.expanded["tree:" + g.id] ?? true;
      const mods = g.moduleIds.map((id) => app.mod(id)).filter(Boolean);
      const dirty = mods.reduce((a, m) => a + m.localChanges, 0);
      return `<div class="row tree-row group" style="--d:0" data-key="g-${esc(g.id)}" data-fx="grp:${esc(g.id)}" data-action="tree-toggle" data-id="${esc(g.id)}" tabindex="0" role="treeitem" aria-expanded="${open}" title="${esc(g.description)}">
          <span class="indent"></span><span class="twist ${open ? "open" : ""}">${icon("chevR")}</span><span class="label">${esc(g.name)}</span>
          <span class="desc">${esc(g.path)}</span><span class="end">${dirty ? `<span class="dirty-ind" title="${esc(t("explorer.dirtyTip", { n: dirty }))}"></span>` : ""}<span class="mini-pct">${pctOf(g.progress)}%</span></span></div>
        ${open ? mods.map(moduleRow).join("") : ""}`;
    }).join("")}</div>`;
  },
});

registerActions({
  "tree-toggle": (el) => { const k = "tree:" + el.dataset.id; app.ui.expanded[k] = !(app.ui.expanded[k] ?? true); app.saveUi(); requestRender(); },
  "tree-expand": () => { for (const g of app.state.groups) app.ui.expanded["tree:" + g.id] = true; app.saveUi(); requestRender(); },
  "tree-collapse": () => { for (const g of app.state.groups) app.ui.expanded["tree:" + g.id] = false; app.saveUi(); requestRender(); },
});

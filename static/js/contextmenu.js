// Shared right-click menus (VS Code style). Views register a selector + item builder; the first match wins.
// The browser menu is suppressed on app surfaces but kept inside inputs/textareas (copy & paste).
import { app } from "./store.js";
import { actions, openMenu, toast, requestRender } from "./core.js";
import { copyText, basename } from "./util.js";
import { t } from "./t.js";
import { openModule, openCommit, openAsset, openDiff } from "./commands.js";
import { openTaskPanel, stepActions, moreItems, typeItems, prioItems, canWrite, tokenFixItem } from "./taskflow.js";
import { showView } from "./layout.js";
import { toggleKey, moduleKey, groupKey } from "./side-modules.js";
import { groupMenuItems, moduleMenuItems } from "./structure.js";

const registry = [];
/** registerContext(selector, (el, ev) => items[]); items: {label, icon?, kbd?, danger?, disabled?, run} | {sep:true} */
export function registerContext(selector, build) { registry.push({ selector, build }); }
const copy = (text, what) => { copyText(text); toast("ok", t("ctx.copied", { what }), text, 2500); };
const fake = (data) => ({ dataset: data, getBoundingClientRect: () => ({ left: 0, bottom: 0, width: 0 }), tagName: "DIV", classList: { contains: () => false } });
const call = (name, data) => () => { const fn = actions[name]; if (fn) { const r = fn(fake(data), null); if (r && r.catch) r.catch(() => {}); } };
const task = (mid, tid) => { const m = app.mod(mid); return { m, tk: m && m.tasks.find((x) => x.id === tid) }; };

document.addEventListener("contextmenu", (ev) => {
  const tgt = ev.target;
  if (tgt.closest && tgt.closest("input, textarea, [contenteditable=true], .sel, pre, code")) return; // keep native copy/paste
  if (ev.defaultPrevented) return;                                                                      // data-ctx (tabs) handled in core
  ev.preventDefault();
  for (const r of registry) {
    const el = tgt.closest && tgt.closest(r.selector);
    if (!el) continue;
    const items = (r.build(el, ev) || []).filter(Boolean);
    while (items.length && items[items.length - 1].sep) items.pop();
    if (items.length) openMenu(ev.clientX, ev.clientY, items);
    return;
  }
});

// ---------- task rows / cards ----------
// Order (rule table): open · edits · step actions · decline/delete · links/copy.
registerContext("[data-action=tf-open], .tcard, .my-row", (el) => {
  const { m, tk } = task(el.dataset.mod, el.dataset.task);
  if (!tk) return [];
  const data = { mod: m.id, task: tk.id };
  const more = moreItems(m, tk);
  const steps = stepActions(tk).filter((a) => canWrite() || a.act === "tf-brief").flatMap((a) => [{ label: a.label, run: call(a.act, data) }, ...(a.side ? [{ label: a.side.label, run: call(a.side.act, data) }] : [])]);
  return [{ label: t("ctx.open"), icon: "kanban", kbd: "Enter", run: () => openTaskPanel(m.id, tk.id) },
    { sep: true },
    ...(canWrite() ? [{ ...more[0], label: more[0].label + "…", kbd: "F2" },
      { label: t("ctx.setType"), icon: "tag", sub: () => typeItems(m, tk) },
      { label: t("ctx.setPrio"), icon: "warning", sub: () => prioItems(m, tk) }] : [tokenFixItem()]),
    ...(steps.length ? [{ sep: true }, ...steps] : []),
    ...(canWrite() ? [{ sep: true }, ...more.slice(1).filter((it) => !it.sep).map((it) => ({ ...it, label: it.label + "…", danger: it.label === t("tf.act.delete") }))] : []),
    { sep: true },
    { label: t("tf.act.discuss"), icon: "comment", run: () => openTaskPanel(m.id, tk.id, { focusComposer: true }) },
    { label: t("ctx.openIssue"), icon: "external", disabled: !tk.issue, run: () => window.open(tk.issue.url, "_blank", "noopener") },
    { label: t("ctx.copyTaskId"), icon: "copy", run: () => copy(`${m.id}/${tk.id}`, t("ctx.taskId")) }];
});
// ---------- module rows / cards ----------
registerContext(".tree-row.m-row, .mcard", (el) => {
  const id = el.dataset.id; const m = app.mod(id); if (!m) return [];
  const has = m.tasks.length > 0, open = app.ui.expanded[moduleKey(id)] ?? m.tasks.some((x) => !["done", "rejected"].includes(x.status));
  return [{ label: t("ctx.openModule"), icon: "modules", kbd: "Enter", run: () => openModule(id, false) },
    ...(has && el.classList.contains("tree-row") ? [{ label: open ? t("ctx.collapse") : t("ctx.expand"), icon: "chevR", kbd: t("ctx.dblClick"), run: () => toggleKey(moduleKey(id), m.tasks.some((x) => !["done", "rejected"].includes(x.status))) }] : []),
    { label: t("ctx.newTaskHere"), icon: "plus", run: call("tf-new", { mod: id }) },
    { sep: true }, ...moduleMenuItems(m),
    { sep: true }, { label: t("ctx.copyModuleId"), icon: "copy", run: () => copy(id, t("ctx.moduleId")) }];
});
// ---------- group rows ----------
registerContext(".tree-row.g-row", (el) => {
  const gid = el.dataset.id, g = app.group(gid);
  return [...(g ? [...groupMenuItems(g), { sep: true }] : []),
    { label: t("ctx.newTaskPick"), icon: "plus", run: call("tf-new", {}) },
    { sep: true },
    { label: t("ctx.collapseOthers"), icon: "collapse", run: () => { for (const g of app.state.groups) app.ui.expanded[groupKey(g.id)] = g.id === gid; app.saveUi(); requestRender(); } },
    { label: t("explorer.expandAll"), icon: "expand", run: () => actions["tree-expand"]() },
    { label: t("explorer.collapseAll"), icon: "collapse", run: () => actions["tree-collapse"]() }];
});
// ---------- branches ----------
registerContext(".branch-card", (el) => {
  const name = (el.dataset.key || "").replace(/^b-/, ""); const b = app.state.branches.find((x) => x.name === name); if (!b) return [];
  const pr = (app.state.pulls || []).find((p) => p.branch === name);
  const [, mid, tid] = name.split("/"); const { tk } = task(mid, tid);
  return [{ label: t("ctx.viewCommit"), icon: "commit", run: () => openCommit(b.sha) },
    { label: t("ctx.openPr"), icon: "pr", disabled: !pr, run: () => window.open(pr.url, "_blank", "noopener") },
    { label: t("ctx.openTask"), icon: "kanban", disabled: !tk, run: () => openTaskPanel(mid, tid) },
    { sep: true }, { label: t("ctx.copyBranch"), icon: "copy", run: () => copy(name, t("ctx.branch")) }];
});
// ---------- commits ----------
registerContext("[data-action=open-commit]", (el) => {
  const sha = el.dataset.sha; if (!sha) return [];
  return [{ label: t("ctx.viewCommit"), icon: "commit", run: () => openCommit(sha) }, { label: t("ctx.copySha"), icon: "copy", run: () => copy(sha, "SHA") }];
});
// ---------- assets ----------
registerContext(".tree-row[data-action=open-asset], .tex-thumb", (el) => {
  const type = el.dataset.type, id = el.dataset.id;
  const rec = app.assets && [...app.assets.textures, ...app.assets.models, ...app.assets.items, ...app.assets.blockstates].find((x) => x.id === id);
  return [{ label: t("ctx.preview"), icon: "texture", run: () => openAsset(type, id, false) },
    { label: t("ctx.preview3d"), icon: "cube", disabled: type === "texture" && !(rec && rec.usedBy && rec.usedBy.length) && !/entity/.test(id), run: () => { const tb = openAsset(type, id, false); if (tb) tb.layout = type === "texture" ? "split" : "3d"; requestRender(); } },
    { sep: true }, { label: t("ctx.copyAssetId"), icon: "copy", run: () => copy(id, t("ctx.assetId")) },
    { label: t("ctx.copyPath"), icon: "copy", disabled: !rec, run: () => copy(rec.path, t("ctx.path")) }];
});
// ---------- people ----------
registerContext(".person-card, .acard, .who-human", (el) => {
  const key = (el.dataset.fx || (el.querySelector("[data-fx]") || {}).dataset?.fx || "").replace(/^p:/, ""); const p = app.state.people[key]; if (!p) return [];
  return [{ label: t("ctx.theirTasks"), icon: "kanban", run: () => showView("team") },
    { label: t("ctx.copyGithub"), icon: "copy", disabled: !p.github, run: () => copy(p.github, "GitHub") }];
});
// ---------- empty list areas ----------
registerContext(".sb-body, .ed-pane", () => [{ label: t("tf.act.new"), icon: "plus", run: call("tf-new", {}) },
  { label: t("ctx.refresh"), icon: "refresh", run: async () => { try { app.emit("state", await app.api.getState()); } catch { /* ignore */ } } }]);
export { basename };

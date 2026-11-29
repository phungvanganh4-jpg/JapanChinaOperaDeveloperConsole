// 工程 / 模块 editing (contract v12): create, edit and delete with busy / toast / undo, like 需求.
// The 模块 dialog's 对应文件 field previews its globs live (GET /api/paths/match, debounced).
import { app } from "./store.js";
import { registerActions, toast } from "./core.js";
import { icon } from "./icons.js";
import { esc } from "./util.js";
import { t } from "./t.js";
import { act, dialog, field, canWrite, tokenFixItem } from "./taskflow.js";
import { openAccount } from "./account.js";

const val = (dlg, name) => (dlg.querySelector(`[name="${name}"]`).value || "").trim();
const globsOf = (text) => text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const newId = (r, kind) => r && (r.id || r[kind] || (r.result && r.result.id)) || null;
/** Visible modules of a group (what 删除工程 must wait for). */
export const groupModules = (g) => g.moduleIds.map((id) => app.mod(id)).filter(Boolean);
const guard = () => { if (canWrite()) return true; toast("warn", t("tf.guard.token")); openAccount(2); return false; };

// ---------- 工程 ----------
export function groupDialog(g = null) {
  if (!guard()) return;
  dialog(t(g ? "st.act.editGroup" : "st.act.newGroup"), g ? g.name : "",
    field(t("st.f.name"), `<input class="input" name="name" maxlength="60" autofocus value="${esc(g ? g.name : "")}" placeholder="${esc(t("st.f.groupPh"))}">`)
    + field(t("st.f.desc"), `<textarea class="textarea" name="desc" rows="3" placeholder="${esc(t("st.f.descPh"))}">${esc(g ? g.description || "" : "")}</textarea>`),
    g ? t("common.save") : t("tf.act.create"), (dlg) => {
      const name = val(dlg, "name"), description = val(dlg, "desc");
      if (!g) return act("/api/group/new", { name, description }, t("st.op.newGroup", { name }), () => t("st.toast.groupCreated", { name }),
        { what: `${t("st.act.newGroup")} · ${name}`, inv: (r) => (newId(r, "groupId") ? { path: "/api/group/delete", body: { groupId: newId(r, "groupId") } } : null) });
      const body = { groupId: g.id }, prev = { groupId: g.id };
      if (name !== g.name) { body.name = name; prev.name = g.name; }
      if (description !== (g.description || "")) { body.description = description; prev.description = g.description || ""; }
      if (Object.keys(body).length === 1) return null;
      return act("/api/group/edit", body, t("st.op.editGroup", { name: g.name }), () => t("st.toast.groupEdited"),
        { what: `${t("st.act.editGroup")} · ${g.name}`, inv: { path: "/api/group/edit", body: prev } });
    }, { validate: (dlg) => val(dlg, "name").length > 0 });
}
export function deleteGroup(g) {
  if (!guard()) return;
  if (groupModules(g).length) { toast("warn", t("st.groupNotEmpty"), t("st.groupNotEmptyN", { n: groupModules(g).length })); return; }
  dialog(t("st.act.deleteGroup"), "", `<div class="note danger-note">${esc(t("st.dlg.deleteGroup", { name: g.name }))}</div>`, t("st.act.deleteGroup"),
    () => act("/api/group/delete", { groupId: g.id }, t("st.op.deleteGroup", { name: g.name }), () => t("st.toast.groupDeleted"),
      { what: `${t("st.act.deleteGroup")} · ${g.name}`, inv: { path: "/api/group/undelete", body: { groupId: g.id } } }), { danger: true });
}

// ---------- 模块 ----------
let matchTimer = 0, matchSeq = 0;
function mountPaths(dlg) {
  const ta = dlg.querySelector('[name="paths"]'), out = dlg.querySelector(".st-match");
  if (!ta || !out) return;
  const run = () => {
    const globs = globsOf(ta.value), seq = ++matchSeq;
    if (!globs.length) { out.innerHTML = `<span class="faint">${esc(t("st.f.matchEmpty"))}</span>`; return; }
    out.innerHTML = `<span class="faint">${icon("sync", "spin inline-ic")}${esc(t("st.f.matching"))}</span>`;
    app.api.get("/api/paths/match?" + globs.map((g) => "glob=" + encodeURIComponent(g)).join("&"))
      .then((r) => {
        if (seq !== matchSeq) return;
        const sample = (r.sample || []).slice(0, 5);
        out.innerHTML = `<b class="${r.count ? "" : "warn"}">${esc(r.count ? t("st.f.match", { n: r.count }) : t("st.f.matchNone"))}</b>${sample.map((p) => `<div class="mono">${esc(p)}</div>`).join("")}${r.count > sample.length ? `<div class="faint">…</div>` : ""}`;
      })
      .catch((e) => { if (seq === matchSeq) out.innerHTML = `<span class="warn">${esc(e && e.status === 404 ? t("st.f.matchUnavailable") : t("st.f.matchErr", { error: e.message || String(e) }))}</span>`; });
  };
  ta.addEventListener("input", () => { clearTimeout(matchTimer); matchTimer = setTimeout(run, 350); });
  run();
}
export function moduleDialog(m = null, groupId = null) {
  if (!guard()) return;
  const gid = m ? m.group : groupId || (app.state.groups[0] || {}).id;
  const groups = app.state.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === gid ? "selected" : ""}>${esc(g.name)}</option>`).join("");
  const paths = m ? (m.paths || []).join("\n") : "";
  dialog(t(m ? "st.act.editModule" : "st.act.newModule"), m ? m.name : "",
    field(t("st.f.name"), `<input class="input" name="name" maxlength="60" autofocus value="${esc(m ? m.name : "")}" placeholder="${esc(t("st.f.modulePh"))}">`)
    + field(t("st.f.desc"), `<textarea class="textarea" name="desc" rows="2" placeholder="${esc(t("st.f.descPh"))}">${esc(m ? m.description || "" : "")}</textarea>`)
    + field(t("st.f.group"), `<select class="select" name="group">${groups}</select>`)
    + field(t("st.f.paths"), `<textarea class="textarea mono st-paths" name="paths" rows="3" spellcheck="false" placeholder="region-meme/**/faction/**">${esc(paths)}</textarea>
        <div class="faint st-hint">${esc(t("st.f.pathsHint"))}</div><div class="st-match" aria-live="polite"></div>`),
    m ? t("common.save") : t("tf.act.create"), (dlg) => {
      const name = val(dlg, "name"), description = val(dlg, "desc"), groupIdNew = val(dlg, "group"), globs = globsOf(dlg.querySelector('[name="paths"]').value);
      if (!m) return act("/api/module/new", { groupId: groupIdNew, name, description, paths: globs }, t("st.op.newModule", { name }), () => t("st.toast.moduleCreated", { name }),
        { what: `${t("st.act.newModule")} · ${name}`, inv: (r) => (newId(r, "moduleId") ? { path: "/api/module/delete", body: { moduleId: newId(r, "moduleId") } } : null) });
      const body = { moduleId: m.id }, prev = { moduleId: m.id };
      if (name !== m.name) { body.name = name; prev.name = m.name; }
      if (description !== (m.description || "")) { body.description = description; prev.description = m.description || ""; }
      if (groupIdNew !== m.group) { body.groupId = groupIdNew; prev.groupId = m.group; }
      if (globs.join("\n") !== (m.paths || []).join("\n")) { body.paths = globs; prev.paths = m.paths || []; }
      if (Object.keys(body).length === 1) return null;
      return act("/api/module/edit", body, t("st.op.editModule", { name: m.name }), () => t("st.toast.moduleEdited"),
        { what: `${t("st.act.editModule")} · ${m.name}`, inv: { path: "/api/module/edit", body: prev } });
    }, { validate: (dlg) => val(dlg, "name").length > 0 && !!val(dlg, "group"), mount: mountPaths });
}
export function deleteModule(m) {
  if (!guard()) return;
  const n = m.tasks.filter((x) => x.status !== "done").length;
  dialog(t("st.act.deleteModule"), "", `<div class="note danger-note">${esc(t("st.dlg.deleteModule", { name: m.name, n }))}</div>`, t("st.act.deleteModule"),
    () => act("/api/module/delete", { moduleId: m.id }, t("st.op.deleteModule", { name: m.name }), () => t(m.tasks.length ? "st.toast.moduleDeleted" : "st.toast.moduleDeletedEmpty"),
      { what: `${t("st.act.deleteModule")} · ${m.name}`, inv: { path: "/api/module/undelete", body: { moduleId: m.id } } }), { danger: true });
}

/** Right-click items (tree rows). Without a token: the single 「需要令牌 · 去设置」 item. */
export function groupMenuItems(g) {
  if (!canWrite()) return [tokenFixItem()];
  return [{ label: t("st.act.newModule") + "…", icon: "plus", run: () => moduleDialog(null, g.id) },
    { label: t("st.act.editGroup") + "…", icon: "edit", run: () => groupDialog(g) },
    { label: t("st.act.deleteGroup") + "…", icon: "trash", danger: true, run: () => deleteGroup(g) }];
}
export function moduleMenuItems(m) {
  if (!canWrite()) return [tokenFixItem()];
  return [{ label: t("st.act.editModule") + "…", icon: "edit", run: () => moduleDialog(m) },
    { label: t("st.act.deleteModule") + "…", icon: "trash", danger: true, run: () => deleteModule(m) }];
}

registerActions({
  "st-new-group": () => groupDialog(null),
  "st-new-module": (el) => moduleDialog(null, (el && el.dataset && el.dataset.group) || null),
  "st-edit-module": (el) => { const m = app.mod(el.dataset.id); if (m) moduleDialog(m); },
  "st-delete-module": (el) => { const m = app.mod(el.dataset.id); if (m) deleteModule(m); },
});

// Commands: git actions, "open X" actions, the command palette (Ctrl+Shift+P / F1) and quick open (Ctrl+P).
// Pushing is never a one-click action anywhere: every push entry point only opens the push preview tab.
import { app } from "./store.js";
import { registerActions, actions, runOp, openOverlay, requestRender } from "./core.js";
import { openTab } from "./tabs.js";
import { showView, togglePanel, showPanel, views } from "./layout.js";
import { icon } from "./icons.js";
import { esc } from "./util.js";
import { t } from "./t.js";

export const openModule = (id, preview = true) => openTab({ id: "module:" + id, kind: "module", params: { id } }, { preview });
export const openCommit = (sha) => sha && openTab({ id: "commit:" + sha, kind: "commit", params: { sha } }, { preview: true });
export const openPush = () => openTab({ id: "push", kind: "push", params: {} });
export const openDiff = (path, staged, preview = true) => openTab({ id: `diff:${staged ? 1 : 0}:${path}`, kind: "diff", params: { path, staged: !!staged } }, { preview });
export const openAsset = (type, id, preview = true) => openTab({ id: `asset:${type}:${id}`, kind: "asset", params: { type, id } }, { preview });
export const openDashboard = () => openTab({ id: "dashboard", kind: "dashboard", params: {} });

registerActions({
  "git-fetch": () => runOp("fetch", "/api/fetch", {}, t("palette.cmd.fetch")),
  "git-pull": () => runOp("pull", "/api/pull", {}, t("palette.cmd.pull")),
  "open-push": () => openPush(),
  "open-dashboard": () => openDashboard(),
  "open-module": (el, ev) => openModule(el.dataset.id, !(ev && ev.type === "dblclick")),
  "open-module-pinned": (el) => openModule(el.dataset.id, false),
  "open-commit": (el) => openCommit(el.dataset.sha),
  "open-asset": (el) => openAsset(el.dataset.type, el.dataset.id),
  "open-asset-pinned": (el) => openAsset(el.dataset.type, el.dataset.id, false),
  "show-scm": () => showView("scm"),
  "show-problems": () => showPanel("problems"),
  "palette": () => openPalette(">"),
  "quick-open": () => openPalette(""),
  "open-url": (el) => { const u = el.dataset.url; if (u) window.open(u, "_blank", "noopener"); },
});
app.on("cmd", (name) => { const fn = actions[name]; if (fn) fn(document.body, null); });

function commandList() {
  const C = (id, run, kbd = "") => ({ id, label: t("palette.cmd." + id), run, kbd });
  const list = [
    C("fetch", () => actions["git-fetch"]()),
    C("pull", () => actions["git-pull"]()),
    C("pushPreview", openPush),
    C("stageAll", () => actions["scm-stage-all"] && actions["scm-stage-all"]()),
    C("commit", () => { showView("scm"); setTimeout(() => document.getElementById("scm-msg")?.focus(), 30); }),
    C("dashboard", openDashboard),
    C("openModule", () => setTimeout(() => openPalette("@"), 0), "Ctrl+P"),
    C("openAsset", () => setTimeout(() => openPalette("#"), 0)),
    C("togglePanel", () => togglePanel(), "Ctrl+J"),
    C("toggleSidebar", () => actions["toggle-sidebar"](), "Ctrl+B"),
    C("showOutput", () => showPanel("output")),
    C("showOps", () => showPanel("ops")),
    C("showProblems", () => showPanel("problems")),
    C("reload", async () => { try { const st = await app.api.getState(); app.emit("state", st); } catch (e) { console.error(e); } }),
  ];
  for (const v of Object.values(views)) list.push({ id: "view." + v.id, label: t("palette.cmd.showView", { view: v.title }), run: () => showView(v.id), kbd: v.kbd || "" });
  if (app.mock) for (const sc of app.api.scenarios || []) list.push({ id: sc.id, label: t("palette." + sc.id), run: sc.run });
  return list;
}
function moduleList() {
  return app.state.modules.map((m) => ({ id: m.id, label: m.name, desc: `${app.group(m.group)?.name || ""} · ${t("palette.moduleDesc", { done: m.progress.done, total: m.progress.total })}`, ic: "modules", run: () => openModule(m.id, false) }));
}
function assetList() {
  const a = app.assets;
  if (!a) { app.emit("need-assets"); return []; }
  return [
    ...a.textures.map((x) => ({ id: x.id, label: x.id, desc: t("palette.assetTexture", { w: x.width, h: x.height }), ic: "texture", run: () => openAsset("texture", x.id, false) })),
    ...a.models.map((x) => ({ id: x.id, label: x.id, desc: t("palette.assetModel"), ic: "cube", run: () => openAsset("model", x.id, false) })),
    ...a.blockstates.map((x) => ({ id: x.id, label: x.id, desc: t("palette.assetBlockstate"), ic: "layers", run: () => openAsset("blockstate", x.id, false) })),
    ...a.items.map((x) => ({ id: x.id, label: x.id, desc: t("palette.assetItem"), ic: "symbolColor", run: () => openAsset("item", x.id, false) })),
  ];
}

/** Subsequence fuzzy match; returns highlighted HTML or null. */
function fuzzy(label, q) {
  if (!q) return { score: 0, html: esc(label) };
  const L = label.toLowerCase(), Q = q.toLowerCase();
  const direct = L.indexOf(Q);
  if (direct >= 0) return { score: 100 - direct, html: esc(label.slice(0, direct)) + "<mark>" + esc(label.slice(direct, direct + q.length)) + "</mark>" + esc(label.slice(direct + q.length)) };
  let i = 0, out = "", score = 0;
  for (let k = 0; k < label.length; k++) {
    if (i < Q.length && L[k] === Q[i]) { out += "<mark>" + esc(label[k]) + "</mark>"; i++; score += 1; } else out += esc(label[k]);
  }
  return i === Q.length ? { score, html: out } : null;
}

export function openPalette(initial = ">") {
  openOverlay((wrap, close) => {
    wrap.className = "overlay";
    wrap.innerHTML = `<div class="qi" role="dialog" aria-label="${esc(t("activity.palette"))}"><input type="text" spellcheck="false" aria-label="${esc(t("activity.palette"))}" placeholder="${esc(t("palette.placeholder"))}"><div class="qi-list" role="listbox"></div><div class="qi-sep"></div></div>`;
    const input = wrap.querySelector("input"), listEl = wrap.querySelector(".qi-list"), foot = wrap.querySelector(".qi-sep");
    let items = [], sel = 0;
    const refresh = () => {
      const v = input.value;
      let src, q, mode;
      if (v.startsWith(">")) { mode = "cmd"; src = commandList(); q = v.slice(1).trim(); }
      else if (v.startsWith("#")) { mode = "asset"; src = assetList(); q = v.slice(1).trim(); }
      else { mode = "module"; src = moduleList(); q = v.replace(/^@/, "").trim(); }
      foot.textContent = t("palette.foot." + mode);
      items = src.map((it) => ({ it, m: fuzzy(it.label, q) || (it.desc && q && fuzzy(it.desc, q) ? { score: -1, html: esc(it.label) } : null) })).filter((x) => x.m)
        .sort((a, b) => b.m.score - a.m.score).slice(0, 60);
      sel = Math.min(sel, Math.max(0, items.length - 1));
      listEl.innerHTML = items.length ? items.map((x, i) => `<div class="qi-item ${i === sel ? "on" : ""}" role="option" aria-selected="${i === sel}" data-i="${i}">
        ${x.it.ic ? icon(x.it.ic) : ""}<span>${x.m.html}</span>${x.it.desc ? `<span class="qd">${esc(x.it.desc)}</span>` : ""}
        ${x.it.kbd ? `<span class="qk">${x.it.kbd.split("+").map((k) => `<span class="kbd">${esc(k)}</span>`).join("+")}</span>` : ""}</div>`).join("")
        : `<div class="qi-empty">${esc(t(mode === "asset" && !app.assets ? "common.loading" : "palette.noMatch"))}</div>`;
      const on = listEl.querySelector(".on"); if (on) on.scrollIntoView({ block: "nearest" });
    };
    const choose = (i) => { const x = items[i]; if (!x) return; close(); x.it.run(); };
    input.addEventListener("input", () => { sel = 0; refresh(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); refresh(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); refresh(); }
      else if (e.key === "Enter") { e.preventDefault(); choose(sel); }
    });
    listEl.addEventListener("mousemove", (e) => { const r = e.target.closest("[data-i]"); if (r && +r.dataset.i !== sel) { sel = +r.dataset.i; listEl.querySelectorAll(".qi-item").forEach((n, i) => n.classList.toggle("on", i === sel)); } });
    listEl.addEventListener("click", (e) => { const r = e.target.closest("[data-i]"); if (r) choose(+r.dataset.i); });
    wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
    const offAssets = () => { if (document.contains(input) && input.value.startsWith("#")) refresh(); };
    app.on("assets", offAssets);
    input.value = initial;
    refresh();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });
}

document.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  const ctrl = e.ctrlKey || e.metaKey;
  if ((ctrl && e.shiftKey && k === "p") || e.key === "F1") { e.preventDefault(); openPalette(">"); }
  else if (ctrl && !e.shiftKey && k === "p") { e.preventDefault(); openPalette(""); }
  else if (ctrl && !e.shiftKey && k === "j") { e.preventDefault(); togglePanel(); }
  else if (ctrl && !e.shiftKey && k === "b") { e.preventDefault(); actions["toggle-sidebar"](); }
  else if (ctrl && e.shiftKey && k === "g") { e.preventDefault(); showView("scm"); }
  else if (ctrl && e.shiftKey && k === "e") { e.preventDefault(); showView("modules"); }
  else if (ctrl && e.shiftKey && k === "y") { e.preventDefault(); showPanel("output"); }
  else if (ctrl && e.shiftKey && k === "m") { e.preventDefault(); showPanel("problems"); }
  else return;
  requestRender();
});

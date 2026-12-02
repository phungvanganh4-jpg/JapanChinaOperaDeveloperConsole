// v13 §13.1: self-update prompt (「控制台有新版本（N 个更新）」 [立即升级] [稍后] [跳过此版本]; blocked shows only the reason)
// and the restart overlay: on SSE `restart`, poll GET /api/health until `instance` changes, then reload.
import { app } from "./store.js";
import { addRegion, registerActions, requestRender, runOp } from "./core.js";
import { icon } from "./icons.js";
import { esc } from "./util.js";
import { t } from "./t.js";

let later = false;        // 「稍后」: hidden until the next start (this page load)
let instance = null;      // /api/health instance of the running server
let restarting = null;    // {reason, since}
const root = document.createElement("div"); root.id = "update-root"; document.body.appendChild(root);

export const updateState = () => (app.state && app.state.update) || app.update || null;
export function setUpdate(u) { app.update = u || null; requestRender(); }
export function initUpdate() {
  if (!app.api) return;
  app.api.get("/api/update").then(setUpdate).catch(() => {});
  app.api.get("/api/health").then((h) => { instance = h && h.instance; }).catch(() => {});
}
export function onRestart(r) {
  restarting = { reason: (r && r.reason) || "", since: Date.now() };
  requestRender();
  const poll = () => {
    app.api.get("/api/health").then((h) => {
      if (h && h.instance && h.instance !== instance) { location.reload(); return; }
      setTimeout(poll, 1000);
    }).catch(() => setTimeout(poll, 1000));
  };
  setTimeout(poll, 800);
}

addRegion({
  name: "update", el: () => root,
  html: () => {
    if (restarting) return `<div class="up-restart" role="alertdialog" aria-live="assertive"><div class="up-rbox">${icon("sync", "spin")}<b>${esc(t("up.restarting"))}</b>
      ${restarting.reason ? `<div class="faint">${esc(restarting.reason)}</div>` : ""}<div class="faint">${esc(t("up.restartHint"))}</div></div></div>`;
    const u = updateState();
    if (!u || later || u.skipped) return "";
    if (u.status === "blocked") return `<div class="up-card blocked" role="status"><div class="up-head">${icon("warning")}<b>${esc(t("up.blocked"))}</b><span class="grow"></span>
      <button class="icon-btn" data-action="up-later" title="${esc(t("up.later"))}">${icon("close")}</button></div><div class="up-reason">${esc(u.blockedReason || u.error || "")}</div></div>`;
    if (u.status !== "available" && u.status !== "applying") return "";
    const ch = u.changes || [], shown = ch.slice(0, 6);
    return `<div class="up-card" role="status"><div class="up-head">${icon("rocket")}<b>${esc(t("up.title", { n: u.behind || ch.length }))}</b></div>
      <div class="up-ver faint mono">${esc(u.current || t("up.unknown"))} → ${esc(u.latest || "")}</div>
      ${shown.length ? `<ul class="up-list">${shown.map((c) => `<li>${esc(c)}</li>`).join("")}${ch.length > shown.length ? `<li class="faint">${esc(t("up.more", { n: ch.length - shown.length }))}</li>` : ""}</ul>` : ""}
      <div class="up-btns"><button class="btn sm" data-action="up-apply" ${u.status === "applying" ? "disabled" : ""}>${esc(t("up.apply"))}</button>
        <button class="btn secondary sm" data-action="up-later">${esc(t("up.later"))}</button><button class="btn secondary sm" data-action="up-skip">${esc(t("up.skip"))}</button></div></div>`;
  },
});

registerActions({
  "up-apply": () => runOp("update", "/api/update/apply", {}, t("up.op.apply")),
  "up-later": () => { later = true; requestRender(); },
  "up-skip": () => { const u = updateState(); return runOp("update", "/api/update/skip", { sha: u && u.latest }, t("up.op.skip")).then((r) => { if (r && r.ok) { later = true; requestRender(); } return r; }); },
});

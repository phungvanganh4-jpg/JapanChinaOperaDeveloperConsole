// Status bar: branch, ahead/behind, problems, GitHub sync state (relative time ticks every second), remote HEAD, API mode.
import { app } from "./store.js";
import { addRegion, registerActions, openMenu } from "./core.js";
import { icon } from "./icons.js";
import { esc, rel, abs } from "./util.js";
import { t, th } from "./t.js";
import { problems } from "./panel.js";
import { accountItem } from "./account.js";
import { planStatusItem } from "./plan.js";

/** Overall "does this view match GitHub right now" verdict, shared by the status bar and the dashboard. */
export function syncInfo(s = app.state) {
  const sy = s.sync;
  const since = (iso) => (iso ? rel(iso) : "—");
  const tip = t("status.sync.tip", { check: sy.lastRemoteCheckAt ? abs(sy.lastRemoteCheckAt) : "—", fetch: sy.lastFetchAt ? abs(sy.lastFetchAt) : "—", n: sy.pollSeconds });
  if (app.conn === "reconnecting") return { level: "warn", icon: "plug", text: t("status.sync.reconnecting"), tip: t("status.sync.reconnectingTip"), ok: false };
  if (app.conn === "connecting") return { level: "ok", icon: "sync", spin: true, text: t("status.sync.connecting"), tip, ok: false };
  switch (sy.status) {
    case "syncing": return { level: "ok", icon: "sync", spin: true, text: t("status.sync.syncing"), tip, ok: true };
    case "offline": return { level: "warn", icon: "cloudOff", text: t("status.sync.offline", { time: since(sy.lastRemoteCheckAt) }), tip: (sy.lastError || "") + "\n" + tip, ok: false };
    case "auth_required": return { level: "warn", icon: "lock", text: t("status.sync.auth"), tip: (sy.lastError || "") + "\n" + tip, ok: false };
    case "error": return { level: "error", icon: "error", text: t("status.sync.error"), tip: (sy.lastError || "") + "\n" + tip, ok: false };
    default: {
      const age = (Date.now() - Date.parse(sy.lastRemoteCheckAt || 0)) / 1000;
      if (!sy.lastRemoteCheckAt || age > Math.max(3 * sy.pollSeconds, 30)) return { level: "warn", icon: "clock", text: t("status.sync.stale", { time: since(sy.lastRemoteCheckAt) }), tip, ok: false };
      if (sy.remoteHead && sy.localTrackingHead && sy.remoteHead !== sy.localTrackingHead) return { level: "ok", icon: "fetch", text: t("status.sync.remoteNew"), tip, ok: false };
      return { level: "ok", icon: "check", text: t("status.sync.live", { time: since(sy.lastRemoteCheckAt) }), tip, ok: true };
    }
  }
}

addRegion({
  name: "statusbar", el: () => document.getElementById("statusbar"),
  html: () => {
    const s = app.state;
    const l = s.local;
    const si = syncInfo(s);
    const sb = document.getElementById("statusbar");
    sb.classList.toggle("warn", si.level === "warn");
    sb.classList.toggle("error", si.level === "error");
    const probs = problems(s);
    const nErr = probs.filter((p) => p.sev === "error").length, nWarn = probs.filter((p) => p.sev === "warn").length;
    const branch = l.detached ? t("status.detached", { sha: l.head.slice(0, 7) }) : l.branch || "—";
    const rl = s.sync.api.rateLimit;
    const api = s.sync.api.mode === "none" ? t("status.api.none") : !s.sync.api.ok ? t("status.api.error") : rl ? t("status.api.token", { remaining: rl.remaining, limit: rl.limit }) : t("status.api.tokenNoRate");
    const apiTip = s.sync.api.mode === "none" ? t("status.api.tipNone") : s.sync.api.error || (rl ? t("status.api.tipToken", { time: abs(rl.resetAt) }) : "");
    return `<div class="sb-left">
      <a class="sbi click remote" href="${esc(s.repo.url)}" target="_blank" rel="noopener" title="${esc(t("status.remoteTip", { repo: `${s.repo.owner}/${s.repo.name}`, url: s.repo.url }))}">${icon("repo")}<span>${esc(s.repo.name)}</span></a>
      ${app.mock ? `<span class="sbi demo" title="${esc(t("common.demo.tip"))}">${th("common.demo.badge")}</span>` : ""}
      <button class="sbi click" data-action="show-view" data-id="branches" title="${esc(t("status.branchTip", { branch, upstream: l.upstream || "—", sha: l.head }))}">${icon("branch")}<span>${esc(branch)}${l.conflicts ? " !" : ""}</span></button>
      <span class="sbi" data-fx="sync-ab" title="${esc(t("status.abTip2", { ahead: l.ahead, behind: l.behind }))}"><span>${l.behind}↓ ${l.ahead}↑</span></span>
      ${l.behind ? `<button class="sbi click sbi-pull" data-action="git-pull" title="${esc(t("status.pullTip", { n: l.behind }))}">${icon("pull")}<span>${esc(t("status.pull"))}</span></button>` : ""}
      <button class="sbi click" data-action="show-problems" title="${esc(t("status.problemsTip", { errors: nErr, warnings: nWarn, total: probs.length }))}">${icon("error")}<span>${nErr}</span>${icon("warning")}<span>${nWarn}</span></button>
    </div><div class="sb-right">
      <button class="sbi click" data-action="sync-state-menu" title="${esc(si.tip)}">${icon(si.icon, si.spin ? "spin" : "")}<span>${esc(si.text)}</span></button>
      <button class="sbi click" data-action="open-commit" data-sha="${esc(s.sync.remoteHead || "")}" data-fx="remote" ${s.sync.remoteHead ? "" : "disabled"} title="${esc(s.sync.remoteHead ? t("status.remoteHeadTip", { branch: s.repo.defaultBranch, sha: s.sync.remoteHead }) : t("status.remoteHeadUnknown"))}">${icon("cloud")}<span class="mono">${esc(s.sync.remoteHead ? s.sync.remoteHead.slice(0, 7) : "—")}</span></button>
      ${(() => { const n = app.pending.size; if (!n) return ""; const slow = [...app.pending.values()].some((x) => Date.now() - x.start > 30000);
        return `<button class="sbi click ${slow ? "sbi-warn" : ""}" data-action="pending-menu" title="${esc(t("status.pendingTip"))}">${icon("sync", "spin")}<span>${esc(t("status.pending", { n }))}</span></button>`; })()}
      ${planStatusItem()}
      ${(() => { const ai = accountItem(); return ai ? `<button class="sbi click ${ai.level === "warn" ? "sbi-warn" : ""}" data-action="open-account" title="${esc(ai.tip)}">${icon(ai.level === "warn" ? "warning" : "person")}<span>${esc(ai.text)}</span></button>` : ""; })()}
      <button class="sbi click" data-action="show-view" data-id="github" title="${esc(apiTip)}">${icon("github")}<span>${esc(api)}</span></button>
      <span class="sbi" title="${esc(t("status.versionTip", { v: s.version, time: abs(s.generatedAt) }))}">${icon("bell")}</span>
    </div>`;
  },
});

registerActions({
  "pending-menu": (el) => {
    const r = el.getBoundingClientRect();
    const items = [...app.pending.values()].map((x) => { const s = Math.floor((Date.now() - x.start) / 1000); return { label: t("status.pendingItem", { title: x.title, s }) + (s > 30 ? " · " + t("status.pendingSlow") : ""), icon: s > 30 ? "warning" : "sync", disabled: true, run() {} }; });
    openMenu(r.left, r.top - 30 * Math.max(1, items.length) - 10, items.length ? items : [{ label: t("status.pendingNone"), disabled: true, run() {} }]);
  },
  "sync-menu": (el) => {
    const r = el.getBoundingClientRect();
    const l = app.state.local;
    openMenu(r.left, r.top - 110, [
      { label: t("status.menu.pull", { n: l.behind }), icon: "pull", run: () => app.emit("cmd", "git-pull") },
      { label: t("status.menu.push", { n: l.ahead }), icon: "push", run: () => app.emit("cmd", "open-push") },
      { label: t("status.menu.fetch"), icon: "fetch", run: () => app.emit("cmd", "git-fetch") },
    ]);
  },
  "sync-state-menu": (el) => {
    const r = el.getBoundingClientRect();
    openMenu(r.left, r.top - 84, [
      { label: t("status.menu.fetch"), icon: "fetch", run: () => app.emit("cmd", "git-fetch") },
      { label: t("status.menu.problems"), icon: "warning", run: () => app.emit("cmd", "show-problems") },
    ]);
  },
});

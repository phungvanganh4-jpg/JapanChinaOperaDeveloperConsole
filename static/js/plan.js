// Plan changes via auto-merged PRs (contract v7): banner + "submit plan changes" dialog (POST /api/plan/submit),
// the resulting PR / auto-merge state, and a status-bar item while the plan PR is open.
import { app } from "./store.js";
import { registerActions, openDialog, runOp, requestRender } from "./core.js";
import { icon } from "./icons.js";
import { esc } from "./util.js";
import { t, th } from "./t.js";

let last = null; // { pr, autoMerge } from the most recent submit in this session
let busy = false;

/** Banner for the SCM view and module tab; empty when the plan is clean and no plan PR is pending. */
export function planBanner() {
  const p = app.state.plan;
  if (!p) return "";
  const pr = p.pr || (last && last.pr);
  const auto = p.pr ? p.pr.autoMerge : last ? last.autoMerge : null;
  const prLine = pr && (!p.pr || p.pr.state !== "merged") ? `<div class="plan-pr">${icon("pr", "inline-ic")}<a href="${esc(pr.url)}" target="_blank" rel="noopener">${esc(t("plan.pr", { n: pr.number }))}</a>
      <span class="badge ${p.pr && p.pr.state === "merged" ? "merged" : "plain"}">${esc(t("plan.prState." + ((p.pr && p.pr.state) || "open")))}</span>
      ${auto === false ? `<span class="plan-hint">${icon("warning", "inline-ic")}${esc(t("plan.noAutoMerge"))}</span>` : auto ? `<span class="faint">${esc(t("plan.autoMerge"))}</span>` : ""}</div>` : "";
  if (!p.dirty) return prLine ? `<div class="banner info plan-banner">${icon("info")}<div class="b-body">${prLine}</div></div>` : "";
  return `<div class="banner warn plan-banner">${icon("warning")}<div class="b-body"><b>${esc(t("plan.dirty", { files: (p.files || []).join("、") || "roadmap.json" }))}</b>
      <div class="faint">${esc(t("plan.dirtyHint"))}</div>${prLine}</div>
    <button class="btn sm" data-action="plan-submit" ${busy ? "disabled" : ""}>${busy ? icon("sync", "spin") : icon("push")}${esc(t("plan.submit"))}</button></div>`;
}

/** Status-bar item while the latest plan PR is open. */
export function planStatusItem() {
  const p = app.state.plan;
  if (!p || !p.pr || p.pr.state !== "open") return "";
  return `<a class="sbi click" href="${esc(p.pr.url)}" target="_blank" rel="noopener" title="${esc(t(p.pr.autoMerge ? "plan.sbTipAuto" : "plan.sbTipManual", { n: p.pr.number }))}">${icon("pr")}<span>${esc(t("plan.sb", { n: p.pr.number }))}</span></a>`;
}

registerActions({
  "plan-submit": () => {
    const p = app.state.plan || {};
    openDialog(`<h3>${esc(t("plan.dlgTitle"))}</h3><div class="sub">${esc((p.files || []).join("、"))}</div>
      <div class="field"><label>${esc(t("plan.dlgMessage"))}</label><input class="input" name="msg" maxlength="100" placeholder="${esc(t("plan.dlgPlaceholder"))}"></div>
      <div class="note">${th("plan.dlgNote", { trailer: "<code>Plan-Change: true</code>" })}</div>
      <div class="btns"><button class="btn secondary" data-k="cancel">${esc(t("common.cancel"))}</button><button class="btn" data-k="ok">${icon("push")}${esc(t("plan.submit"))}</button></div>`, (dlg, close) => {
      dlg.querySelector('[data-k="cancel"]').onclick = close;
      dlg.querySelector('[data-k="ok"]').onclick = async () => {
        const message = dlg.querySelector('[name="msg"]').value.trim();
        close();
        busy = true; requestRender();
        try {
          const r = await runOp("task", "/api/plan/submit", message ? { message } : {}, t("plan.op"));
          if (r && r.ok && r.pr) last = { pr: { ...r.pr, state: "open" }, autoMerge: !!r.autoMerge };
        } finally { busy = false; requestRender(); }
      };
      dlg.querySelector('[name="msg"]').focus();
    });
  },
});

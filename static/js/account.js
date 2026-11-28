// Accounts and login (contract v2 + v8): a guided, numbered setup (account -> GitHub features -> push check -> identity)
// with a capability summary, used both by the account tab and the first-run welcome screen. Tokens are only sent.
import { app } from "./store.js";
import { addRegion, registerActions, requestRender, runOp, toast, onAfterRender } from "./core.js";
import { registerKind, openTab } from "./tabs.js";
import { icon } from "./icons.js";
import { esc, relSpan, abs } from "./util.js";
import { t, th } from "./t.js";

const busy = {};
let welcomeSkipped = false, manualOpen = false, pendingStep = null, validateTimer = 0;
const auth = () => (app.state && app.state.auth) || null;
export function openAccount(step) {
  if (step) { pendingStep = step; if (step === 2) manualOpen = manualOpen || false; }
  openTab({ id: "account", kind: "account", params: {} });
  requestRender();
}
const apiOk = (a) => !!(a && a.token && a.token.present && a.token.ok !== false);
const gitOk = (a) => !!(a && (a.account || apiOk(a)));
const repoName = () => `${app.state.repo.owner}/${app.state.repo.name}`;

/** Status-bar item text/level for the current account. */
export function accountItem() {
  const a = auth();
  if (!a) return null;
  const name = a.account || (a.token && a.token.ok && a.token.login) || null;
  const level = a.needsSetup || !apiOk(a) || a.canPush === false ? "warn" : "ok";
  const tip = [name ? t("account.sb.tipAccount", { name, method: t("account.method." + a.method) }) : t("account.sb.tipNone"),
    apiOk(a) ? t("account.sum.full") : t("account.sum.gitOnly"), a.checkedAt ? t("account.check.at", { time: abs(a.checkedAt) }) : ""].filter(Boolean).join("\n");
  return { text: name || t("account.sb.none"), level, tip };
}

/** "Turn on GitHub features" actions for any API-off empty state/banner. compact = inline buttons. */
export function apiCta(compact = false) {
  const a = auth();
  if (!a || apiOk(a)) return "";
  const hint = a.token && (a.token.hint || (a.token.present && a.token.ok === false ? a.token.error : null));
  const sz = compact ? "sm" : "";
  const main = a.account
    ? `<button class="btn ${sz}" data-action="acct-use-login" ${busy.uselogin ? "disabled" : ""} title="${esc(t("account.api.useLoginTip", { name: a.account }))}">${busy.uselogin ? icon("sync", "spin") : icon("sparkle")}${esc(t("account.cta.use"))}</button>`
    : `<button class="btn ${sz}" data-action="acct-pick">${icon("person")}${esc(t("account.cta.pick"))}</button>`;
  return `<div class="api-cta-inline" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center;margin-top:8px">
    ${compact ? "" : `<div class="faint">${esc(a.account ? t("account.cta.willUse", { name: a.account }) : t("account.cta.noAccount"))}</div>`}
    ${hint ? `<div class="faint" style="color:var(--error,#f48771)">${esc(hint)}</div>` : ""}
    ${main}<a href="#" data-action="acct-open2">${esc(t("account.cta.manual"))}</a></div>`;
}

async function act(key, path, body, title) {
  busy[key] = true; requestRender();
  try { return await runOp("auth", path, body, title); } finally { busy[key] = false; requestRender(); }
}

// ---------- step building blocks ----------
function summary(a) {
  const [cls, ic, text, goto] = !gitOk(a) ? ["err", "error", t("account.sum.none"), 1] : !apiOk(a) ? ["warn", "warning", t("account.sum.gitOnly"), 2] : a.canPush === false ? ["warn", "warning", t("account.sum.noPush"), 3] : ["ok", "pass", t("account.sum.full"), 0];
  const row = (ok, label) => `<span class="cap ${ok ? "on" : "off"}">${icon(ok ? "check" : "close", "inline-ic")}${esc(label)}</span>`;
  return `<div class="setup-sum ${cls}">${icon(ic)}<div class="b-body"><b>${esc(text)}</b>
    <div class="caps">${row(gitOk(a), t("account.cap.git"))}${row(apiOk(a), t("account.cap.tasks"))}${row(apiOk(a), t("account.cap.prs"))}${row(a.canPush === true, t("account.cap.push"))}</div></div>
    ${goto ? `<button class="btn sm" data-action="acct-goto" data-id="${goto}">${esc(t("account.sum.goto", { n: goto }))}</button>` : ""}</div>`;
}
function step(n, title, state, body) {
  const mark = state === "ok" ? icon("check") : state === "warn" ? icon("warning") : `<span>${n}</span>`;
  return `<section class="gstep ${state}" id="gstep-${n}" data-key="gstep-${n}"><div class="gs-n" title="${esc(t("account.step.state." + state))}">${mark}</div>
    <div class="gs-body"><h2>${esc(t("account.step.n", { n }))} · ${esc(title)}</h2>${body}</div></section>`;
}
function accountList(a, big = false) {
  if (!a.accounts.length) return `<div class="faint acct-empty">${esc(t("account.gcm.none"))}</div>`;
  return `<div class="acct-list ${big ? "big" : ""}">${a.accounts.map((name) => {
    const cur = name === a.account;
    return `<div class="acct-row ${cur ? "current" : ""}" data-key="acc-${esc(name)}"><span class="av lg" style="--c:#4fc1ff">${esc(name.slice(0, 2).toUpperCase())}</span>
      <div class="grow"><div class="acct-name">${esc(name)}</div><div class="faint">${esc(t(cur ? "account.gcm.current" : "account.gcm.available"))}</div></div>
      ${cur ? `<span class="badge default">${esc(t("account.gcm.inUse"))}</span>` : `<button class="btn ${big ? "" : "secondary"} sm" data-action="acct-select" data-id="${esc(name)}" ${busy.select ? "disabled" : ""}>${esc(t("account.gcm.use"))}</button>`}</div>`;
  }).join("")}</div>`;
}
function loginBlock() {
  return busy.login ? `<div class="banner info">${icon("sync", "spin")}<div class="b-body"><b>${esc(t("account.login.waiting"))}</b><br>${esc(t("account.login.waitingHint"))}</div></div>`
    : `<button class="btn secondary" data-action="acct-login">${icon("external")}${esc(t("account.login.button"))}</button>`;
}
function step1(a) {
  return step(1, t("account.step1"), a.account ? "ok" : "warn", `<div class="faint acct-hint">${esc(t("account.gcm.hint"))}</div>${accountList(a)}
    <div class="acct-actions">${loginBlock()}<button class="btn secondary" data-action="acct-refresh" ${busy.refresh ? "disabled" : ""}>${icon("refresh")}${esc(t("account.gcm.refresh"))}</button></div>`);
}
function step2(a) {
  const tk = a.token || {};
  const on = apiOk(a);
  const hint = tk.hint || (tk.present && tk.ok === false ? tk.error : null) || (!tk.present && tk.error ? tk.error : null);
  const url = `https://github.com/settings/tokens/new?scopes=repo&description=${encodeURIComponent(`${app.state.repo.name} DevConsole`)}`;
  const status = on ? `<div class="acct-status ok">${icon("pass")}<span>${esc(t("account.api.on", { login: tk.login || "?", source: t("account.token.source." + (tk.source || "file")) }))}</span>
      <span class="grow"></span><button class="btn secondary sm" data-action="acct-token-clear" ${busy.token ? "disabled" : ""}>${esc(t(tk.source === "login" ? "account.api.offLogin" : "account.token.clear"))}</button></div>` : "";
  const oneClick = on ? "" : `<div class="api-cta"><button class="btn lg" data-action="acct-use-login" ${!a.account || busy.uselogin ? "disabled" : ""} title="${esc(a.account ? t("account.api.useLoginTip", { name: a.account }) : t("account.api.needAccount"))}">
      ${busy.uselogin ? icon("sync", "spin") : icon("sparkle")}${esc(t("account.api.useLogin"))}</button><div class="faint acct-hint">${esc(a.account ? t("account.api.useLoginNote", { name: a.account }) : t("account.api.needAccount"))}</div></div>`;
  const manual = on ? "" : `<details class="api-manual" ${manualOpen ? "open" : ""} data-key="api-manual"><summary data-action="acct-manual">${esc(t("account.api.manual"))}</summary>
      <ol class="guide"><li>${th("account.api.g1", { link: `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(t("account.api.g1Link"))}</a>` })}</li>
        <li>${esc(t("account.api.g2"))}</li><li>${esc(t("account.api.g3"))}</li><li>${esc(t("account.api.g4"))}</li></ol>
      <div class="acct-form"><input class="input" type="password" id="acct-token" data-preserve data-input="acct-token-typed" autocomplete="off" spellcheck="false" placeholder="${esc(t("account.token.placeholder"))}" aria-label="${esc(t("account.token.title"))}">
        <button class="btn" data-action="acct-token-save" ${busy.token ? "disabled" : ""}>${busy.token ? icon("sync", "spin") : ""}${esc(t("account.token.save"))}</button></div>
      <div class="faint acct-hint">${th("account.api.classicOnly", { repo: esc(repoName()) })}</div></details>`;
  return step(2, t("account.step2"), on ? "ok" : "warn", `<div class="faint acct-hint">${esc(t("account.api.why"))}</div>${status}
    ${hint && !on ? `<div class="banner error api-hint">${icon("error")}<div class="b-body"><b>${esc(t("account.api.failed"))}</b><br>${esc(hint)}</div></div>` : ""}${oneClick}${manual}`);
}
function step3(a) {
  const check = a.canPush == null ? ["info", t("account.check.never")] : a.canPush ? ["pass", t("account.check.ok", { repo: repoName() })] : ["error", t("account.check.denied")];
  return step(3, t("account.step3"), a.canPush ? "ok" : a.canPush === false ? "warn" : "todo", `<div class="acct-status ${check[0] === "pass" ? "ok" : check[0] === "error" ? "err" : ""}">${icon(check[0])}<span>${esc(check[1])}</span>${a.checkedAt ? relSpan(a.checkedAt, t("account.check.atRel"), "faint") : ""}</div>
    ${a.checkError ? `<div class="acct-err">${esc(a.checkError)}</div>` : ""}
    <div class="acct-actions"><button class="btn secondary" data-action="acct-check" ${busy.check || !gitOk(a) ? "disabled" : ""}>${busy.check ? icon("sync", "spin") : icon("lock")}${esc(t("account.check.button"))}</button><span class="faint acct-hint">${esc(t("account.check.hint"))}</span></div>`);
}
function step4(a) {
  return step(4, t("account.step4"), a.identity && a.identity.name && a.identity.email ? "ok" : "warn", `<div class="faint acct-hint">${esc(t("account.identity.hint"))} <span class="badge plain">${esc(t("account.identity.scope." + a.identity.scope))}</span></div>
    <div class="acct-grid"><label for="acct-name">${esc(t("account.identity.name"))}</label><input class="input" id="acct-name" data-preserve value="${esc(a.identity.name)}" autocomplete="off">
      <label for="acct-email">${esc(t("account.identity.email"))}</label><input class="input" id="acct-email" data-preserve value="${esc(a.identity.email)}" autocomplete="off"></div>
    <div class="acct-actions"><button class="btn secondary" data-action="acct-identity" ${busy.identity ? "disabled" : ""}>${esc(t("account.identity.save"))}</button></div>`);
}

function accountPage() {
  const a = auth();
  if (!a) return `<div class="empty" style="padding:40px">${esc(t("account.unsupported"))}</div>`;
  return `<div class="settings"><h1>${icon("person")}${esc(t("account.title"))}</h1><div class="faint">${esc(t("account.sub"))}</div>
    ${summary(a)}${step1(a)}${step2(a)}${step3(a)}${step4(a)}</div>`;
}
registerKind("account", {
  icon: "person", iconCls: "c-blue",
  title: () => t("account.tab"), crumbs: () => [t("account.tab")],
  load() { refresh(); },
  render: accountPage,
  mount(tab, pane) {
    if (!pendingStep) return;
    const el = pane.querySelector(`#gstep-${pendingStep}`);
    if (el) { el.scrollIntoView({ block: "start", behavior: "smooth" }); el.classList.add("fx-flash"); el.addEventListener("animationend", () => el.classList.remove("fx-flash"), { once: true }); pendingStep = null; }
  },
});

// ---------- first-run welcome: the same steps, focused on 1 and 2 ----------
const root = document.createElement("div");
root.id = "welcome-root";
document.body.appendChild(root);
addRegion({
  name: "welcome", el: root,
  html: () => {
    const a = auth();
    if (!a || !a.needsSetup || welcomeSkipped) return "";
    return `<div class="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title"><div class="welcome-card">
      <div class="welcome-hero"><span class="tb-logo welcome-logo">${esc((app.state.repo.name || "?")[0].toUpperCase())}</span><div><h1 id="welcome-title">${esc(t("welcome.title", { repo: app.state.repo.name }))}</h1>
        <div class="faint">${esc(t("welcome.sub"))}</div></div></div>
      ${summary(a)}${step1(a)}${step2(a)}
      <div class="welcome-foot"><span class="faint">${esc(t("welcome.identity", { name: a.identity.name || "—", email: a.identity.email || "—" }))} <a href="#" data-action="open-account">${esc(t("welcome.change"))}</a></span>
        <span class="grow"></span><button class="btn secondary" data-action="welcome-skip">${esc(t("welcome.skip"))}</button></div>
    </div></div>`;
  },
});

async function refresh() {
  busy.refresh = true; requestRender();
  try { const a = await app.api.get("/api/auth"); if (a && app.state) app.state = { ...app.state, auth: a }; }
  catch (e) { toast("error", t("account.refreshFailed"), String(e.message || e)); }
  finally { busy.refresh = false; requestRender(); }
}
let wasSetup = null;
app.on("snapshot", ({ next }) => {
  const now = !!(next.auth && next.auth.needsSetup);
  if (wasSetup === true && !now) toast("ok", t("welcome.done"), next.auth.account || (next.auth.token && next.auth.token.login) || "");
  wasSetup = now;
});
async function saveToken(token) {
  document.querySelectorAll("#acct-token").forEach((x) => { x.value = ""; });
  await act("token", "/api/auth/token", { token }, t("account.op.token"));
}
onAfterRender(() => { const d = document.querySelector(".api-manual"); if (d) manualOpen = d.open; });

registerActions({
  "open-account": (el, ev) => { if (ev) ev.preventDefault(); welcomeSkipped = true; openAccount(); },
  "acct-open2": (el, ev) => { if (ev) ev.preventDefault(); openAccount(2); },
  "acct-pick": () => openAccount(1),
  "acct-goto": (el) => { const n = +el.dataset.id; const w = document.querySelector(`.welcome #gstep-${n}`); if (w) { w.scrollIntoView({ block: "start", behavior: "smooth" }); return; } openAccount(n); },
  "welcome-skip": () => { welcomeSkipped = true; requestRender(); },
  "acct-manual": () => { setTimeout(() => { const d = document.querySelector(".api-manual"); manualOpen = !!(d && d.open); }, 0); },
  "acct-select": (el) => act("select", "/api/auth/select", { account: el.dataset.id }, t("account.op.select", { name: el.dataset.id })),
  "acct-login": () => act("login", "/api/auth/login", {}, t("account.op.login")),
  "acct-check": () => act("check", "/api/auth/check", {}, t("account.op.check")),
  "acct-refresh": () => refresh(),
  "acct-use-login": () => act("uselogin", "/api/auth/use-login", {}, t("account.op.useLogin")),
  "acct-token-typed": (el) => {
    clearTimeout(validateTimer);
    const v = el.value.trim();
    if (/^(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,})$/.test(v)) validateTimer = setTimeout(() => saveToken(v), 400); // a complete-looking token: validate instantly
  },
  "acct-token-save": async () => {
    const el = [...document.querySelectorAll("#acct-token")].find((x) => x.value.trim());
    if (!el) { toast("warn", t("account.token.empty")); return; }
    clearTimeout(validateTimer);
    await saveToken(el.value.trim());
  },
  "acct-token-clear": () => act("token", "/api/auth/token", { token: null }, t("account.op.tokenClear")),
  "acct-identity": () => {
    const name = (document.getElementById("acct-name") || {}).value || "", email = (document.getElementById("acct-email") || {}).value || "";
    if (!name.trim() || !/.+@.+/.test(email)) { toast("warn", t("account.identity.invalid")); return; }
    return act("identity", "/api/identity", { name: name.trim(), email: email.trim() }, t("account.op.identity"));
  },
});

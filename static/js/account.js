// Accounts and login (contract v2): status-bar account item, the account settings tab, and the first-run welcome
// screen shown while auth.needsSetup is true. Tokens are only ever sent, never rendered back.
import { app } from "./store.js";
import { addRegion, registerActions, requestRender, runOp, toast } from "./core.js";
import { registerKind, openTab } from "./tabs.js";
import { icon } from "./icons.js";
import { esc, relSpan, abs } from "./util.js";
import { t, th } from "./t.js";

const busy = {};
let welcomeSkipped = false;
export const openAccount = () => openTab({ id: "account", kind: "account", params: {} });
const auth = () => (app.state && app.state.auth) || null;

/** Status-bar item text/level for the current account. */
export function accountItem() {
  const a = auth();
  if (!a) return null;
  const name = a.account || (a.token && a.token.ok && a.token.login) || null;
  const level = a.needsSetup ? "warn" : a.canPush === false ? "warn" : "ok";
  const tip = [name ? t("account.sb.tipAccount", { name, method: t("account.method." + a.method) }) : t("account.sb.tipNone"),
    a.canPush == null ? t("account.check.never") : a.canPush ? t("account.check.ok", { repo: `${app.state.repo.owner}/${app.state.repo.name}` }) : t("account.check.denied"),
    a.checkedAt ? t("account.check.at", { time: abs(a.checkedAt) }) : ""].filter(Boolean).join("\n");
  return { text: name || t("account.sb.none"), level, tip };
}

async function act(key, kind, path, body, title) {
  busy[key] = true; requestRender();
  try { return await runOp(kind, path, body, title); } finally { busy[key] = false; requestRender(); }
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
function tokenForm(a) {
  const tk = a.token || {};
  const status = tk.present ? (tk.ok ? t("account.token.ok", { login: tk.login || "?", source: tk.source ? t("account.token.source." + tk.source) : "" }) : t("account.token.bad")) : tk.error ? t("account.token.bad") : t("account.token.absent");
  return `<div class="acct-status ${tk.present && tk.ok ? "ok" : tk.error || (tk.present && !tk.ok) ? "err" : ""}">${icon(tk.present && tk.ok ? "pass" : tk.error ? "error" : "info")}<span>${esc(status)}</span></div>
    ${tk.error ? `<div class="acct-err">${esc(tk.error)}</div>` : ""}
    <div class="acct-form"><input class="input" type="password" id="acct-token" data-preserve autocomplete="off" spellcheck="false" placeholder="${esc(t("account.token.placeholder"))}" aria-label="${esc(t("account.token.title"))}">
      <button class="btn" data-action="acct-token-save" ${busy.token ? "disabled" : ""}>${busy.token ? icon("sync", "spin") : ""}${esc(t("account.token.save"))}</button>
      ${tk.present ? `<button class="btn secondary" data-action="acct-token-clear" ${busy.token ? "disabled" : ""}>${esc(t("account.token.clear"))}</button>` : ""}</div>
    <div class="faint acct-hint">${th("account.token.hint", { dir: "<code>.secrets/</code>" })}</div>`;
}

function accountPage() {
  const a = auth();
  if (!a) return `<div class="empty" style="padding:40px">${esc(t("account.unsupported"))}</div>`;
  const repo = `${app.state.repo.owner}/${app.state.repo.name}`;
  const check = a.canPush == null ? ["info", t("account.check.never")] : a.canPush ? ["pass", t("account.check.ok", { repo })] : ["error", t("account.check.denied")];
  return `<div class="settings">
    <h1>${icon("person")}${esc(t("account.title"))}</h1>
    <div class="faint">${esc(t("account.sub"))}</div>
    ${a.needsSetup ? `<div class="banner warn">${icon("warning")}<div class="b-body">${esc(t("account.needsSetup"))}</div></div>` : ""}
    <section class="set-sec"><h2>${esc(t("account.gcm.title"))}<span class="badge plain">${esc(t("account.method." + a.method))}</span></h2>
      <div class="faint acct-hint">${esc(t("account.gcm.hint"))}</div>
      ${accountList(a)}
      <div class="acct-actions">${loginBlock()}<button class="btn secondary" data-action="acct-refresh" ${busy.refresh ? "disabled" : ""}>${icon("refresh")}${esc(t("account.gcm.refresh"))}</button></div></section>
    <section class="set-sec"><h2>${esc(t("account.check.title"))}</h2>
      <div class="acct-status ${check[0] === "pass" ? "ok" : check[0] === "error" ? "err" : ""}">${icon(check[0])}<span>${esc(check[1])}</span>${a.checkedAt ? relSpan(a.checkedAt, t("account.check.atRel"), "faint") : ""}</div>
      ${a.checkError ? `<div class="acct-err">${esc(a.checkError)}</div>` : ""}
      <div class="acct-actions"><button class="btn secondary" data-action="acct-check" ${busy.check ? "disabled" : ""}>${busy.check ? icon("sync", "spin") : icon("lock")}${esc(t("account.check.button"))}</button>
        <span class="faint acct-hint">${esc(t("account.check.hint"))}</span></div></section>
    <section class="set-sec"><h2>${esc(t("account.token.title"))}</h2>${tokenForm(a)}</section>
    <section class="set-sec"><h2>${esc(t("account.identity.title"))}<span class="badge plain">${esc(t("account.identity.scope." + a.identity.scope))}</span></h2>
      <div class="faint acct-hint">${esc(t("account.identity.hint"))}</div>
      <div class="acct-grid"><label for="acct-name">${esc(t("account.identity.name"))}</label><input class="input" id="acct-name" data-preserve value="${esc(a.identity.name)}" autocomplete="off">
        <label for="acct-email">${esc(t("account.identity.email"))}</label><input class="input" id="acct-email" data-preserve value="${esc(a.identity.email)}" autocomplete="off"></div>
      <div class="acct-actions"><button class="btn secondary" data-action="acct-identity" ${busy.identity ? "disabled" : ""}>${esc(t("account.identity.save"))}</button></div></section>
  </div>`;
}

registerKind("account", {
  icon: "person", iconCls: "c-blue",
  title: () => t("account.tab"), crumbs: () => [t("account.tab")],
  load() { refresh(); },
  render: accountPage,
});

// ---------- first-run welcome ----------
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
      <div class="welcome-step"><div class="step-n">1</div><div class="grow"><h2>${esc(t("welcome.step1"))}</h2><div class="faint acct-hint">${esc(t("welcome.step1Hint"))}</div>
        ${accountList(a, true)}<div class="acct-actions">${loginBlock()}</div>
        <details class="welcome-token"><summary>${esc(t("welcome.tokenInstead"))}</summary>${tokenForm(a)}</details></div></div>
      <div class="welcome-step"><div class="step-n">2</div><div class="grow"><h2>${esc(t("welcome.step2"))}</h2>
        <div class="faint">${esc(t("welcome.identity", { name: a.identity.name || "—", email: a.identity.email || "—" }))} <a href="#" data-action="open-account">${esc(t("welcome.change"))}</a></div></div></div>
      <div class="welcome-foot"><span class="faint">${esc(t("welcome.privacy"))}</span><span class="grow"></span><button class="btn secondary" data-action="welcome-skip">${esc(t("welcome.skip"))}</button></div>
    </div></div>`;
  },
});

async function refresh() {
  busy.refresh = true; requestRender();
  try { const a = await app.api.get("/api/auth"); if (a && app.state) { app.state = { ...app.state, auth: a }; } }
  catch (e) { toast("error", t("account.refreshFailed"), String(e.message || e)); }
  finally { busy.refresh = false; requestRender(); }
}

let wasSetup = null;
app.on("snapshot", ({ next }) => {
  const now = !!(next.auth && next.auth.needsSetup);
  if (wasSetup === true && !now) toast("ok", t("welcome.done"), next.auth.account || (next.auth.token && next.auth.token.login) || "");
  wasSetup = now;
});

registerActions({
  "open-account": (el, ev) => { if (ev) ev.preventDefault(); welcomeSkipped = true; openAccount(); },
  "welcome-skip": () => { welcomeSkipped = true; requestRender(); },
  "acct-select": (el) => act("select", "auth", "/api/auth/select", { account: el.dataset.id }, t("account.op.select", { name: el.dataset.id })),
  "acct-login": () => act("login", "auth", "/api/auth/login", {}, t("account.op.login")),
  "acct-check": () => act("check", "auth", "/api/auth/check", {}, t("account.op.check")),
  "acct-refresh": () => refresh(),
  "acct-token-save": async () => {
    const inputs = [...document.querySelectorAll("#acct-token")];
    const el = inputs.find((x) => x.value.trim()) || inputs[0];
    const token = el ? el.value.trim() : "";
    if (!token) { toast("warn", t("account.token.empty")); el && el.focus(); return; }
    inputs.forEach((x) => { x.value = ""; });
    await act("token", "auth", "/api/auth/token", { token }, t("account.op.token"));
  },
  "acct-token-clear": () => act("token", "auth", "/api/auth/token", { token: null }, t("account.op.tokenClear")),
  "acct-identity": () => {
    const name = (document.getElementById("acct-name") || {}).value || "", email = (document.getElementById("acct-email") || {}).value || "";
    if (!name.trim() || !/.+@.+/.test(email)) { toast("warn", t("account.identity.invalid")); return; }
    return act("identity", "auth", "/api/identity", { name: name.trim(), email: email.trim() }, t("account.op.identity"));
  },
});

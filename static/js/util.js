// Shared helpers: escaping, time formatting, avatars, chips and small view atoms.
import { icon } from "./icons.js";
import { app } from "./store.js";
import { t } from "./t.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => (s == null ? "" : String(s).replace(/[&<>"']/g, (c) => ESC[c]));

export const TASK_ORDER = ["todo", "doing", "review", "done", "blocked"];
export const KIND_LETTER = { modified: "M", added: "A", deleted: "D", renamed: "R", untracked: "U", conflicted: "C", typechange: "T" };
export const statusLabel = (s) => t("common.status." + s);
export const taskLabel = (s) => t("common.task." + s);
export const kindLabel = (k) => t("common.kind." + k);

export function ms(iso) { return iso ? Date.parse(iso) : NaN; }
export function rel(iso, now = Date.now()) {
  const tm = ms(iso);
  if (!isFinite(tm)) return "—";
  let s = Math.round((now - tm) / 1000);
  if (s < 0) s = 0;
  if (s < 5) return t("common.time.now");
  if (s < 60) return t("common.time.sec", { n: s });
  const m = Math.floor(s / 60);
  if (m < 60) return t("common.time.min", { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("common.time.hour", { n: h });
  const d = Math.floor(h / 24);
  if (d === 1) return t("common.time.yesterday");
  if (d < 30) return t("common.time.days", { n: d });
  return fmtDate(iso);
}
const pad = (n) => String(n).padStart(2, "0");
export function abs(iso) {
  const tm = ms(iso);
  if (!isFinite(tm)) return "";
  const d = new Date(tm);
  const off = -d.getTimezoneOffset();
  const tz = `UTC${off >= 0 ? "+" : "-"}${Math.floor(Math.abs(off) / 60)}${off % 60 ? ":" + pad(Math.abs(off) % 60) : ""}`;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} (${tz})`;
}
export function fmtDate(iso) { const d = new Date(ms(iso)); return t("common.time.date", { m: d.getMonth() + 1, d: d.getDate() }); }
export function clock(iso) { const d = new Date(ms(iso)); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; }
export function dayKey(iso) {
  const d = new Date(ms(iso)); const now = new Date();
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diff = Math.round((b - a) / 86400000);
  if (diff === 0) return t("common.time.today");
  if (diff === 1) return t("common.time.yesterday");
  return fmtDate(iso);
}
/** A relative-time span that the 1 s ticker keeps fresh; tooltip shows the absolute time. */
export function relSpan(iso, prefix = "", cls = "muted") {
  if (!iso) return `<span class="${cls}">—</span>`;
  return `<span class="${cls}" data-rel="${esc(iso)}" data-rel-prefix="${esc(prefix)}" title="${esc(abs(iso))}">${esc(prefix + rel(iso))}</span>`;
}

export function pctOf(p) {
  if (!p) return 0;
  if (p.total > 0) return Math.round((100 * p.done) / p.total);
  return Math.round(p.pct > 1 ? p.pct : (p.pct || 0) * 100);
}

export function person(key) { return (key && app.state && app.state.people[key]) || null; }
export function pname(key) { const p = person(key); return p ? p.display : key || t("common.unknown"); }
function initials(name) {
  const s = String(name || "?").trim();
  const c0 = s.charCodeAt(0);
  if (c0 >= 0x3400 && c0 <= 0x9fff) return s[0]; // CJK name: first character
  const parts = s.replace(/[-_.]+/g, " ").split(/\s+|(?=[A-Z][a-z])/).filter(Boolean);
  const w = parts.length > 1 ? parts[0][0] + parts[1][0] : s.slice(0, 2);
  return w.toUpperCase();
}
export function avatar(key, size = "", extraTitle = "") {
  const p = person(key);
  const name = p ? p.display : key || "?";
  const color = p ? p.color : "#7a7a7a";
  const agent = p && p.kind === "agent";
  let title = agent ? (p.engine ? t("common.avatar.agentEngine", { name, engine: p.engine }) : t("common.avatar.agent", { name })) : name;
  if (extraTitle) title += " · " + extraTitle;
  const img = p && p.avatar ? `<img src="${esc(p.avatar)}" alt="" loading="lazy" onerror="this.remove()">` : "";
  return `<span class="av ${agent ? "agent" : ""} ${size}" style="--c:${esc(color)}" title="${esc(title)}">${esc(initials(name))}${img}</span>`;
}
export function avatarStack(keys, max = 3) {
  const uniq = [...new Set(keys.filter(Boolean))];
  if (!uniq.length) return "";
  const shown = uniq.slice(0, max).map((k) => avatar(k)).join("");
  const more = uniq.length > max ? `<span class="av-more" title="${esc(uniq.slice(max).map(pname).join(", "))}">+${uniq.length - max}</span>` : "";
  return `<span class="av-stack">${shown}</span>${more}`;
}
/** person · via agent */
export function byline(personKey, agentKey, fallback = "") {
  const who = personKey ? pname(personKey) : agentKey ? "" : fallback;
  const a = who ? `<span class="who">${esc(who)}</span>` : "";
  const b = agentKey ? `<span class="via">${a ? ` · ${esc(t("common.via"))} ` : ""}${esc(pname(agentKey))}</span>${a ? "" : `<span class="ua-mark" title="${esc(t("members.unassignedTip", { agent: pname(agentKey) }))}">${esc(t("members.unassignedShort"))}</span>`}` : "";
  return a + b || `<span class="muted">${esc(t("common.unknown"))}</span>`;
}
export function regionChip(id) {
  const r = app.state && app.state.regions[id];
  if (!r) return "";
  return `<span class="chip region" style="--c:${esc(r.color)}">${esc(r.name)}</span>`;
}
export function moduleChip(id) {
  const m = app.mod(id);
  const name = m ? m.name : id;
  return `<span class="chip mod" data-action="open-module" data-id="${esc(id)}" tabindex="0" title="${esc(t("common.openModuleTip", { name }))}"><span class="dot st-${esc(m ? m.status : "planned")}"></span>${esc(name)}</span>`;
}
export function shaChip(sha, short) {
  if (!sha) return "";
  return `<span class="chip sha" data-action="open-commit" data-sha="${esc(sha)}" tabindex="0" title="${esc(t("common.commitTip", { sha }))}">${esc(short || sha.slice(0, 7))}</span>`;
}
export function statusBadge(status, task = false) {
  return `<span class="badge st-${esc(status)}">${esc(task ? taskLabel(status) : statusLabel(status))}</span>`;
}
export function progressBar(p, cls = "") {
  const v = pctOf(p);
  const tip = p ? t("common.progressTip", { done: p.done, total: p.total, pct: v }) : "";
  return `<span class="bar ${cls} ${v >= 100 ? "done" : ""}" title="${esc(tip)}"><i style="width:${v}%"></i></span>`;
}
/** Empty state: title and body are already-resolved strings (body may be HTML from th()). */
export function emptyState(ic, title, bodyHtml = "") {
  return `<div class="empty"><div class="big-ic">${icon(ic)}</div><div style="color:var(--fg)">${esc(title)}</div>${bodyHtml ? `<div>${bodyHtml}</div>` : ""}</div>`;
}
export function basename(p) { const i = p.lastIndexOf("/"); return i < 0 ? p : p.slice(i + 1); }
export function dirname(p) { const i = p.lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); }
export function fmtNum(n) { return n == null ? "—" : Number(n).toLocaleString("zh-CN"); }
export function copyText(text) { try { navigator.clipboard.writeText(text); } catch { /* clipboard unavailable */ } }
export function lsGet(k, d) { try { const v = localStorage.getItem("dc." + k); return v == null ? d : JSON.parse(v); } catch { return d; } }
export function lsSet(k, v) { try { localStorage.setItem("dc." + k, JSON.stringify(v)); } catch { /* storage blocked */ } }

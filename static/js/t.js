// Copy lookup. All user-visible UI text lives in strings.js; this file only resolves keys.
//   t(key, vars)  -> plain string with {name} placeholders filled (escape it yourself before putting it in HTML)
//   th(key, html) -> HTML-escaped copy with {name} placeholders replaced by the given (already safe) HTML
import { S } from "./strings.js";

const warned = new Set();
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

function raw(key) {
  const v = S[key];
  if (v == null) {
    if (!warned.has(key)) { warned.add(key); console.warn("[strings] missing key:", key); }
    return key;
  }
  return v;
}
export function t(key, vars) {
  const s = raw(key);
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}
export function th(key, html) {
  const s = esc(raw(key));
  return html ? s.replace(/\{(\w+)\}/g, (m, k) => (k in html ? String(html[k]) : m)) : s;
}

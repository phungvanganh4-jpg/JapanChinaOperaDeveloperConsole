// Task type -> icon + color (single shared mapping). Labels go to tooltips; pickers/dialogs show icon + text.
import { t } from "./t.js";

const S = (d) => `<svg class="ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const TASK_TYPES = {
  feature: { color: "#4fc1ff", svg: S('<path d="M8 1.5c.4 3.3 1.5 4.6 4.8 5-3.3.4-4.4 1.7-4.8 5-.4-3.3-1.5-4.6-4.8-5 3.3-.4 4.4-1.7 4.8-5Z" fill="currentColor" fill-opacity=".25"/>') },
  bug: { color: "#f14c4c", svg: S('<ellipse cx="8" cy="9.5" rx="3.2" ry="4"/><path d="M8 6v7.5M4.8 8.5H2.5M13.5 8.5h-2.3M5 12l-2 1.5M11 12l2 1.5M5.6 6.4 4 4.8M10.4 6.4 12 4.8M6.4 4.6a1.7 1.7 0 0 1 3.2 0"/>') },
  optimize: { color: "#89d185", svg: S('<path d="M9.2 1.5 3.5 9h4l-1 5.5L12.5 7h-4z" fill="currentColor" fill-opacity=".25"/>') },
  gameplay: { color: "#c586c0", svg: S('<path d="M5 5h6a3.5 3.5 0 0 1 3.4 4.3l-.6 2.4a1.5 1.5 0 0 1-2.6.6L9.6 10.5H6.4l-1.6 1.8a1.5 1.5 0 0 1-2.6-.6l-.6-2.4A3.5 3.5 0 0 1 5 5Z"/><path d="M5 6.8v2.4M3.8 8h2.4"/><circle cx="10.4" cy="7.2" r=".7" fill="currentColor"/><circle cx="11.8" cy="8.8" r=".7" fill="currentColor"/>') },
  texture: { color: "#e8a35b", svg: S('<path d="M13.8 2.2 7.2 8.8 6 8.4 12.6 1.8Z"/><path d="M5.8 8.6C4 8.4 3 9.6 3 11.1c0 .9-.5 1.6-1.2 2 2.4.7 5.2-.2 5.6-2.4Z" fill="currentColor" fill-opacity=".25"/>') },
  model: { color: "#4ec9b0", svg: S('<path d="M8 1.6 13.8 4.6v6.8L8 14.4 2.2 11.4V4.6Z"/><path d="M2.4 4.7 8 7.6l5.6-2.9M8 7.6v6.6"/>') },
  audio: { color: "#dcdcaa", svg: S('<path d="M6 12.2V3.4l7-1.6v8.8"/><circle cx="4.3" cy="12.2" r="1.8" fill="currentColor" fill-opacity=".25"/><circle cx="11.3" cy="10.6" r="1.8" fill="currentColor" fill-opacity=".25"/>') },
  copy: { color: "#9cdcfe", svg: S('<path d="M3.2 13.2 7.4 2.8h1.2l4.2 10.4M4.9 9.4h6.2"/>') },
  balance: { color: "#d7ba7d", svg: S('<path d="M8 2.2v11.3M5 13.5h6M2.8 4.4h10.4M8 2.2v2.2"/><path d="M2.8 4.4 1.2 8.6a1.8 1.8 0 0 0 3.2 0Zm10.4 0-1.6 4.2a1.8 1.8 0 0 0 3.2 0Z"/>') },
  infra: { color: "#a0a0a0", svg: S('<circle cx="8" cy="8" r="2.2"/><circle cx="8" cy="8" r="4.6"/><path d="M8 1.6v1.8M8 12.6v1.8M1.6 8h1.8M12.6 8h1.8M3.5 3.5l1.3 1.3M11.2 11.2l1.3 1.3M3.5 12.5l1.3-1.3M11.2 4.8l1.3-1.3"/>') },
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** Icon in the type's color; the label is a tooltip unless withText (pickers, dialogs). */
export function typeIcon(type, withText = false) {
  const d = TASK_TYPES[type];
  if (!d) return "";
  const label = t("tf.type." + type);
  return `<span class="ttype ${withText ? "with-text" : ""}" style="--c:${d.color}" title="${esc(label)}">${d.svg}${withText ? `<span>${esc(label)}</span>` : ""}</span>`;
}
/** Several types as an overlapping chip stack (avatar-stack style): first type on top, ≤ max chips then 「+n」.
 *  `types` may repeat (one entry per task); hovering lists every type with its icon, label and count. */
export function typeStack(types, max = 3) {
  const counts = new Map();
  for (const ty of types) if (TASK_TYPES[ty]) counts.set(ty, (counts.get(ty) || 0) + 1);
  const list = [...counts.keys()];
  if (!list.length) return "";
  const shown = list.slice(0, max), more = list.length - shown.length;
  const chips = shown.map((ty, i) => `<span class="tsc" style="--c:${TASK_TYPES[ty].color};z-index:${max + 1 - i}">${TASK_TYPES[ty].svg}</span>`).join("");
  const pop = list.map((ty) => `<span class="tsp" style="--c:${TASK_TYPES[ty].color}">${TASK_TYPES[ty].svg}<span>${esc(t("tf.type." + ty))}</span><b>${counts.get(ty)}</b></span>`).join("");
  const aria = list.map((ty) => `${t("tf.type." + ty)} ${counts.get(ty)}`).join("、");
  return `<span class="tstack" role="img" title="" aria-label="${esc(aria)}">${chips}${more > 0 ? `<span class="tsc more">+${more}</span>` : ""}<span class="tstack-pop" aria-hidden="true">${pop}</span></span>`;
}

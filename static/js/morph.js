// Minimal keyed DOM morph. Re-renders keep element identity, so scroll positions, focus,
// half-typed inputs and text selection in unchanged nodes survive live snapshots.
// - children with data-key are matched by key; others by position + tag
// - elements with data-preserve are never touched after first insertion
// - focused inputs keep their value; classes starting with "fx-" (highlight animations) are kept

export function morph(target, html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  morphChildren(target, tpl.content);
}

function keyOf(n) { return n.nodeType === 1 ? n.getAttribute("data-key") : null; }

function morphChildren(from, to) {
  const keyed = new Map();
  for (let c = from.firstChild; c; c = c.nextSibling) {
    const k = keyOf(c);
    if (k != null) keyed.set(k, c);
  }
  let cur = from.firstChild;
  let n = to.firstChild;
  while (n) {
    const next = n.nextSibling;
    const k = keyOf(n);
    let match = null;
    if (k != null) {
      match = keyed.get(k) || null;
      if (match) keyed.delete(k);
    } else if (cur && keyOf(cur) == null && same(cur, n)) {
      match = cur;
    }
    if (match) {
      if (match === cur) cur = cur.nextSibling;
      else from.insertBefore(match, cur);
      morphNode(match, n);
    } else {
      from.insertBefore(n, cur);
    }
    n = next;
  }
  while (cur) { const nx = cur.nextSibling; from.removeChild(cur); cur = nx; }
}

function same(a, b) {
  if (a.nodeType !== b.nodeType) return false;
  if (a.nodeType === 1) return a.tagName === b.tagName;
  return true;
}

function morphNode(a, b) {
  if (a.nodeType === 3 || a.nodeType === 8) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  if (a.hasAttribute("data-preserve")) return;
  syncAttrs(a, b);
  const tag = a.tagName;
  const focused = a === document.activeElement;
  if (tag === "INPUT") {
    if (!focused) {
      if (a.type === "checkbox" || a.type === "radio") a.checked = b.hasAttribute("checked");
      else { const v = b.getAttribute("value") ?? ""; if (a.value !== v) a.value = v; }
    }
    return;
  }
  if (tag === "TEXTAREA") {
    if (!focused && a.value !== b.value) a.value = b.value;
    return;
  }
  morphChildren(a, b);
  if (tag === "SELECT" && !focused) {
    const opt = b.querySelector("option[selected]");
    const v = opt ? opt.getAttribute("value") ?? opt.textContent : (a.options[0] && a.options[0].value);
    if (v != null && a.value !== v) a.value = v;
  }
}

function syncAttrs(a, b) {
  for (const { name } of Array.from(a.attributes)) {
    if (!b.hasAttribute(name) && name !== "class") a.removeAttribute(name);
  }
  for (const { name, value } of Array.from(b.attributes)) {
    if (name === "class") continue;
    if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  }
  const keep = Array.from(a.classList).filter((c) => c.startsWith("fx-"));
  let cls = b.getAttribute("class") || "";
  if (keep.length) cls = (cls + " " + keep.join(" ")).trim();
  if ((a.getAttribute("class") || "") !== cls) {
    if (cls) a.setAttribute("class", cls); else a.removeAttribute("class");
  }
}

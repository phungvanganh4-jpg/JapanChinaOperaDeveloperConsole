// Members (humans only) with their agents nested underneath (contract "Members vs agents (v3)").
// Uses State.members / State.unassignedAgents when the backend sends them, otherwise derives the same shape.
// Also renders the "human avatar + small agent badge" atoms used everywhere a person is shown.
import { app } from "./store.js";
import { esc, avatar, pname, person } from "./util.js";
import { t } from "./t.js";

const ACTIVE = ["doing", "review", "blocked"];
const WEEK = 7 * 86400e3;
const later = (a, b) => (!a ? b : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b);
const add = (arr, v) => { if (v != null && !arr.includes(v)) arr.push(v); };

export function deriveMembers(s) {
  const now = Date.parse(s.generatedAt) || Date.now();
  const tasks = s.modules.flatMap((m) => m.tasks.filter((tk) => ACTIVE.includes(tk.status)).map((tk) => ({ m, tk, key: `${m.id}/${tk.id}` })));
  const seen = new Set();
  const commits = [...s.commits, ...s.local.outgoing, ...s.local.incoming, ...s.branches.map((b) => b.lastCommit)].filter((c) => c && !seen.has(c.sha) && seen.add(c.sha));
  const work = (agent) => ({ agent, modules: [], tasks: [], branches: [], commits7d: 0, commits48h: 0, runs: 0, state: "assigned", lastActiveAt: null });
  const bucket = (map, agent) => { if (!map.has(agent)) map.set(agent, work(agent)); return map.get(agent); };
  const fill = (map, who) => {
    for (const x of tasks) if (x.tk.agent && (x.tk.owner || null) === who) { const w = bucket(map, x.tk.agent); add(w.tasks, x.key); add(w.modules, x.m.id); w.lastActiveAt = later(w.lastActiveAt, x.tk.updatedAt); }
    for (const b of s.branches) if (!b.isDefault && !b.merged && b.agent && (b.person || null) === who) { const w = bucket(map, b.agent); add(w.branches, b.name); b.modules.forEach((m) => add(w.modules, m)); w.lastActiveAt = later(w.lastActiveAt, b.lastCommit && b.lastCommit.date); }
    for (const c of commits) if (c.agent && (c.person || null) === who && now - Date.parse(c.date) < WEEK) { const w = bucket(map, c.agent); w.commits7d++; if (now - Date.parse(c.date) < 48 * 3600e3) w.commits48h++; w.lastActiveAt = later(w.lastActiveAt, c.date); }
    for (const a of s.activity) if (a.agent && (a.person || null) === who && map.has(a.agent)) { const w = map.get(a.agent); w.lastActiveAt = later(w.lastActiveAt, a.ts); }
    for (const w of map.values()) w.state = w.commits48h > 0 ? "recent" : "assigned";
    return [...map.values()].sort((a, b) => (Date.parse(b.lastActiveAt) || 0) - (Date.parse(a.lastActiveAt) || 0));
  };
  const members = Object.values(s.people).filter((p) => p.kind === "human").map((p) => {
    const own = tasks.filter((x) => x.tk.owner === p.key && !x.tk.agent);
    return {
      person: p.key,
      current: {
        modules: [...new Set(own.map((x) => x.m.id))], tasks: own.map((x) => x.key),
        branches: s.branches.filter((b) => !b.isDefault && !b.merged && b.person === p.key && !b.agent).map((b) => b.name),
        lastActiveAt: p.current.lastActiveAt,
      },
      agents: fill(new Map(), p.key),
    };
  }).sort((a, b) => (Date.parse(b.current.lastActiveAt) || 0) - (Date.parse(a.current.lastActiveAt) || 0));
  return { members, unassigned: fill(new Map(), null) };
}

let memo = { state: null, value: null };
export function membersOf(s = app.state) {
  if (memo.state === s) return memo.value;
  const raw = Array.isArray(s.members) ? { members: s.members, unassigned: s.unassignedAgents || [] } : deriveMembers(s);
  // A human "is doing" every open task they claimed, even when an agent does the typing (the agent card shows its own commits).
  const value = { ...raw, members: raw.members.map((mb) => {
    const claimed = s.modules.flatMap((m) => m.tasks.filter((tk) => tk.claimedBy === mb.person && !["done", "rejected"].includes(tk.status)).map((tk) => `${m.id}/${tk.id}`));
    if (!claimed.length) return mb;
    const tasks = [...new Set([...claimed, ...mb.current.tasks])];
    return { ...mb, current: { ...mb.current, tasks, modules: [...new Set([...tasks.map((k) => k.split("/")[0]), ...mb.current.modules])] } };
  }) };
  memo = { state: s, value };
  return value;
}
/** v13 people split: an agent with an owner but no current requirement is 「空闲」 (people[agent].idle from the backend). */
export const isIdleAgent = (agent, s = app.state) => !!(s.people[agent] && s.people[agent].idle);
/** 空闲 agents with their owner, taken out of the owner's row. */
export function idleAgents(s = app.state) {
  return membersOf(s).members.flatMap((mb) => mb.agents.filter((w) => isIdleAgent(w.agent, s)).map((w) => ({ w, owner: mb.person })));
}
/** Humans that ran an agent: people[agent].owners when present, else from the member tree. */
export function ownersOf(agent, s = app.state) {
  const p = s.people[agent];
  if (p && Array.isArray(p.owners) && p.owners.length) return p.owners;
  return membersOf(s).members.filter((m) => m.agents.some((w) => w.agent === agent)).map((m) => m.person);
}

/** Human avatar with small agent badges; agent-only (no known human) shows the agent plus an 未归属 marker. */
export function pairAvatar(personKey, agents = [], size = "") {
  agents = [...new Set((agents || []).filter(Boolean))];
  if (!personKey && agents.length) {
    return `<span class="av-pair unassigned" title="${esc(t("members.unassignedTip", { agent: pname(agents[0]) }))}">${avatar(agents[0], size)}<span class="ua-mark">${esc(t("members.unassignedShort"))}</span></span>`;
  }
  if (!personKey) return "";
  const tip = agents.length ? t("members.withAgentsTip", { person: pname(personKey), agents: agents.map(pname).join(t("common.listSep")) }) : "";
  return `<span class="av-pair">${avatar(personKey, size, tip)}${agents.length ? `<span class="av-badge" title="${esc(tip)}">${avatar(agents[0], "xs")}${agents.length > 1 ? `<i>${agents.length}</i>` : ""}</span>` : ""}</span>`;
}

/** Collapse a set of people keys (humans and agents mixed) into human -> agents pairs. */
export function pairsFrom(entries) {
  const s = app.state;
  const pairs = new Map(), lone = [];
  const human = (k) => { if (!pairs.has(k)) pairs.set(k, new Set()); return pairs.get(k); };
  for (const e of entries) {
    const p = e.person && person(e.person), a = e.agent;
    if (p && p.kind === "human") { const set = human(e.person); if (a) set.add(a); continue; }
    const agent = a || (p && p.kind === "agent" ? e.person : null);
    if (!agent) continue;
    const owners = ownersOf(agent, s);
    if (owners.length) human(owners[0]).add(agent); else if (!lone.includes(agent)) lone.push(agent);
  }
  return { pairs: [...pairs].map(([k, set]) => ({ person: k, agents: [...set] })), lone };
}
export function pairStack(entries, max = 3) {
  const { pairs, lone } = pairsFrom(entries);
  const items = [...pairs.map((p) => pairAvatar(p.person, p.agents)), ...lone.map((a) => pairAvatar(null, [a]))];
  if (!items.length) return "";
  return `<span class="pair-stack">${items.slice(0, max).join("")}${items.length > max ? `<span class="av-more">+${items.length - max}</span>` : ""}</span>`;
}
/** Module owners/contributors as human->agent pairs (task owner/agent first, then contributors). */
export function moduleEntries(m) {
  const fromTasks = m.tasks.filter((tk) => tk.owner || tk.agent).map((tk) => ({ person: tk.owner, agent: tk.agent }));
  return fromTasks.length ? fromTasks : m.contributors.map((c) => ({ person: c.person }));
}

/** Agents currently working on a module, one entry per (human, agent) pair; unassigned agents have person null. */
export function moduleAgents(id, s = app.state) {
  const { members, unassigned } = membersOf(s);
  const brMods = new Map(s.branches.map((b) => [b.name, b.modules]));
  const hit = (w) => w.modules.includes(id) || w.tasks.some((k) => k.split("/")[0] === id) || w.branches.some((b) => (brMods.get(b) || []).includes(id));
  const out = [];
  for (const m of members) for (const w of m.agents) if (hit(w)) out.push({ agent: w.agent, person: m.person, state: agentState(w) });
  for (const w of unassigned) if (hit(w)) out.push({ agent: w.agent, person: null, state: agentState(w) });
  return out;
}
/** One small square per agent working on the module, in the agent's color. */
export function agentSquares(id, { hollow = true } = {}) {
  const list = moduleAgents(id).filter((x) => hollow || x.state !== "assigned");
  if (!list.length) return "";
  const s = app.state;
  return `<span class="agent-squares" role="img" aria-label="${esc(t("members.squaresAria", { n: list.length }))}">${list.map((x) => {
    const tip = x.state === "assigned" ? t("members.assignedTip", { agent: pname(x.agent) }) : x.person ? t("members.squareTip", { agent: pname(x.agent), person: pname(x.person) }) : t("members.squareTipUnassigned", { agent: pname(x.agent) });
    return `<i class="${x.state === "assigned" ? "hollow" : ""}" style="--c:${esc((s.people[x.agent] || {}).color || "#888")}" title="${esc(tip)}"></i>`;
  }).join("")}</span>`;
}

/** v9: "running" is gone; an agent is "recent" (commits in 48 h) or only "assigned" by a task. */
export const agentState = (w) => (w.state === "recent" || w.state === "running" || (w.commits48h || 0) > 0 ? "recent" : "assigned");

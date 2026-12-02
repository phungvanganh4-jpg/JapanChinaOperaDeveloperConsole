// Mock transport (demo data): serves static/mock/*.json, simulates SSE snapshots/log/op events and applies
// POST actions to an in-memory State so every UI path can be exercised without the Python backend.
import { createMockLocal } from "./mock-local.js";
import { createMockRefs } from "./mock-refs.js";
import { deriveMembers } from "./members.js";

const ISO_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");
const clone = (o) => JSON.parse(JSON.stringify(o));
const uniq = (a) => [...new Set(a.filter(Boolean))];
function rsha() { const b = new Uint8Array(20); crypto.getRandomValues(b); return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""); }
function shiftTimes(o, delta) {
  if (Array.isArray(o)) { o.forEach((v, i) => { if (typeof v === "string" && ISO_RE.test(v)) o[i] = shift(v, delta); else if (v && typeof v === "object") shiftTimes(v, delta); }); return o; }
  for (const k in o) { const v = o[k]; if (typeof v === "string" && ISO_RE.test(v)) o[k] = shift(v, delta); else if (v && typeof v === "object") shiftTimes(v, delta); }
  return o;
}
const shift = (iso, d) => new Date(Date.parse(iso) + d).toISOString().replace(/\.\d+Z$/, "Z");
const j = async (url) => { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.json(); };

function moduleStatus(tasks) {
  const st = tasks.map((t) => t.status);
  if (st.length && st.every((s) => s === "done")) return "done";
  if (st.includes("blocked")) return "blocked";
  if (st.includes("doing")) return "active";
  if (st.includes("review")) return "review";
  if (st.includes("done")) return "active";
  return "planned";
}
function derive(s) {
  for (const m of s.modules) {
    const live = m.tasks.filter((t) => t.status !== "rejected");
    const done = live.filter((t) => t.status === "done").length;
    m.progress = { done, total: live.length, pct: live.length ? Math.round((100 * done) / live.length) : 0 };
    m.status = moduleStatus(live);
    m.owners = uniq(m.tasks.flatMap((t) => [t.owner, t.agent]));
    m.localChanges = s.local.changes.filter((c) => c.modules.includes(m.id)).length;
    m.activeBranches = s.branches.filter((b) => !b.isDefault && !b.merged && b.modules.includes(m.id)).map((b) => b.name);
  }
  for (const g of s.groups) {
    const ms = s.modules.filter((m) => m.group === g.id);
    const d = ms.reduce((a, m) => a + m.progress.done, 0), t = ms.reduce((a, m) => a + m.progress.total, 0);
    g.progress = { done: d, total: t, pct: t ? Math.round((100 * d) / t) : 0 };
  }
  const tt = s.modules.reduce((a, m) => a + m.progress.total, 0), td = s.modules.reduce((a, m) => a + m.progress.done, 0);
  Object.assign(s.summary, { modules: s.modules.length, modulesDone: s.modules.filter((m) => m.status === "done").length, tasks: tt, tasksDone: td, pct: tt ? Math.round((100 * td) / tt) : 0 });
  for (const [k, p] of Object.entries(s.people)) {
    const tasks = s.modules.flatMap((m) => m.tasks.filter((t) => ["doing", "review", "blocked"].includes(t.status) && (t.owner === k || t.agent === k)).map((t) => `${m.id}/${t.id}`));
    p.current.tasks = tasks;
    p.current.modules = uniq(tasks.map((t) => t.split("/")[0]));
    p.current.branches = s.branches.filter((b) => !b.isDefault && !b.merged && (b.person === k || b.agent === k)).map((b) => b.name);
  }
  s.local.ahead = s.local.outgoing.length;
  s.local.behind = s.local.incoming.length;
  s.activity = s.activity.slice(0, 100);
  const mm = deriveMembers(s);
  s.members = mm.members;
  s.unassignedAgents = mm.unassigned;
  if (!s.people.sage) s.people.sage = { key: "sage", display: "Sage", kind: "agent", github: null, avatar: null, color: "#c586c0", engine: "Codex CLI",   // demo: an owned agent with nothing to do
    current: { modules: [], branches: [], tasks: [], lastActiveAt: new Date(Date.now() - 2 * 86400e3).toISOString() } };
  const alice = mm.members.find((m) => m.person === "alice-dev");
  if (alice && !alice.agents.some((w) => w.agent === "sage")) alice.agents.push({ agent: "sage", modules: [], tasks: [], branches: [], commits7d: 3, commits48h: 0, runs: 0, state: "assigned", lastActiveAt: s.people.sage.current.lastActiveAt });
  for (const [k, p] of Object.entries(s.people)) if (p.kind === "agent") {   // v13: 无主 / 空闲 flags
    const owners = mm.members.filter((m) => m.agents.some((w) => w.agent === k)).map((m) => m.person);
    p.owner = owners[0] || null; p.noOwner = !owners.length;
    p.idle = !!owners.length && !mm.members.some((m) => m.agents.some((w) => w.agent === k && w.tasks.length));
  }
  for (const p of Object.values(s.people)) if (p.kind === "agent") p.owners = mm.members.filter((m) => m.agents.some((w) => w.agent === p.key)).map((m) => m.person);
  if (s.auth) s.auth.needsSetup = !s.auth.account && !(s.auth.token && s.auth.token.present && s.auth.token.ok);
}

const BRANCH_PUSHES = [
  ["bob-dev/windmill/sails", "风车叶片：低风速时的缓停效果", ["windmill"]],
  ["alice-dev/postman/model", "邮差：挥手动画的关节枢轴", ["postman"]],
  ["bob-dev/windmill/sails", "风车叶片：雨天转速降低", ["windmill"]],
  ["alice-dev/postman/model", "邮差：邮包挂点与模型缩放", ["postman"]],
];


// ---------- task workflow v4 (mock) ----------
const TF = {
  "copper-lantern/block": ["feature", "P2", "done", 2, "alice-dev"], "copper-lantern/model": ["model", "P2", "done"], "copper-lantern/recipe": ["balance", "P3", "done"],
  "jam-jar/item": ["texture", "P2", "done"], "jam-jar/recipe": ["balance", "P3", "done"], "jam-jar/effect": ["audio", "P1", "review", 12, "carol-dev", 10],
  "windmill/block": ["model", "P2", "done"], "windmill/sails": ["texture", "P1", "doing", 13, "bob-dev"], "windmill/power": ["gameplay", "P0", "doing", 14, "bob-dev"], "windmill/sound": ["audio", "P3", "doing"],
  "seed-pouch/item": ["texture", "P2", "todo"], "seed-pouch/gui": ["feature", "P1", "todo"], "seed-pouch/issue-9": ["bug", "P0", "blocked", 9, "carol-dev"],
  "scarecrow/entity": ["feature", "P2", "done"], "scarecrow/skin": ["texture", "P2", "done"], "scarecrow/ai": ["gameplay", "P1", "doing", 15, "carol-dev"],
  "postman/model": ["model", "P1", "doing", 16, "alice-dev"], "postman/deliver": ["gameplay", "P1", "doing", 17, "alice-dev"], "postman/skin": ["texture", "P2", "review", 18, null, 19], "postman/anim": ["optimize", "P3", "rejected"], "seed-pouch/item": ["texture", "P0", "todo"], "seed-pouch/gui": ["feature", "P1", "todo"],
  "ci/build": ["infra", "P2", "done"], "ci/test": ["bug", "P2", "done"],
};
const GHU = "https://github.com/example-org/DemoPack";
const T2 = { feature: "新功能", bug: "修 bug", optimize: "优化", texture: "材质", model: "模型", copy: "文案", audio: "音效", balance: "平衡", gameplay: "玩法机制", infra: "工程" };
const t2 = (k) => T2[k] || k || "—";
function enrichTasks(s) {
  for (const m of s.modules) for (const tk of m.tasks) {
    const e = TF[`${m.id}/${tk.id}`] || ["feature", "P2", tk.status];
    Object.assign(tk, { type: e[0], priority: e[1], status: e[2], claimedBy: e[4] || null, approvedBy: null, approvedAt: null,
      issue: e[3] ? { number: e[3], url: `${GHU}/issues/${e[3]}`, state: e[2] === "done" ? "closed" : "open", comments: 0 } : null,
      pr: e[5] ? { number: e[5], url: `${GHU}/pull/${e[5]}`, state: "open" } : null });
    if (m.id === "postman" && tk.id === "anim") tk.declineReason = "行走动画沿用原版村民的，不单独制作";
    if (m.id === "windmill" && tk.id === "sound") { tk.owner = "bob-dev"; tk.agent = "claude"; } // assigned in the plan only, nobody claimed it yet
    if (tk.status === "done" && e[3]) { tk.approvedBy = e[4] || "alice-dev"; tk.approvedAt = shift(nowIso(), -86400000 * 3); }
    tk.planStatus = tk.status; tk.claimed = !!tk.claimedBy;
  }
}
/** Demo states the tree must handle: a module with >3 open types (+n chip), a task with no type/priority, a module with no tasks. */
function addTreeFixtures(s) {
  const task = (id, title, type, priority) => ({ id, title, status: "todo", owner: null, agent: null, source: "roadmap", number: null, url: null, updatedAt: null,
    type, priority, claimedBy: null, issue: null, pr: null, approvedBy: null, approvedAt: null });
  const mod = (id) => s.modules.find((m) => m.id === id);
  if (mod("windmill")) mod("windmill").tasks.push(task("manual", "风车玩法说明", "copy", "P3"));
  if (mod("seed-pouch")) mod("seed-pouch").tasks.push(task("tooltip", "种子袋悬浮提示", null, null));
  const g = s.groups.find((x) => x.id === "demo-core");
  if (g && !mod("weathervane")) {
    s.modules.push({ id: "weathervane", group: "demo-core", name: "风向标", description: "", regions: [], paths: [], status: "planned", progress: { done: 0, total: 0, pct: 0 },
      tasks: [], owners: [], contributors: [], activeBranches: [], localChanges: 0, lastCommit: null, lastActivityAt: null, pulls: [] });
    g.moduleIds.push("weathervane");
  }
}
// ---------- review data (contract v11, mock) ----------
const RV_A = "demo-core/src/main/resources/assets/democore";
const RV = {
  "jam-jar/effect": { branch: "carol-dev/jam-jar/effect", base: "5d1c0a2", by: "carol-dev", agent: "neon", files: [
    { path: "demo-core/src/main/java/com/example/democore/jam/JamJarItem.java", status: "M", kind: "code", additions: 24, deletions: 6 },
    { path: `${RV_A}/textures/item/jam_jar.png`, status: "M", kind: "texture", assetId: "democore:item/jam_jar", binary: true, img: ["mock/tex/_head/democore/item/jam_jar.png", "mock/tex/democore/item/jam_jar.png"] },
    { path: `${RV_A}/textures/particle/jam_drip.png`, status: "A", kind: "texture", assetId: "democore:particle/jam_drip", binary: true, img: [null, "mock/tex/democore/item/toasted_seeds.png"] },
    { path: `${RV_A}/models/item/jam_jar.json`, status: "M", kind: "model", assetId: "democore:item/jam_jar", additions: 3, deletions: 1 },
    { path: `${RV_A}/sounds.json`, status: "A", kind: "data", additions: 12, deletions: 0 },
    { path: `${RV_A}/lang/zh_cn.json`, status: "M", kind: "lang", additions: 2, deletions: 0 }],
    commits: [["调低食用音量", 200], ["加入果酱滴落粒子", 150], ["粒子贴图与音效注册", 70]] },
  "postman/skin": { branch: "bob-dev/postman/skin", base: "77ab310", by: "bob-dev", agent: "codex", files: [
    { path: "demo-mobs/src/main/resources/assets/demomobs/textures/entity/postman.png", status: "M", kind: "texture", assetId: "demomobs:entity/postman", binary: true, img: ["mock/tex/demomobs/entity/scarecrow.png", "mock/tex/demomobs/entity/postman.png"] }],
    commits: [["邮差制服贴图（Codex）", 95]] },
  "postman/model": { branch: "alice-dev/postman/model", base: "c5fd961", by: "alice-dev", agent: "opus", files: [
    { path: "demo-mobs/src/main/java/com/example/demomobs/client/PostmanModel.java", status: "A", kind: "code", additions: 86, deletions: 0 },
    { path: "demo-mobs/src/main/java/com/example/demomobs/client/PostmanRenderer.java", status: "M", kind: "code", additions: 9, deletions: 4 }],
    commits: [["邮差：挥手动画的关节枢轴", 40], ["邮差：邮包挂点与模型缩放", 30]] },
};
function rvData(s, mid, tid, nowIso, shift) {
  const f = RV[`${mid}/${tid}`];
  const m = s.modules.find((x) => x.id === mid), tk = m && m.tasks.find((x) => x.id === tid);
  if (!f || !tk) return { branch: null, reason: "没有找到需求对应的远程分支" };
  const files = f.files.map(({ img, ...x }) => ({ additions: 0, deletions: 0, binary: false, ...x }));
  const summary = { code: 0, texture: 0, model: 0, data: 0, lang: 0, other: 0, additions: 0, deletions: 0 };
  for (const x of files) { summary[x.kind] = (summary[x.kind] || 0) + 1; summary.additions += x.additions; summary.deletions += x.deletions; }
  const commits = f.commits.map(([subject, mins], i) => { const sha = ("" + (i + 3) + f.base.split("").reverse().join("") + "e9f1a7c3b5d2e8f0a1c3b5d7e9f1a3c5b7d9").slice(0, 40); return { sha, short: sha.slice(0, 7), subject, date: shift(nowIso(), -mins * 60000), person: f.by, agent: f.agent }; }).reverse();
  for (const c of commits) rvCommits.set(c.sha, { ...c, authorName: c.person, authorEmail: `${c.person}@example.com`, modules: [mid], refs: [], body: `Agent: ${c.agent}`, parents: [f.base], files: files.map((x) => ({ path: x.path, status: x.status, additions: x.additions, deletions: x.deletions })), diff: "", truncated: false });
  return { branch: f.branch, base: f.base, pr: tk.pr || null, commits, files, summary };
}
function rvDiff(mid, tid, path) {
  const f = (RV[`${mid}/${tid}`] || { files: [] }).files.find((x) => x.path === path);
  if (!f) return { path, diff: "", truncated: false, binary: false };
  if (f.binary) return { path, diff: "", truncated: false, binary: true };
  const name = path.split("/").pop();
  const body = f.kind === "code"
    ? (f.status === "A" ? ["@@ -0,0 +1,6 @@", "+package com.example.demomobs.client;", "+", `+/** ${name.replace(".java", "")} — generated by the agent, reviewed by a human. */`, `+public class ${name.replace(".java", "")} {`, "+    // …", "+}"]
      : ["@@ -18,9 +18,12 @@ public class " + name.replace(".java", "") + " {", "     @Override", "     public ItemStack finishUsingItem(ItemStack stack, Level level, LivingEntity user) {", "-        level.playSound(null, user.blockPosition(), SoundEvents.HONEY_DRINK, SoundSource.PLAYERS, 1.0F, 1.0F);", "+        level.playSound(null, user.blockPosition(), ModSounds.JAM_EAT.get(), SoundSource.PLAYERS, 0.6F, 1.0F);", "+        if (level.isClientSide) spawnDrips(level, user);", "         return super.finishUsingItem(stack, level, user);", "     }"])
    : f.kind === "model" ? ["@@ -1,6 +1,8 @@", " {", "   \"parent\": \"minecraft:item/generated\",", "   \"textures\": {", "-    \"layer0\": \"democore:item/jam_jar\"", "+    \"layer0\": \"democore:item/jam_jar\",", "+    \"layer1\": \"democore:item/jam_jar_label\"", "   }", " }"]
    : f.kind === "lang" ? ["@@ -12,4 +12,6 @@", "   \"item.democore.jam_jar\": \"果酱罐\",", "+  \"subtitles.democore.jam_eat\": \"吃果酱\",", "+  \"particle.democore.jam_drip\": \"果酱滴落\",", " }"]
    : ["@@ -0,0 +1,4 @@", "+{", "+  \"jam_eat\": { \"sounds\": [\"democore:item/jam_eat\"], \"subtitle\": \"subtitles.democore.jam_eat\" }", "+}"];
  return { path, truncated: false, binary: false, diff: [`diff --git a/${path} b/${path}`, f.status === "A" ? "new file mode 100644" : "index 1a2b3c4..5d6e7f8 100644", f.status === "A" ? "--- /dev/null" : `--- a/${path}`, `+++ b/${path}`, ...body].join("\n") + "\n" };
}
const rvCommits = new Map(); // sha -> review commit (so 查看提交 opens a commit tab in the demo)
const rvImg = (mid, tid, path, ref) => { const f = (RV[`${mid}/${tid}`] || { files: [] }).files.find((x) => x.path === path); return f && f.img ? f.img[ref === "review-base" ? 0 : 1] : null; };
/** ASCII slug id from a name, or <prefix>-<base36 time> for CJK names (ids are immutable). */
function slugId(name, prefix, taken) {
  let id = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!id) id = `${prefix}-${Date.now().toString(36)}`;
  let out = id, n = 2; while (taken.includes(out)) out = `${id}-${n++}`;
  return out;
}
/** Demo repo file list for GET /api/paths/match. */
const DEMO_FILES = [
  "demo-core/src/main/java/com/example/democore/DemoCore.java", "demo-core/src/main/java/com/example/democore/jam/JamJarItem.java",
  "demo-core/src/main/java/com/example/democore/pouch/SeedPouchItem.java", "demo-core/src/main/java/com/example/democore/pouch/SeedPouchMenu.java",
  "demo-core/src/main/java/com/example/democore/windmill/WindmillBlock.java", "demo-core/src/main/java/com/example/democore/windmill/WindmillRenderer.java",
  "demo-core/src/main/resources/assets/democore/textures/item/jam_jar.png", "demo-core/src/main/resources/assets/democore/textures/item/seed_pouch.png",
  "demo-core/src/main/resources/assets/democore/textures/block/windmill_sail.png", "demo-core/src/main/resources/assets/democore/models/item/jam_jar.json",
  "demo-core/src/main/resources/assets/democore/lang/zh_cn.json", "demo-mobs/src/main/java/com/example/demomobs/entity/Postman.java",
  "demo-mobs/src/main/java/com/example/demomobs/entity/Scarecrow.java", "demo-mobs/src/main/resources/assets/demomobs/textures/entity/postman.png",
  "tools/ci/build_all.sh", "roadmap.json", "README.md"];
function globRe(g) {
  let r = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*" && g[i + 1] === "*") { r += g[i + 2] === "/" ? "(?:.*/)?" : ".*"; i += g[i + 2] === "/" ? 2 : 1; }
    else if (c === "*") r += "[^/]*";
    else if (c === "?") r += "[^/]";
    else r += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp("^" + r + "$");
}
const comments = new Map();
const cm = (mid, tid) => { const k = `${mid}/${tid}`; if (!comments.has(k)) comments.set(k, []); return comments.get(k); };
function seedComments(s) {
  const add = (mid, tid, author, kind, body, mins) => cm(mid, tid).push({ id: rsha().slice(0, 8), author, body, kind, createdAt: shift(nowIso(), -mins * 60000) });
  add("jam-jar", "effect", "carol-dev", "claim", "认领", 600);
  add("jam-jar", "effect", "alice-dev", "comment", "试吃音效有点吵，能把音量降低一些吗？", 300);
  add("jam-jar", "effect", "carol-dev", "comment", "好的，顺便加了一点果酱粒子。", 200);
  add("jam-jar", "effect", "carol-dev", "submit", "提交 PR #10：调低音量并加入粒子效果，请帮忙确认。", 60);
  add("postman", "skin", "bob-dev", "comment", "Codex 交来的制服贴图颜色偏暗，等待人工确认。", 90);
  add("windmill", "power", "bob-dev", "claim", "认领", 900);
  for (const m of s.modules) for (const tk of m.tasks) if (tk.issue) tk.issue.comments = cm(m.id, tk.id).length;
}

export async function mockTransport(opts = {}) {
  const [state, diffs, assets] = await Promise.all([j("mock/state.json"), j("mock/diffs.json"), j("mock/assets.json")]);
  let commitDetails = null;
  const delta = Date.now() - Date.parse(state.generatedAt) - 20000; // keep the demo "fresh": newest event ~20 s ago
  shiftTimes(state, delta);
  const s = state;
  enrichTasks(s);
  addTreeFixtures(s);
  const ML = createMockLocal({ nowIso });   // v13 local work, decisions, update, health
  const MR = createMockRefs({ nowIso, shift });   // v13 refs, asset sources, skins / 3D models / paintings
  s.refs = MR.state;
  seedComments(s);
  if (new URLSearchParams(location.search).get("token") !== "0") s.auth.token = { present: true, source: "file", login: "alice-dev", ok: true, error: null };
  const params = new URLSearchParams(location.search);
  if (params.get("api") === "none") setApiMode("none");
  if (params.get("sync")) s.sync.status = params.get("sync");
  if (params.get("setup") === "1" && s.auth) Object.assign(s.auth, { method: "none", account: null, canPush: null, checkedAt: null, checkError: null });
  const mc = {};
  const mcj = (name) => (mc[name] ||= j(`mock/mc/${name}.json`));
  s.sync.lastRemoteCheckAt = shift(nowIso(), -3000);
  let h = null;
  let opSeq = 0;
  const timers = [];

  function setApiMode(mode) {
    if (mode === "none") {
      s.sync.api = { mode: "none", ok: true, error: null, rateLimit: null };
      s._pulls = s._pulls || s.pulls; s._issues = s._issues || s.issues;
      s.pulls = []; s.issues = [];
      for (const m of s.modules) { m._t = m._t || m.tasks; m.tasks = m.tasks.filter((t) => t.source !== "issue"); m._p = m._p || m.pulls; m.pulls = []; }
    } else {
      s.sync.api = { mode: "token", ok: true, error: null, rateLimit: { limit: 5000, remaining: 4862, resetAt: shift(nowIso(), 2100000) } };
      if (s._pulls) { s.pulls = s._pulls; s.issues = s._issues; }
      for (const m of s.modules) { if (m._t) m.tasks = m._t; if (m._p) m.pulls = m._p; delete m._t; delete m._p; }
    }
  }
  const pub = () => { const c = clone(s); delete c._pulls; delete c._issues; for (const m of c.modules) { delete m._t; delete m._p; } return c; };
  function snapshot() { derive(s); s.version += 1; s.generatedAt = nowIso(); h && h.snapshot(pub()); }
  const L = (level, source, message) => h && h.log({ ts: nowIso(), level, source, message });
  const mkCommit = (subject, person, agent, modules, refs = []) => {
    const sha = rsha();
    const p = s.people[person];
    return { sha, short: sha.slice(0, 7), subject, date: nowIso(), authorName: p ? p.display : person, authorEmail: `${person}@example.com`, person, agent, modules, refs };
  };
  function act(type, person, agent, branch, sha, text, modules) {
    s.activity.unshift({ id: "m-" + rsha().slice(0, 10), ts: nowIso(), type, person, agent, branch, sha, text, modules });
  }
  function touch(...keys) { for (const k of keys) if (k && s.people[k]) s.people[k].current.lastActiveAt = nowIso(); }

  // ---- simulated remote events ----
  let pushIdx = 0;
  function branchPush() {
    const [name, subject, mods] = BRANCH_PUSHES[pushIdx++ % BRANCH_PUSHES.length];
    const b = s.branches.find((x) => x.name === name);
    if (!b || b.merged) return;
    const c = mkCommit(subject, b.person || b.agent, b.agent, mods);
    if (b.agent) c.authorName = s.people[b.person]?.display || b.agent;
    const old = b.short;
    Object.assign(b, { sha: c.sha, short: c.short, lastCommit: c, ahead: b.ahead + 1 });
    act("branch_updated", b.person, b.agent, name, c.sha, `推送到 ${name}：${subject}`, mods);
    touch(b.person, b.agent);
    for (const id of mods) { const m = s.modules.find((x) => x.id === id); if (m) m.lastActivityAt = nowIso(); }
    L("info", "poller", `检测到 ${name} 更新 ${old} → ${c.short}`);
    snapshot();
  }
  function remoteMainMoves() {
    const pr = s.pulls.find((p) => p.number === 7) || (s._pulls || []).find((p) => p.number === 7);
    const br = s.branches.find((b) => b.name === "bob-dev/windmill/sails");
    const c = mkCommit("合并拉取请求 #7：风车叶片动画", "bob-dev", "codex", ["windmill"], []);
    s.sync.status = "syncing";
    L("info", "poller", `远端 main 已变化：${s.sync.remoteHead.slice(0, 7)} → ${c.short}，正在获取…`);
    s.sync.remoteHead = c.sha;
    snapshot();
    timers.push(setTimeout(() => {
      s.sync.status = "live"; s.sync.localTrackingHead = c.sha; s.sync.lastFetchAt = nowIso(); s.sync.lastRemoteCheckAt = nowIso();
      for (const x of s.commits) x.refs = x.refs.filter((r) => !r.startsWith("origin/"));
      c.refs = ["origin/main", "origin/HEAD"];
      s.commits.unshift(c); s.local.incoming.unshift(c);
      const main = s.branches.find((b) => b.isDefault); Object.assign(main, { sha: c.sha, short: c.short, lastCommit: c });
      for (const b of s.branches) if (!b.isDefault) b.behind += 1;
      if (br) { br.merged = true; br.ahead = 0; }
      if (pr) { pr.state = "merged"; pr.updatedAt = nowIso(); }
      const m = s.modules.find((x) => x.id === "windmill");
      const t = m && (m._t || m.tasks).find((x) => x.id === "sails");
      if (t) { t.status = "done"; t.updatedAt = nowIso(); }
      act("pr", "bob-dev", "codex", br ? br.name : null, null, "合并拉取请求 #7 风车叶片动画", ["windmill"]);
      act("commit", "bob-dev", "codex", "main", c.sha, c.subject, c.modules);
      touch("bob-dev", "codex");
      L("info", "git", `git fetch origin：main ${c.short}（↓${s.local.incoming.length}）`);
      snapshot();
    }, 1400));
  }
  function pollTick() {
    if (["live", "syncing"].includes(s.sync.status)) {
      s.sync.lastRemoteCheckAt = nowIso();
      if (s.sync.api.rateLimit) s.sync.api.rateLimit.remaining = Math.max(0, s.sync.api.rateLimit.remaining - 1);
      snapshot();
    }
  }

  // ---- POST handlers ----
  async function runOp(kind, title, fn, ms = 700) {
    const id = `mock-${kind}-${++opSeq}`;
    h.op({ id, kind, status: "running", title, output: "" });
    await sleep(new URLSearchParams(location.search).get("slow") === "1" ? 8000 : Math.max(ms, 900 + Math.random() * 900));
    let res;
    try { res = fn(); } catch (e) { res = { ok: false, message: String(e.message || e), output: "" }; }
    h.op({ id, kind, status: res.ok ? "ok" : "error", title, output: res.output || res.message });
    snapshot();
    return { ...res, ok: res.ok, opId: id, message: res.message, output: res.output || "" };   // keep extras such as the new id
  }
  const find = (p) => s.local.changes.find((c) => c.path === p);
  const tfFind = (b) => { const m = s.modules.find((x) => x.id === b.moduleId); return { m, tk: m && m.tasks.find((x) => x.id === b.taskId) }; };
  const me = () => s.local.identity.person;
  /** Open the task's issue on first use. From then on the issue decides status (open + no assignee = todo); planStatus keeps the roadmap seed. */
  const openIssue = (tk) => {
    if (tk.issue) return;
    const n = 50 + Math.floor(Math.random() * 40);
    tk.issue = { number: n, url: `${GHU}/issues/${n}`, state: "open", comments: 0 };
    if (!tk.claimedBy && ["doing", "blocked"].includes(tk.status)) tk.status = "todo";
  };
  const say = (m, tk, kind, body) => {
    openIssue(tk);
    cm(m.id, tk.id).push({ id: rsha().slice(0, 8), author: me(), body, kind, createdAt: nowIso() });
    tk.issue.comments = cm(m.id, tk.id).length; tk.updatedAt = nowIso();
  };
  /** Every task edit writes the task's GitHub issue (created lazily) and applies at once; it needs the token. */
  const editOp = (title, b, fn) => runOp("task", title, () => {
    const { m, tk } = tfFind(b); if (!tk) return { ok: false, message: "找不到需求" };
    if (!(s.auth.token && s.auth.token.present && s.auth.token.ok !== false)) return { ok: false, message: "需要 GitHub 令牌", output: "HTTP 412" };
    openIssue(tk);
    tk.updatedAt = nowIso();
    return fn(m, tk);
  }, 400);
  const trash = new Map(); // deleted tasks, for /api/task/undelete
  const tfOp = (title, fn, ms = 500) => runOp("task", title, () => (s.auth.token && s.auth.token.present && s.auth.token.ok !== false ? fn() : { ok: false, message: "需要 GitHub 令牌", output: "HTTP 412" }), ms);
  function stage(paths) {
    for (const p of paths) {
      const c = find(p); if (!c) continue;
      if (c.x === "?") { c.x = "A"; c.kind = "added"; }
      else if (c.y !== " ") c.x = c.y === "D" ? "D" : c.x === "A" ? "A" : "M";
      c.y = " "; c.staged = true; c.unstaged = false;
    }
  }
  function unstage(paths) {
    for (const p of paths) {
      const c = find(p); if (!c || !c.staged) continue;
      if (c.x === "A" || c.x === "R") { c.x = "?"; c.y = "?"; c.kind = "untracked"; c.origPath = null; }
      else { c.y = c.x; c.x = " "; }
      c.staged = false; c.unstaged = true;
    }
  }
  function previewFor() {
    const L2 = s.local;
    let reason = null;
    if (L2.detached) reason = "HEAD 处于游离状态，无法推送。";
    else if (L2.conflicts) reason = "存在未解决的冲突，请先解决冲突。";
    else if (s.sync.status === "auth_required") reason = "需要登录 GitHub 才能推送。";
    else if (L2.ahead > 0 && L2.behind > 0) reason = `本地与 ${L2.upstream} 已分叉（↑${L2.ahead} ↓${L2.behind}）。拉取只支持快进，请先在终端变基（git pull --rebase）后再推送。`;
    else if (L2.behind > 0) reason = `${L2.upstream} 有 ${L2.behind} 个新提交尚未拉取，请先拉取再推送。`;
    else if (L2.ahead === 0) reason = "没有需要推送的提交。";
    return { branch: L2.branch, upstream: L2.upstream, head: L2.head, ahead: L2.ahead, behind: L2.behind, commits: clone(L2.outgoing), canPush: !reason, reason };
  }
  const handlers = {
    "/api/fetch": () => runOp("fetch", "获取 origin", () => {
      s.sync.lastFetchAt = nowIso(); s.sync.lastRemoteCheckAt = nowIso(); s.sync.localTrackingHead = s.sync.remoteHead;
      return { ok: true, message: "已获取 origin", output: `$ git fetch --prune origin\nFrom github.com:${s.repo.owner}/${s.repo.name}\n（演示）没有新的引用` };
    }, 900),
    "/api/pull": () => runOp("pull", "拉取（仅快进）", () => {
      const l = s.local;
      if (l.behind === 0) return { ok: true, message: "已是最新", output: "$ git pull --ff-only\nAlready up to date." };
      if (l.ahead > 0) return { ok: false, message: "无法快进：本地与远端已分叉", output: "$ git pull --ff-only\nhint: Diverging branches can't be fast-forwarded, you need to either:\nhint:   git merge --no-ff\nhint: or:\nhint:   git rebase\nfatal: Not possible to fast-forward, aborting.\n（演示：可在命令面板运行「演示：变基本地提交」）" };
      const n = l.incoming.length;
      l.head = l.incoming[0].sha; l.incoming = [];
      return { ok: true, message: `已快进 ${n} 个提交`, output: `$ git pull --ff-only\nFast-forward（演示）` };
    }, 900),
    "/api/stage": (b) => runOp("stage", `暂存 ${b.paths.length} 个文件`, () => { stage(b.paths); return { ok: true, message: `已暂存 ${b.paths.length} 个文件`, output: "$ git add -- " + b.paths.join(" ") }; }, 250),
    "/api/unstage": (b) => runOp("unstage", `取消暂存 ${b.paths.length} 个文件`, () => { unstage(b.paths); return { ok: true, message: `已取消暂存 ${b.paths.length} 个文件`, output: "$ git restore --staged -- " + b.paths.join(" ") }; }, 250),
    "/api/commit": (b) => runOp("commit", "提交", () => {
      const staged = s.local.changes.filter((c) => c.staged);
      if (!staged.length) return { ok: false, message: "没有暂存的更改", output: "nothing added to commit" };
      if (!String(b.message || "").trim()) return { ok: false, message: "提交信息不能为空", output: "" };
      const subject = b.message.trim().split("\n")[0];
      const ident = s.local.identity.person || Object.keys(s.people)[0];
      const c = mkCommit(subject, ident, b.agent || null, uniq(staged.flatMap((x) => x.modules)), ["HEAD -> main"]);
      for (const o of s.local.outgoing) o.refs = [];
      s.local.outgoing.unshift(c); s.local.head = c.sha;
      s.local.changes = s.local.changes.filter((x) => !x.staged || x.unstaged).map((x) => (x.staged ? { ...x, x: " ", staged: false } : x));
      if (staged.some((x) => x.path === "roadmap.json")) s.roadmap.dirty = s.local.changes.some((x) => x.path === "roadmap.json");
      touch(ident, b.agent);
      return { ok: true, message: `已提交 ${c.short}：${subject}`, output: `$ git commit -F -${b.agent ? ` (trailer Agent: ${b.agent})` : ""}\n[main ${c.short}] ${subject}\n ${staged.length} files changed` };
    }, 600),
    "/api/push": (b) => runOp("push", "推送到 origin/main", () => {
      const p = previewFor();
      if (b.expectBranch != null && b.expectBranch !== s.local.branch) return { ok: false, message: `分支已切换为 ${s.local.branch}，请刷新推送预览`, output: "" };
      const idx = s.local.outgoing.findIndex((c) => c.sha === b.expectHead);
      if (idx < 0) return { ok: false, message: "预览中的提交已不在本地分支上，请刷新推送预览", output: `expectHead ${String(b.expectHead).slice(0, 7)}` };
      if (!p.canPush) return { ok: false, message: p.reason, output: "（演示）推送被拒绝" };
      const out = s.local.outgoing.slice(idx); const n = out.length;
      for (const x of s.commits) x.refs = x.refs.filter((r) => !r.startsWith("origin/"));
      out[0].refs = [...(idx === 0 ? ["HEAD -> main"] : []), "origin/main", "origin/HEAD"];
      s.commits = [...out, ...s.commits].slice(0, 60);
      for (const c of [...out].reverse()) act("commit", c.person, c.agent, "main", c.sha, c.subject, c.modules);
      s.sync.remoteHead = s.sync.localTrackingHead = b.expectHead;
      const main = s.branches.find((x) => x.isDefault); Object.assign(main, { sha: out[0].sha, short: out[0].short, lastCommit: out[0] });
      for (const x of s.branches) if (!x.isDefault) x.behind += n;
      s.local.outgoing = s.local.outgoing.slice(0, idx);
      touch(s.local.identity.person);
      return { ok: true, message: `已推送 ${n} 个提交到 origin/main`, output: `$ git push origin main\nTo github.com:${s.repo.owner}/${s.repo.name}.git\n   ${out[n - 1].short}^..${b.expectHead.slice(0, 7)}  main -> main（演示）` };
    }, 1500),
    "/api/task/edit": (b) => editOp("编辑需求", b, (m, tk) => { for (const k of ["title", "description", "type", "priority"]) if (k in b) tk[k] = b[k]; return { ok: true, message: "已更新需求" }; }),
    "/api/task/decline": (b) => editOp("驳回需求", b, (m, tk) => {
      if (!["todo", "doing", "blocked"].includes(tk.status)) return { ok: false, message: "只能驳回待认领或进行中的需求" };
      if (!String(b.reason || "").trim()) return { ok: false, message: "请填写理由" };
      tk.status = "rejected"; tk.declineReason = b.reason.trim(); tk.claimedBy = null; if (tk.issue) { say(m, tk, "comment", "驳回需求：" + tk.declineReason); tk.issue.state = "closed"; }
      return { ok: true, message: `已驳回需求：${tk.title}` };
    }),
    "/api/task/restore": (b) => editOp("恢复需求", b, (m, tk) => { if (tk.status !== "rejected") return { ok: false, message: "需求没有被驳回" }; tk.status = "todo"; tk.declineReason = null; if (tk.issue) tk.issue.state = "open"; return { ok: true, message: `已恢复需求：${tk.title}` }; }),
    "/api/task/delete": (b) => editOp("删除需求", b, (m, tk) => { trash.set(`${m.id}/${tk.id}`, { tk, at: m.tasks.indexOf(tk) }); m.tasks = m.tasks.filter((x) => x !== tk); return { ok: true, message: `已删除需求：${tk.title}` }; }),
    "/api/task/undelete": (b) => tfOp("恢复删除的需求", () => {
      const k = `${b.moduleId}/${b.taskId}`, x = trash.get(k), m = s.modules.find((y) => y.id === b.moduleId);
      if (!x || !m) return { ok: false, message: "找不到已删除的需求" };
      trash.delete(k); m.tasks.splice(Math.min(x.at, m.tasks.length), 0, x.tk); if (x.tk.issue) x.tk.issue.state = "open"; x.tk.updatedAt = nowIso();
      return { ok: true, message: `已恢复：${x.tk.title}` };
    }, 400),
    // ---- 工程 / 模块 (contract v12): instant edits, soft delete with undelete ----
    "/api/group/new": (b) => tfOp("新建工程", () => {
      const name = String(b.name || "").trim(); if (!name) return { ok: false, message: "名称不能为空" };
      const id = slugId(name, "g", s.groups.map((g) => g.id));
      s.groups.push({ id, name, path: b.path || "", description: b.description || "", moduleIds: [], progress: { done: 0, total: 0, pct: 0 } });
      return { ok: true, message: `已新建工程：${name}`, id };
    }, 400),
    "/api/group/edit": (b) => tfOp("编辑工程", () => {
      const g = s.groups.find((x) => x.id === b.groupId); if (!g) return { ok: false, message: "找不到工程" };
      for (const k of ["name", "description", "path"]) if (k in b) g[k] = b[k];
      return { ok: true, message: `已更新工程：${g.name}` };
    }, 400),
    "/api/group/delete": (b) => tfOp("删除工程", () => {
      const i = s.groups.findIndex((x) => x.id === b.groupId); if (i < 0) return { ok: false, message: "找不到工程" };
      if (s.groups[i].moduleIds.some((id) => s.modules.some((m) => m.id === id))) return { ok: false, message: "请先移走或删除其中的模块" };
      trash.set("g:" + b.groupId, { g: s.groups[i], at: i }); s.groups.splice(i, 1);
      return { ok: true, message: "已删除工程" };
    }, 400),
    "/api/group/undelete": (b) => tfOp("恢复工程", () => {
      const x = trash.get("g:" + b.groupId); if (!x) return { ok: false, message: "找不到已删除的工程" };
      trash.delete("g:" + b.groupId); s.groups.splice(Math.min(x.at, s.groups.length), 0, x.g);
      return { ok: true, message: `已恢复工程：${x.g.name}` };
    }, 400),
    "/api/module/new": (b) => tfOp("新建模块", () => {
      const g = s.groups.find((x) => x.id === b.groupId); if (!g) return { ok: false, message: "找不到工程" };
      const name = String(b.name || "").trim(); if (!name) return { ok: false, message: "名称不能为空" };
      const id = slugId(name, "m", s.modules.map((m) => m.id));
      s.modules.push({ id, group: g.id, name, description: b.description || "", regions: [], paths: b.paths || [], status: "planned", progress: { done: 0, total: 0, pct: 0 },
        tasks: [], owners: [], contributors: [], activeBranches: [], localChanges: 0, lastCommit: null, lastActivityAt: null, pulls: [] });
      g.moduleIds.push(id);
      return { ok: true, message: `已新建模块：${name}`, id };
    }, 400),
    "/api/module/edit": (b) => tfOp("编辑模块", () => {
      const m = s.modules.find((x) => x.id === b.moduleId); if (!m) return { ok: false, message: "找不到模块" };
      for (const k of ["name", "description", "paths"]) if (k in b) m[k] = b[k];
      if (b.groupId && b.groupId !== m.group) {
        const to = s.groups.find((x) => x.id === b.groupId); if (!to) return { ok: false, message: "找不到工程" };
        for (const g of s.groups) g.moduleIds = g.moduleIds.filter((id) => id !== m.id);
        to.moduleIds.push(m.id); m.group = to.id;
      }
      return { ok: true, message: `已更新模块：${m.name}` };
    }, 400),
    "/api/module/delete": (b) => tfOp("删除模块", () => {
      const i = s.modules.findIndex((x) => x.id === b.moduleId); if (i < 0) return { ok: false, message: "找不到模块" };
      const m = s.modules[i], g = s.groups.find((x) => x.moduleIds.includes(m.id));
      trash.set("m:" + m.id, { m, at: i, gid: g && g.id, gi: g ? g.moduleIds.indexOf(m.id) : -1, taskIds: m.tasks.map((x) => x.id) });
      s.modules.splice(i, 1); if (g) g.moduleIds = g.moduleIds.filter((id) => id !== m.id);
      if (m.tasks.length) {   // its requirements become 未归类
        let u = s.modules.find((x) => x.id === "_unsorted");
        if (!u) { u = { id: "_unsorted", group: null, name: "未归类", description: "", regions: [], paths: [], status: "planned", progress: { done: 0, total: 0, pct: 0 }, tasks: [], owners: [], contributors: [], activeBranches: [], localChanges: 0, lastCommit: null, lastActivityAt: null, pulls: [] }; s.modules.push(u); }
        u.tasks.push(...m.tasks); m.tasks = [];
      }
      return { ok: true, message: `已删除模块：${m.name}` };
    }, 400),
    "/api/module/undelete": (b) => tfOp("恢复模块", () => {
      const x = trash.get("m:" + b.moduleId); if (!x) return { ok: false, message: "找不到已删除的模块" };
      trash.delete("m:" + b.moduleId);
      const u = s.modules.find((y) => y.id === "_unsorted");
      if (u) { x.m.tasks = u.tasks.filter((tk) => x.taskIds.includes(tk.id)); u.tasks = u.tasks.filter((tk) => !x.taskIds.includes(tk.id)); if (!u.tasks.length) s.modules.splice(s.modules.indexOf(u), 1); }
      s.modules.splice(Math.min(x.at, s.modules.length), 0, x.m);
      const g = s.groups.find((y) => y.id === x.gid); if (g && !g.moduleIds.includes(x.m.id)) g.moduleIds.splice(Math.max(0, x.gi), 0, x.m.id);
      return { ok: true, message: `已恢复模块：${x.m.name}` };
    }, 400),
    ...Object.fromEntries(Object.entries(ML.posts((moduleId, it) => {
      const m = s.modules.find((x) => x.id === moduleId); if (!m) return 0;
      const n = 60 + Math.floor(Math.random() * 30);
      m.tasks.push({ id: "issue-" + n, title: it.title, status: "todo", owner: null, agent: null, source: "issue", number: n, url: `${GHU}/issues/${n}`, updatedAt: nowIso(),
        type: it.type || "feature", priority: it.priority || "P2", issue: { number: n, url: `${GHU}/issues/${n}`, state: "open", comments: 0 }, claimedBy: null, pr: null, approvedBy: null, approvedAt: null, planStatus: "todo", claimed: false });
      return n;
    })).map(([k, fn]) => [k, (b) => tfOp(k.startsWith("/api/update") ? "控制台更新" : "AI 工作", () => fn(b), 500).then((r) => {
      if (k.startsWith("/api/local")) h.local && h.local(ML.local());
      if (k.startsWith("/api/update")) { h.update && h.update(ML.update()); if (k === "/api/update/apply" && r.ok) setTimeout(() => { h.restart && h.restart({ reason: "升级完成，正在重启" }); ML.restartLater(); }, 600); }
      return r;
    })])),
    "/api/task/new": (b) => tfOp("新建需求", () => {
      const m = s.modules.find((x) => x.id === b.moduleId); if (!m) return { ok: false, message: "找不到模块" };
      if (!String(b.title || "").trim()) return { ok: false, message: "标题不能为空" };
      const n = 40 + Math.floor(Math.random() * 50);
      const tk = { id: "issue-" + n, title: b.title.trim(), status: "todo", owner: null, agent: null, source: "issue", number: n, url: `${GHU}/issues/${n}`, updatedAt: nowIso(),
        type: b.type || "feature", priority: b.priority || "P2", issue: { number: n, url: `${GHU}/issues/${n}`, state: "open", comments: 0 }, claimedBy: null, pr: null, approvedBy: null, approvedAt: null, run: null };
      m.tasks.push(tk);
      if (b.description) say(m, tk, "comment", b.description);
      return { ok: true, message: `已创建议题 #${n}：${tk.title}`, output: `POST /repos/example-org/DemoPack/issues → #${n}` };
    }),
    "/api/task/comment": (b) => tfOp("发表评论", () => { const { m, tk } = tfFind(b); if (!tk) return { ok: false, message: "找不到需求" }; say(m, tk, "comment", String(b.body || "")); return { ok: true, message: "已发表评论" }; }, 250),
    "/api/task/claim": (b) => tfOp("认领需求", () => {
      const { m, tk } = tfFind(b); if (!tk) return { ok: false, message: "找不到需求" };
      if (!["todo", "doing"].includes(tk.status)) return { ok: false, message: "只能认领待办或进行中的需求" };
      tk.claimedBy = me(); tk.status = "doing"; say(m, tk, "claim", "认领"); return { ok: true, message: `已认领：${tk.title}` };
    }),
    "/api/task/unclaim": (b) => tfOp("放弃需求", () => {
      const { m, tk } = tfFind(b); if (!tk || tk.claimedBy !== me()) return { ok: false, message: "只能放弃自己认领的需求" };
      tk.claimedBy = null; tk.status = "todo"; say(m, tk, "comment", "放弃认领"); return { ok: true, message: `已放弃：${tk.title}` };
    }),
    "/api/task/submit": (b) => tfOp("提交需求", () => {
      const { m, tk } = tfFind(b); if (!tk || tk.status !== "doing") return { ok: false, message: "只能提交进行中的需求" };
      if (b.pr) tk.pr = { number: b.pr, url: `${GHU}/pull/${b.pr}`, state: "open" };
      tk.status = "review"; say(m, tk, "submit", `提交${b.pr ? ` PR #${b.pr}` : ""}${b.note ? "：" + b.note : ""}`);
      return { ok: true, message: `已提交，等待人工确认：${tk.title}` };
    }),
    "/api/task/reject": (b) => tfOp("驳回需求", () => {
      const { m, tk } = tfFind(b); if (!tk || tk.status !== "review") return { ok: false, message: "只能驳回待人工确认的需求" };
      if (!String(b.reason || "").trim()) return { ok: false, message: "请填写驳回理由" };
      tk.status = "doing"; say(m, tk, "reject", b.reason.trim()); return { ok: true, message: `已驳回：${tk.title}` };
    }),
    "/api/task/approve": (b) => tfOp("确认完成", () => {
      const { m, tk } = tfFind(b); if (!tk || tk.status !== "review") return { ok: false, message: "只有待人工确认的需求可以确认完成" };
      tk.status = "done"; tk.approvedBy = me(); tk.approvedAt = nowIso(); say(m, tk, "approve", "确认完成"); tk.issue.state = "closed";
      return { ok: true, message: `已确认完成：${tk.title}（关闭议题 #${tk.issue.number}）` };
    }),
    "/api/task/meta": (b) => tfOp("修改分类/紧急度", () => { const { tk } = tfFind(b); if (!tk) return { ok: false, message: "找不到需求" }; if (b.type) tk.type = b.type; if (b.priority) tk.priority = b.priority; tk.updatedAt = nowIso(); return { ok: true, message: "已更新分类与紧急度" }; }, 300),
    "/api/auth/select": (b) => runOp("auth", "选择 GitHub 账号", () => {
      if (!s.auth.accounts.includes(b.account)) return { ok: false, message: `没有名为 ${b.account} 的账号`, output: "" };
      Object.assign(s.auth, { account: b.account, method: "gcm", canPush: true, checkedAt: nowIso(), checkError: null });
      return { ok: true, message: `已切换到 ${b.account}，可以推送`, output: `$ git config --local credential.https://github.com.username ${b.account}
$ git ls-remote origin（演示）ok
$ git push --dry-run origin main（演示）ok` };
    }, 900),
    "/api/auth/login": () => runOp("auth", "登录 GitHub（浏览器）", () => {
      const acc = "teammate-demo";
      if (!s.auth.accounts.includes(acc)) s.auth.accounts.push(acc);
      Object.assign(s.auth, { account: acc, method: "gcm", canPush: false, checkedAt: nowIso(), checkError: `remote: Permission to ${s.repo.owner}/${s.repo.name}.git denied to teammate-demo.（演示：新账号尚未被加为协作者）` });
      return { ok: true, message: `已登录 ${acc}`, output: "$ git credential-manager github login（演示：浏览器授权已完成）" };
    }, 4000),
    "/api/auth/check": () => runOp("auth", "检查 GitHub 权限", () => {
      if (!s.auth.account && !(s.auth.token && s.auth.token.ok)) { Object.assign(s.auth, { canPush: false, checkedAt: nowIso(), checkError: "未选择账号" }); return { ok: false, message: "未选择账号", output: "" }; }
      const can = s.auth.account !== "teammate-demo";
      Object.assign(s.auth, { canPush: can, checkedAt: nowIso(), checkError: can ? null : "remote: Permission denied to teammate-demo.（演示）" });
      return { ok: true, message: can ? "可以读取和推送" : "可以读取，但没有推送权限", output: "$ git ls-remote origin\n$ git push --dry-run origin main（演示）" };
    }, 1200),
    "/api/auth/use-login": () => runOp("auth", "使用已登录账号开启 GitHub 功能", () => {
      if (!s.auth.account) return { ok: false, message: "先在第 1 步选择 GitHub 账号" };
      if (new URLSearchParams(location.search).get("uselogin") === "fail") {
        s.auth.token = { present: false, source: null, login: null, ok: false, error: "GET /repos → 404", hint: "该账号无权访问这个仓库（请确认是协作者）" };
        return { ok: false, message: "无法使用已登录账号", output: "git credential fill（GCM_INTERACTIVE=never）\nGET /repos/example-org/DemoPack → 404" };
      }
      s.auth.token = { present: true, source: "login", login: s.auth.account, ok: true, error: null, hint: null };
      setApiMode("token");
      return { ok: true, message: `已用 ${s.auth.account} 的登录开启 GitHub 功能`, output: "git credential fill（GCM_INTERACTIVE=never）\nGET /user → 200\nGET /repos/example-org/DemoPack → 200（令牌只保存在内存中）" };
    }, 1200),
    "/api/auth/token": (b) => runOp("auth", b.token ? "保存 GitHub 令牌" : "清除 GitHub 令牌", () => {
      const bad = (hint, code) => { s.auth.token = { present: false, source: null, login: null, ok: false, error: `GET /user → ${code}`, hint }; return { ok: false, message: hint, output: `GET https://api.github.com/user → ${code}` }; };
      if (b.token && String(b.token).startsWith("github_pat_")) return bad("个人仓库请使用经典令牌（ghp_）", 404);
      if (b.token && /norepo/i.test(b.token)) return bad("缺少 repo 权限（请用经典令牌并勾选 repo）", 403);
      if (!b.token) { s.auth.token = { present: false, source: null, login: null, ok: null, error: null }; setApiMode("none"); return { ok: true, message: "已清除令牌", output: "" }; }
      if (String(b.token).length < 20) return bad("令牌无效或已过期", 401);
      s.auth.token = { present: true, source: "file", login: s.auth.accounts[0] || "demo-user", ok: true, error: null, hint: null };
      setApiMode("token");
      return { ok: true, message: `令牌有效：${s.auth.token.login}，可访问 ${s.repo.owner}/${s.repo.name}`, output: "GET /user → 200\nGET /repos/example-org/DemoPack → 200" };
    }, 900),
    "/api/identity": (b) => runOp("auth", "设置提交身份", () => {
      if (!String(b.name || "").trim() || !/.+@.+/.test(String(b.email || ""))) return { ok: false, message: "名字或邮箱格式不正确", output: "" };
      s.auth.identity = { name: b.name.trim(), email: b.email.trim(), scope: "local" };
      Object.assign(s.local.identity, { name: b.name.trim(), email: b.email.trim() });
      return { ok: true, message: "已设置本仓库的提交身份", output: `$ git config --local user.name "${b.name.trim()}"
$ git config --local user.email "${b.email.trim()}"` };
    }, 400),
    "/api/vanilla/download": () => runOp("vanilla", "下载 Minecraft 26.3 客户端", () => ({ ok: true, message: "演示模式：未实际下载 Mojang 客户端 jar", output: "（演示）GET piston-meta.mojang.com … client.jar 约 30 MB — 已跳过" }), 2000),
    ...Object.fromEntries(Object.entries(MR.posts).map(([k, fn]) => [k, (b) => (MR.raw && MR.raw[k] ? fn(b, h) : runOp(k.split("/").pop(), MR.title(k, b), () => fn(b), 800))])),
  };

  const tex = (id) => { const [ns, p] = id.split(":"); return ns === "minecraft" ? null : `mock/tex/${ns}/${p}.png`; };
  const texByPath = (path) => assets.textures.find((t) => t.path === path);

  const api = {
    kind: "mock",
    async getState() { derive(s); return pub(); },
    connect(handlers_) {
      h = handlers_;
      setTimeout(() => {
        h.conn("open");
        L("info", "server", "演示模式：使用 static/mock/ 中的示例数据，POST 操作只在本页内模拟，不会触碰仓库。");
        if (opts.reason) L("warn", "server", opts.reason);
        snapshot();
        h.local && h.local(ML.local()); h.update && h.update(ML.update());   // v13: sent right after the snapshot
      }, 150);
      timers.push(setInterval(() => { if (ML.tick()) h.local && h.local(ML.local()); }, 30000));
      timers.push(setInterval(pollTick, (s.sync.pollSeconds || 10) * 1000));
      const script = [[7000, branchPush], [16000, branchPush], [26000, remoteMainMoves], [40000, branchPush], [56000, branchPush]];
      for (const [t, fn] of script) timers.push(setTimeout(fn, t));
      setTimeout(function loop() { branchPush(); timers.push(setTimeout(loop, 25000 + Math.random() * 15000)); }, 80000);
    },
    async get(path, q = {}) {
      await sleep(80);
      { const rg = await MR.get(path, q); if (rg !== undefined) return rg; }   // v13 refs / sources / skins / models3d / paintings
      if (path === "/api/diff") {
        const key = `${q.staged ? 1 : 0}:${q.path}`;
        const c = find(q.path);
        const d = diffs[key] || diffs[`${q.staged ? 0 : 1}:${q.path}`];
        if (!c) return { path: q.path, staged: !!q.staged, diff: "", binary: false, truncated: false };
        return d ? { ...d, staged: !!q.staged } : { path: q.path, staged: !!q.staged, diff: "", binary: false, truncated: false };
      }
      if (path === "/api/commit") {
        commitDetails ||= shiftTimes(await j("mock/commits.json"), delta);
        if (commitDetails[q.sha]) return commitDetails[q.sha];
        if (rvCommits.has(q.sha)) return rvCommits.get(q.sha);
        const c = [...s.commits, ...s.local.outgoing, ...s.local.incoming, ...s.branches.map((b) => b.lastCommit)].find((x) => x.sha === q.sha);
        if (!c) throw new Error("找不到提交 " + q.sha);
        return { ...c, body: c.agent ? `Agent: ${c.agent}` : "", parents: [], files: [], diff: "", truncated: false };
      }
      { const lg = ML.get(path); if (lg !== undefined) return lg; }
      if (path.startsWith("/api/paths/match")) {
        const globs = new URLSearchParams(path.split("?")[1] || "").getAll("glob").filter(Boolean);
        const res = globs.map(globRe), hits = DEMO_FILES.filter((f) => res.some((re) => re.test(f)));
        return { count: hits.length, sample: hits.slice(0, 20) };
      }
      if (path === "/api/review") return rvData(s, q.moduleId, q.taskId, nowIso, shift);
      if (path === "/api/review/diff") return rvDiff(q.moduleId, q.taskId, q.path);
      if (path === "/api/push/preview") return previewFor();
      if (path === "/api/assets") {
        const changed = new Set(s.local.changes.map((c) => c.path));
        const mark = (x) => ({ ...x, changed: changed.has(x.path) });
        return { ...assets, textures: assets.textures.map(mark), models: assets.models.map(mark), items: assets.items.map(mark), blockstates: assets.blockstates.map(mark) };
      }
      if (path === "/api/model") return j(`mock/models/${q.id.replace(":", "__").replace(/\//g, "_")}.json`);
      if (path === "/api/blockstate") {
        const b = assets.blockstates.find((x) => x.id === q.id);
        if (!b) throw new Error("找不到方块状态 " + q.id);
        return { id: b.id, variants: b.variants };
      }
      if (path === "/api/state") return pub();
      if (path === "/api/auth") { derive(s); return clone(s.auth); }
      if (path === "/api/task/comments") return clone(cm(q.moduleId, q.taskId));
      if (path === "/api/graph") return j("mock/graph.json");
      if (path === "/api/mechanics") return j("mock/mechanics.json");
      if (path === "/api/task/brief") {
        const { m, tk } = tfFind(q); if (!tk) throw new Error("找不到需求");
        const br = `${me()}/${m.id}/${tk.id}`;
        return { text: `需求：${tk.title}（${t2(tk.type)} · ${tk.priority || "—"}）
模块：${m.name}（${m.id}）— ${m.description}
相关路径：${m.paths.join("、")}
请在分支 ${br} 上完成，完成后推送并开 PR。
议题：${tk.issue ? tk.issue.url : "（第一次操作时创建）"}`,
                 rules: "提交规则：\n- 提交信息用中文，一句话说明改动\n- 末尾加尾注 Agent: <你的 agent 名>\n- 不要直接推送 main，不要强推\n- 不要把 roadmap.json 里的状态改成 done，不要关闭议题（由成员确认完成）" };
      }
      if (["/api/items", "/api/recipes", "/api/tabs", "/api/lang", "/api/entities"].includes(path)) return mcj(path.slice(5));
      if (path === "/api/entity-model") { const all = await mcj("entity-models"); if (!all[q.id]) throw new Error("没有实体模型 " + q.id); return all[q.id]; }
      throw new Error("演示模式不支持 " + path);
    },
    async post(path, body = {}) {
      const qp = new URLSearchParams(location.search);
      if (qp.get("fail") && path.endsWith("/" + qp.get("fail"))) {
        await sleep(qp.get("slow") === "1" ? 8000 : 1200);
        L("error", "github", `[演示] POST ${path} 失败`);
        return { ok: false, opId: "", message: "GitHub 请求失败：502 Bad Gateway（演示）", hint: "GitHub 暂时不可用或网络不稳定，稍后点「重试」", output: `POST ${path} → 502` };
      }
      L("info", "op", `[演示] POST ${path} ${JSON.stringify(body, (k, v) => (k === "token" && v ? "<redacted>" : v))}`);
      const fn = handlers[path];
      if (!fn) return { ok: false, opId: "", message: "演示模式未实现 " + path, output: "" };
      return fn(body);
    },
    textureUrl: (id) => tex(id),
    localPreviewUrl: (id, i) => ML.previewUrl(id, i),
    sourceTexUrl: (path) => MR.texUrl(path),
    vanillaUrl: () => null,
    rawUrl(path, ref) {
      const t = texByPath(path);
      if (t) return (ref === "head" || ref === "index") && t.changed && /jam_jar\.png$/.test(path) ? tex(t.id).replace("mock/tex/", "mock/tex/_head/") : tex(t.id);
      return `mock/raw/${path.split("/").pop()}`;
    },
    reviewRawUrl: (path, ref, mid, tid) => rvImg(mid, tid, path, ref),
    async rawJson(path) { return j(`mock/raw/${path.split("/").pop()}`); },
    scenarios: [
      { id: "demo.sync", run() {
        const order = ["live", "offline", "auth_required", "error"];
        const next = order[(order.indexOf(s.sync.status) + 1) % order.length];
        s.sync.status = next;
        s.sync.lastError = { live: null, offline: "ssh: connect to host github.com port 22: Network is unreachable", auth_required: "remote: Invalid username or token. Password authentication is not supported for Git operations.", error: "fatal: unable to access 'https://github.com/example-org/DemoPack/': schannel: failed to receive handshake" }[next];
        if (next === "live") s.sync.lastRemoteCheckAt = nowIso();
        L(next === "live" ? "info" : "error", "poller", next === "live" ? "已恢复与 GitHub 的连接" : s.sync.lastError);
        snapshot();
      } },
      { id: "demo.api", run() { setApiMode(s.sync.api.mode === "none" ? "token" : "none"); L("info", "github", `GitHub API 模式：${s.sync.api.mode}`); snapshot(); } },
      { id: "demo.rebase", run() {
        if (!s.local.incoming.length) { L("info", "git", "（演示）当前没有分叉"); return; }
        const base = s.local.incoming; s.local.incoming = [];
        s.local.outgoing = s.local.outgoing.map((c) => { const sha = rsha(); return { ...c, sha, short: sha.slice(0, 7) }; });
        s.local.head = s.local.outgoing[0]?.sha || base[0].sha;
        L("info", "git", `（演示）git rebase origin/main：已把 ${s.local.outgoing.length} 个本地提交变基到 ${base[0].short}`);
        snapshot();
      } },
      { id: "demo.remote", run: () => remoteMainMoves() },
      { id: "demo.branch", run: () => branchPush() },
      { id: "demo.drop", run() { h.conn("reconnecting"); L("warn", "server", "（演示）事件流已断开，重新连接中…"); setTimeout(() => { h.conn("open"); snapshot(); }, 5000); } },
    ],
  };
  return api;
}

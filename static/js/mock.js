// Mock transport (demo data): serves static/mock/*.json, simulates SSE snapshots/log/op events and applies
// POST actions to an in-memory State so every UI path can be exercised without the Python backend.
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
    const done = m.tasks.filter((t) => t.status === "done").length;
    m.progress = { done, total: m.tasks.length, pct: m.tasks.length ? Math.round((100 * done) / m.tasks.length) : 0 };
    m.status = moduleStatus(m.tasks);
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
  "windmill/block": ["model", "P2", "done"], "windmill/sails": ["texture", "P1", "doing", 13, "bob-dev"], "windmill/power": ["gameplay", "P0", "doing", 14, "bob-dev"], "windmill/sound": ["audio", "P3", "todo"],
  "seed-pouch/item": ["texture", "P2", "todo"], "seed-pouch/gui": ["feature", "P1", "todo"], "seed-pouch/issue-9": ["bug", "P0", "blocked", 9, "carol-dev"],
  "scarecrow/entity": ["feature", "P2", "done"], "scarecrow/skin": ["texture", "P2", "done"], "scarecrow/ai": ["gameplay", "P1", "doing", 15, "carol-dev"],
  "postman/model": ["model", "P1", "doing", 16, "alice-dev"], "postman/deliver": ["gameplay", "P1", "doing", 17, "alice-dev"], "postman/skin": ["texture", "P2", "review", 18, null, 19], "postman/anim": ["optimize", "P3", "todo"],
  "ci/build": ["infra", "P2", "done"], "ci/test": ["bug", "P2", "done"],
};
const GHU = "https://github.com/example-org/DemoPack";
function enrichTasks(s) {
  for (const m of s.modules) for (const tk of m.tasks) {
    const e = TF[`${m.id}/${tk.id}`] || ["feature", "P2", tk.status];
    Object.assign(tk, { type: e[0], priority: e[1], status: e[2], claimedBy: e[4] || null, run: null, approvedBy: null, approvedAt: null,
      issue: e[3] ? { number: e[3], url: `${GHU}/issues/${e[3]}`, state: e[2] === "done" ? "closed" : "open", comments: 0 } : null,
      pr: e[5] ? { number: e[5], url: `${GHU}/pull/${e[5]}`, state: "open" } : null });
    if (tk.status === "done" && e[3]) { tk.approvedBy = e[4] || "alice-dev"; tk.approvedAt = shift(nowIso(), -86400000 * 3); }
  }
  s.runs = [];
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
const RUNNERS = [
  { key: "codex", label: "Codex", available: true, readOnly: false, warning: null },
  { key: "claude", label: "Claude Code", available: true, readOnly: false, warning: null },
  { key: "neon", label: "neon", available: true, readOnly: true, warning: "只读：只给建议，不改文件" },
  { key: "opus", label: "opus", available: false, readOnly: false, warning: "找不到 opus 命令（在 local.json 的 runners 中配置路径）" },
];

export async function mockTransport(opts = {}) {
  const [state, diffs, assets] = await Promise.all([j("mock/state.json"), j("mock/diffs.json"), j("mock/assets.json")]);
  let commitDetails = null;
  const delta = Date.now() - Date.parse(state.generatedAt) - 20000; // keep the demo "fresh": newest event ~20 s ago
  shiftTimes(state, delta);
  const s = state;
  enrichTasks(s);
  s.plan = { dirty: true, files: ["roadmap.json"], pr: null };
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
    await sleep(ms);
    let res;
    try { res = fn(); } catch (e) { res = { ok: false, message: String(e.message || e), output: "" }; }
    h.op({ id, kind, status: res.ok ? "ok" : "error", title, output: res.output || res.message });
    snapshot();
    return { ok: res.ok, opId: id, message: res.message, output: res.output || "" };
  }
  const find = (p) => s.local.changes.find((c) => c.path === p);
  const tfFind = (b) => { const m = s.modules.find((x) => x.id === b.moduleId); return { m, tk: m && m.tasks.find((x) => x.id === b.taskId) }; };
  const me = () => s.local.identity.person;
  const say = (m, tk, kind, body) => {
    if (!tk.issue) { const n = 20 + Math.floor(Math.random() * 20); tk.issue = { number: n, url: `${GHU}/issues/${n}`, state: "open", comments: 0 }; }
    cm(m.id, tk.id).push({ id: rsha().slice(0, 8), author: me(), body, kind, createdAt: nowIso() });
    tk.issue.comments = cm(m.id, tk.id).length; tk.updatedAt = nowIso();
  };
  const tfOp = (title, fn, ms = 500) => runOp("task", title, () => (s.auth.token && s.auth.token.present && s.auth.token.ok !== false ? fn() : { ok: false, message: "需要 GitHub 令牌", output: "HTTP 412" }), ms);
  const runLogs = new Map(), runTimers = new Map();
  function startRun(m, tk, runner, instructions) {
    const runId = "run-" + rsha().slice(0, 8);
    const sum = { runId, moduleId: m.id, taskId: tk.id, runner, status: "running", branch: `${me()}/${m.id}/${tk.id}`, worktree: `.state/worktrees/${m.id}-${tk.id}`, startedAt: nowIso(), endedAt: null, commits: 0 };
    s.runs.unshift(sum); tk.run = sum;
    const lines = [`$ ${runner} exec --full-auto -C ${sum.worktree} -`, `[prompt] 任务：${tk.title}（${tk.type} · ${tk.priority}）`, instructions ? `[prompt] 补充说明：${instructions}` : null,
      "读取 AGENTS.md 与模块路径…", `编辑 ${m.paths[0]}`, "运行 ./gradlew build -x test", "BUILD SUCCESSFUL in 41s",
      `git commit -m "${tk.title}" --trailer "Agent: ${runner}"`, " 2 files changed, 37 insertions(+), 4 deletions(-)", `git commit -m "补充注释与测试" --trailer "Agent: ${runner}"`,
      "完成：2 个提交，未推送（控制台会自动推送并开 PR）"].filter(Boolean);
    runLogs.set(runId, "");
    let i = 0;
    const tick = () => {
      if (sum.status !== "running") return;
      if (i < lines.length) {
        const chunk = lines[i++] + "\n"; runLogs.set(runId, runLogs.get(runId) + chunk);
        if (chunk.startsWith("git commit")) sum.commits++;
        h.run({ runId, moduleId: m.id, taskId: tk.id, status: "running", chunk });
        runTimers.set(runId, setTimeout(tick, 650)); return;
      }
      sum.status = "succeeded"; sum.endedAt = nowIso();
      const n = 30 + Math.floor(Math.random() * 60);
      tk.pr = { number: n, url: `${GHU}/pull/${n}`, state: "open" }; tk.status = "review";
      say(m, tk, "submit", `提交 PR #${n}（${runner} 运行完成后自动提交）`);
      const tail = `\n[devconsole] 已推送 ${sum.branch}，打开 PR #${n}，任务进入待人工确认。\n`;
      runLogs.set(runId, runLogs.get(runId) + tail);
      h.run({ runId, moduleId: m.id, taskId: tk.id, status: "succeeded", chunk: tail });
      L("info", "op", `运行 ${runId} 完成：${sum.commits} 个提交，已自动提交 PR #${n}`);
      snapshot();
    };
    runTimers.set(runId, setTimeout(tick, 400));
    snapshot();
    return runId;
  }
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
    "/api/task": (b) => runOp("task", "更新任务", () => {
      const m = s.modules.find((x) => x.id === b.moduleId); const t = m && m.tasks.find((x) => x.id === b.taskId);
      if (!t) return { ok: false, message: "找不到任务", output: "" };
      for (const k of ["status", "owner", "agent"]) if (k in b) t[k] = b[k] || null;
      t.updatedAt = nowIso();
      s.roadmap.dirty = true;
      s.plan = { ...(s.plan || {}), dirty: true, files: ["roadmap.json"], pr: s.plan ? s.plan.pr : null };
      const rc = find("roadmap.json");
      if (!rc) s.local.changes.unshift({ path: "roadmap.json", origPath: null, x: " ", y: "M", staged: false, unstaged: true, kind: "modified", modules: [] });
      else if (!rc.unstaged) { rc.unstaged = true; rc.y = "M"; }
      return { ok: true, message: `已更新 roadmap.json：${m.name} / ${t.title}`, output: `roadmap.json: ${b.moduleId}/${b.taskId} ${JSON.stringify(b)}` };
    }, 300),
    "/api/plan/submit": async (b) => {
      let pr = null, autoMerge = true;
      const r = await tfOp("提交计划修改", () => {
        if (!s.plan.dirty) return { ok: false, message: "计划没有未提交的修改" };
        const n = 60 + Math.floor(Math.random() * 30);
        autoMerge = new URLSearchParams(location.search).get("automerge") !== "0";
        pr = { number: n, url: `${GHU}/pull/${n}` };
        s.plan = { dirty: false, files: [], pr: { ...pr, state: "open", autoMerge } };
        const title = `计划修改：${b.message || "更新 roadmap.json"}`;
        if (autoMerge) timers.push(setTimeout(() => { if (s.plan.pr && s.plan.pr.number === n) { s.plan.pr.state = "merged"; L("info", "github", `PR #${n} 已自动合并（build 快速通过）`); snapshot(); } }, 12000));
        return { ok: true, message: autoMerge ? `已开 PR #${n}，CI 通过后自动合并` : `已开 PR #${n}，但仓库未开启自动合并`, output: `git worktree add .state/worktrees/plan-${n}\ngit commit --trailer "Plan-Change: true" -m "${title}"\ngit push origin ${me()}/plan/demo\ngh pr create → #${n}${autoMerge ? "\nenablePullRequestAutoMerge(squash)" : "\n请仓库管理员开启 Allow auto-merge"}` };
      }, 900);
      return { ...r, pr, autoMerge };
    },
    "/api/task/new": (b) => tfOp("新建任务", () => {
      const m = s.modules.find((x) => x.id === b.moduleId); if (!m) return { ok: false, message: "找不到模块" };
      if (!String(b.title || "").trim()) return { ok: false, message: "标题不能为空" };
      const n = 40 + Math.floor(Math.random() * 50);
      const tk = { id: "issue-" + n, title: b.title.trim(), status: "todo", owner: null, agent: null, source: "issue", number: n, url: `${GHU}/issues/${n}`, updatedAt: nowIso(),
        type: b.type || "feature", priority: b.priority || "P2", issue: { number: n, url: `${GHU}/issues/${n}`, state: "open", comments: 0 }, claimedBy: null, pr: null, approvedBy: null, approvedAt: null, run: null };
      m.tasks.push(tk);
      if (b.description) say(m, tk, "comment", b.description);
      return { ok: true, message: `已创建议题 #${n}：${tk.title}`, output: `POST /repos/example-org/DemoPack/issues → #${n}` };
    }),
    "/api/task/comment": (b) => tfOp("发表评论", () => { const { m, tk } = tfFind(b); if (!tk) return { ok: false, message: "找不到任务" }; say(m, tk, "comment", String(b.body || "")); return { ok: true, message: "已发表评论" }; }, 250),
    "/api/task/claim": (b) => tfOp("认领任务", () => {
      const { m, tk } = tfFind(b); if (!tk) return { ok: false, message: "找不到任务" };
      if (!["todo", "doing"].includes(tk.status)) return { ok: false, message: "只能认领待办或进行中的任务" };
      tk.claimedBy = me(); tk.status = "doing"; say(m, tk, "claim", "认领"); return { ok: true, message: `已认领：${tk.title}` };
    }),
    "/api/task/unclaim": (b) => tfOp("放弃任务", () => {
      const { m, tk } = tfFind(b); if (!tk || tk.claimedBy !== me()) return { ok: false, message: "只能放弃自己认领的任务" };
      tk.claimedBy = null; tk.status = "todo"; say(m, tk, "comment", "放弃认领"); return { ok: true, message: `已放弃：${tk.title}` };
    }),
    "/api/task/submit": (b) => tfOp("提交任务", () => {
      const { m, tk } = tfFind(b); if (!tk || tk.status !== "doing") return { ok: false, message: "只能提交进行中的任务" };
      if (b.pr) tk.pr = { number: b.pr, url: `${GHU}/pull/${b.pr}`, state: "open" };
      tk.status = "review"; say(m, tk, "submit", `提交${b.pr ? ` PR #${b.pr}` : ""}${b.note ? "：" + b.note : ""}`);
      return { ok: true, message: `已提交，等待人工确认：${tk.title}` };
    }),
    "/api/task/reject": (b) => tfOp("驳回任务", () => {
      const { m, tk } = tfFind(b); if (!tk || tk.status !== "review") return { ok: false, message: "只能驳回待人工确认的任务" };
      if (!String(b.reason || "").trim()) return { ok: false, message: "请填写驳回理由" };
      tk.status = "doing"; say(m, tk, "reject", b.reason.trim()); return { ok: true, message: `已驳回：${tk.title}` };
    }),
    "/api/task/approve": (b) => tfOp("确认完成", () => {
      const { m, tk } = tfFind(b); if (!tk || tk.status !== "review") return { ok: false, message: "只有待人工确认的任务可以确认完成" };
      tk.status = "done"; tk.approvedBy = me(); tk.approvedAt = nowIso(); say(m, tk, "approve", "确认完成"); tk.issue.state = "closed";
      return { ok: true, message: `已确认完成：${tk.title}（关闭议题 #${tk.issue.number}）` };
    }),
    "/api/task/meta": (b) => tfOp("修改分类/紧急度", () => { const { tk } = tfFind(b); if (!tk) return { ok: false, message: "找不到任务" }; if (b.type) tk.type = b.type; if (b.priority) tk.priority = b.priority; tk.updatedAt = nowIso(); if (tk.source !== "issue") s.plan = { ...s.plan, dirty: true, files: ["roadmap.json"] }; return { ok: true, message: "已更新分类与紧急度" }; }, 300),
    "/api/run/start": async (b) => {
      let runId = null;
      const r = await tfOp("派给 agent", () => {
        const { m, tk } = tfFind(b); if (!tk) return { ok: false, message: "找不到任务" };
        if (tk.claimedBy !== me()) return { ok: false, message: "只能派发自己认领的任务" };
        if (tk.run && tk.run.status === "running") return { ok: false, message: "这个任务已有运行中的 agent" };
        const rn = RUNNERS.find((x) => x.key === b.runner); if (!rn || !rn.available) return { ok: false, message: "运行器不可用" };
        runId = startRun(m, tk, b.runner, b.instructions || "");
        return { ok: true, message: `已在独立工作目录中启动 ${rn.label}`, output: `git worktree add .state/worktrees/${m.id}-${tk.id}` };
      }, 400);
      return { ...r, runId };
    },
    "/api/run/cancel": (b) => tfOp("停止运行", () => {
      const run = s.runs.find((x) => x.runId === b.runId); if (!run || run.status !== "running") return { ok: false, message: "运行已结束" };
      clearTimeout(runTimers.get(run.runId)); run.status = "cancelled"; run.endedAt = nowIso();
      h.run({ runId: run.runId, moduleId: run.moduleId, taskId: run.taskId, status: "cancelled", chunk: "\n[devconsole] 已停止（终止整个进程树）\n" });
      return { ok: true, message: "已停止运行" };
    }, 300),
    "/api/run/push": (b) => tfOp("推送运行分支", () => {
      const run = s.runs.find((x) => x.runId === b.runId); if (!run) return { ok: false, message: "找不到运行" };
      const { tk } = tfFind({ moduleId: run.moduleId, taskId: run.taskId }); const n = 30 + Math.floor(Math.random() * 60);
      if (tk && !tk.pr) tk.pr = { number: n, url: `${GHU}/pull/${n}`, state: "open" };
      return { ok: true, message: `已推送 ${run.branch}，PR ${tk && tk.pr ? tk.pr.url : ""}` };
    }),
    "/api/run/discard": (b) => tfOp("丢弃工作目录", () => {
      const run = s.runs.find((x) => x.runId === b.runId); if (!run) return { ok: false, message: "找不到运行" };
      if (run.status === "running") return { ok: false, message: "运行中，不能丢弃" };
      s.runs = s.runs.filter((x) => x !== run); const { tk } = tfFind({ moduleId: run.moduleId, taskId: run.taskId }); if (tk && tk.run && tk.run.runId === run.runId) tk.run = null;
      return { ok: true, message: "已删除工作目录", output: `git worktree remove ${run.worktree}` };
    }, 300),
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
      }, 150);
      timers.push(setInterval(pollTick, (s.sync.pollSeconds || 10) * 1000));
      const script = [[7000, branchPush], [16000, branchPush], [26000, remoteMainMoves], [40000, branchPush], [56000, branchPush]];
      for (const [t, fn] of script) timers.push(setTimeout(fn, t));
      setTimeout(function loop() { branchPush(); timers.push(setTimeout(loop, 25000 + Math.random() * 15000)); }, 80000);
    },
    async get(path, q = {}) {
      await sleep(80);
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
        const c = [...s.commits, ...s.local.outgoing, ...s.local.incoming, ...s.branches.map((b) => b.lastCommit)].find((x) => x.sha === q.sha);
        if (!c) throw new Error("找不到提交 " + q.sha);
        return { ...c, body: c.agent ? `Agent: ${c.agent}` : "", parents: [], files: [], diff: "", truncated: false };
      }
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
      if (path === "/api/runners") return clone(RUNNERS);
      if (path === "/api/run/log") return { runId: q.runId, text: runLogs.get(q.runId) || "", truncated: false };
      if (["/api/items", "/api/recipes", "/api/tabs", "/api/lang", "/api/entities"].includes(path)) return mcj(path.slice(5));
      if (path === "/api/entity-model") { const all = await mcj("entity-models"); if (!all[q.id]) throw new Error("没有实体模型 " + q.id); return all[q.id]; }
      throw new Error("演示模式不支持 " + path);
    },
    async post(path, body = {}) {
      L("info", "op", `[演示] POST ${path} ${JSON.stringify(body, (k, v) => (k === "token" && v ? "<redacted>" : v))}`);
      const fn = handlers[path];
      if (!fn) return { ok: false, opId: "", message: "演示模式未实现 " + path, output: "" };
      return fn(body);
    },
    textureUrl: (id) => tex(id),
    vanillaUrl: () => null,
    rawUrl(path, ref) {
      const t = texByPath(path);
      if (t) return (ref === "head" || ref === "index") && t.changed && /jam_jar\.png$/.test(path) ? tex(t.id).replace("mock/tex/", "mock/tex/_head/") : tex(t.id);
      return `mock/raw/${path.split("/").pop()}`;
    },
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

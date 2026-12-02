// Mock data for contract v13 (demo only, fictional DemoPack data): agent-reported local work items (§13.2),
// decisions, the self-update state (§13.1) and /api/health. Used by mock.js; nothing here talks to a server.
const ago = (now, mins) => new Date(now - mins * 60000).toISOString();
const PNG = ["mock/gui/jam_jar.png", "mock/gui/seed_pouch.png", "mock/gui/windmill_sail.png", "mock/gui/copper_lantern.png", "mock/gui/sample_container.png", "mock/gui/sweet_berries.png"];

// [id, title, status, module, extra]
const RAW = [
  ["L-101", "风车叶片低速缓停", "doing", "windmill", { agent: "codex", owner: "bob-dev", lane: "风车", branch: "bob-dev/windmill/slowdown", worktree: "D:/work/demopack-wt/windmill-slowdown", priority: "P1", type: "gameplay", previews: 2, links: ["https://example.com/demo/runs/101", "D:/work/demopack-wt/windmill-slowdown/run/logs/latest.log"], summary: "低风速时叶片按指数曲线减速，已改 WindmillBlockEntity.tick；正在调参数。" }],
  ["L-102", "邮差送信路线", "doing", "postman", { agent: "opus", owner: "alice-dev", lane: "邮差", branch: "alice-dev/postman/route", priority: "P1", type: "feature", summary: "拆成 3 个子项：寻路、邮箱交互、信件数据。" }],
  ["L-103", "路线寻路", "done", "postman", { parent: "L-102", agent: "opus", owner: "alice-dev", type: "gameplay", summary: "用村民寻路节点，跨区块可达。" }],
  ["L-104", "邮箱方块交互", "review", "postman", { parent: "L-102", agent: "claude", owner: "alice-dev", type: "feature", previews: 1, summary: "右键邮箱放入信件，满了会提示。请确认交互手感。" }],
  ["L-105", "信件 NBT 结构", "failed", "postman", { parent: "L-102", agent: "claude", owner: "alice-dev", type: "infra", summary: "构建失败：LetterData 序列化与旧存档不兼容，需要决定是否做迁移。" }],
  ["L-106", "果酱罐粒子微调", "review", "jam-jar", { agent: "neon", owner: "carol-dev", requestedBy: "user", type: "texture", priority: "P2", previews: 2, summary: "按你的要求把粒子颜色调暗、数量减半，附前后对比图。" }],
  ["L-107", "种子袋界面布局 3 套方案", "review", "seed-pouch", { agent: "codex", owner: "carol-dev", requestedBy: "user", type: "feature", priority: "P0", previews: 3, summary: "做了 3 套 GUI 布局，截图见预览，请选一套。" }],
  ["L-108", "稻草人驱鸟范围平衡", "todo", "scarecrow", { agent: "astra", owner: "carol-dev", type: "balance", priority: "P2", summary: "等驱鸟 AI 合入后再调范围。" }],
  ["L-109", "CI 缓存加速", "doing", "ci", { agent: "astra", owner: "bob-dev", type: "infra", priority: "P3", branch: "bob-dev/ci/cache", summary: "Gradle 缓存命中率 40% → 85%。" }],
  ["L-110", "铜灯笼氧化贴图", "failed", "copper-lantern", { agent: "neon", owner: "alice-dev", type: "texture", priority: "P2", previews: 1, summary: "生成的四阶段氧化贴图与原版色板冲突，已停止。" }],
  ["L-111", "整理贴图命名规范", "doing", "_ai", { agent: "neon", owner: "alice-dev", type: "infra", summary: "统一成 snake_case，生成改名清单待确认。" }],
  ["L-112", "检查未使用的语言键", "done", "_ai", { agent: "claude", owner: "bob-dev", type: "copy", summary: "删除了 14 个未使用的键。" }],
  ["L-113", "依赖升级调研", "todo", "_ai", { agent: null, owner: "alice-dev", requestedBy: "user", type: "infra", summary: "你交代：看看 NeoForge 新版本有什么不兼容。" }],
  ["L-114", "动力输出数值复核", "doing", "windmill", { attach: "windmill/power", agent: "astra", owner: "bob-dev", type: "balance", summary: "复核不同风速下的输出曲线。" }],
  ["L-115", "背包界面草图", "review", "seed-pouch", { attach: "seed-pouch/gui", agent: "codex", owner: "carol-dev", type: "feature", previews: 1, summary: "按需求做了第一版草图。" }],
  ["L-116", "风车音效候选", "done", "windmill", { agent: "claude", owner: "bob-dev", type: "audio", summary: "给出 3 个候选音效，已选第 2 个。" }],
  ["L-117", "邮差模型 UV 修正", "doing", "postman", { agent: "opus", owner: "alice-dev", type: "model", previews: 1, summary: "修正帽檐 UV 拉伸。" }],
  ["L-118", "风向标原型", "doing", "weathervane", { agent: "codex", owner: "bob-dev", type: "feature", priority: "P2", summary: "两个子项：方块与渲染。" }],
  ["L-119", "风向标方块", "todo", "weathervane", { parent: "L-118", agent: "codex", owner: "bob-dev", type: "feature" }],
  ["L-120", "风向随天气转动", "doing", "weathervane", { parent: "L-118", agent: "codex", owner: "bob-dev", type: "gameplay" }],
  ["L-121", "稻草人受击动画", "failed", "scarecrow", { agent: "opus", owner: "carol-dev", type: "model", summary: "动画关键帧导出失败：骨骼名不一致。" }],
  ["L-122", "果酱罐配方测试", "done", "jam-jar", { agent: "astra", owner: "carol-dev", type: "balance", summary: "配方在生存模式下可用。" }],
  ["L-123", "CI 日志归档", "review", "ci", { agent: "astra", owner: "bob-dev", type: "infra", summary: "构建日志保留 14 天并按分支归档。" }],
  ["L-124", "种子袋音效", "todo", "seed-pouch", { agent: null, owner: "carol-dev", requestedBy: "user", type: "audio", priority: "P3", summary: "你交代：打开/关闭种子袋时加一个轻微的布料声。" }],
  ["L-125", "全局性能采样", "doing", "_ai", { agent: "claude", owner: null, type: "optimize", summary: "采样 10 分钟服务端 tick，找热点。" }],
  ["L-126", "翻译校对", "review", "_ai", { agent: "neon", owner: "alice-dev", requestedBy: "user", type: "copy", summary: "你交代的中文翻译校对已完成，改了 23 处。" }],
];
const FLOW = { todo: ["todo"], doing: ["todo", "doing"], review: ["todo", "doing", "review"], done: ["todo", "doing", "review", "done"], failed: ["todo", "doing", "failed"] };

export function createMockLocal({ nowIso }) {
  const now = Date.now();
  const items = RAW.map(([id, title, status, module, x], i) => {
    const steps = FLOW[status], age = 30 + i * 37;
    const history = steps.map((st, k) => ({ ts: ago(now, age - k * Math.floor(age / steps.length)), status: st, summary: k === steps.length - 1 ? x.summary || null : null, agent: x.agent || null, by: null }));
    return { id, title, status, lane: x.lane || null, agent: x.agent || null, owner: x.owner || null, requestedBy: x.requestedBy || "pm", source: "agent",
      branch: x.branch || null, worktree: x.worktree || null, summary: x.summary || "", previews: x.previews || 0, links: x.links || [], parent: x.parent || null, children: [],
      module, attachTo: x.attach || null, priority: x.priority || null, type: x.type || null, issue: null, updatedAt: history[history.length - 1].ts, history };
  });
  for (const it of items) if (it.parent) { const p = items.find((y) => y.id === it.parent); if (p) p.children.push(it.id); }
  const local = { enabled: true, statusDir: "D:/work/_pm/status", badLines: 0, updatedAt: nowIso(), items,
    decisions: [
      { id: "D-1", question: "信件存档格式变了，要不要做旧存档迁移？", options: ["做迁移（多 1 天）", "不迁移，测试服清档", "先保留旧字段"], recommended: "做迁移（多 1 天）", link: "https://example.com/demo/decisions/1" },
      { id: "D-2", question: "种子袋界面选哪套布局？", options: ["方案 A：上下分栏", "方案 B：左右分栏", "方案 C：标签页"], recommended: "方案 B：左右分栏", link: null },
      { id: "D-3", question: "风车音效用哪个？", options: ["候选 1", "候选 2", "候选 3"], recommended: null, link: null }],
    lanes: { "风车": { agents: ["codex", "astra"] }, "邮差": { agents: ["opus", "claude"] } } };
  const update = { kind: "git", status: "available", current: "1a2b3c4", latest: "9f8e7d6", behind: 4, skipped: false, checkedAt: nowIso(),
    changes: ["需求树显示 AI 工作", "分支视图支持本地分支", "材质来源可切换", "修复更新检查在代理下超时"] };
  const health = { ok: true, version: "demo", instance: Math.random().toString(36).slice(2, 10) };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const find = (id) => local.items.find((x) => x.id === id);
  const push = (it, status, summary, by = "alice-dev") => { it.status = status; if (summary) it.summary = summary; it.updatedAt = nowIso(); it.history.push({ ts: it.updatedAt, status, summary: summary || null, agent: null, by }); local.updatedAt = it.updatedAt; };
  return {
    local: () => clone(local), update: () => clone(update), health: () => ({ ...health }),
    previewUrl: (id, i) => { const n = Number(String(id).replace(/\D/g, "")) || 0; return PNG[(n + Number(i)) % PNG.length]; },
    /** GET handler; returns undefined for paths it doesn't own. */
    get(path) {
      if (path === "/api/local") return clone(local);
      if (path === "/api/update") return clone(update);
      if (path === "/api/health") return { ...health };
      return undefined;
    },
    /** POST handlers: fn(body) -> {ok, message} (wrapped by mock.js runOp). `addIssue(moduleId, it)` creates the requirement. */
    posts: (addIssue) => ({
      "/api/local/approve": (b) => { const it = find(b.id); if (!it || it.status !== "review") return { ok: false, message: "只能确认待人工确认的项" }; push(it, "done", null); return { ok: true, message: `已确认完成：${it.title}` }; },
      "/api/local/reject": (b) => { const it = find(b.id); if (!it || it.status !== "review") return { ok: false, message: "只能退回待人工确认的项" }; if (!String(b.reason || "").trim()) return { ok: false, message: "请填写理由" }; push(it, "doing", "退回：" + b.reason.trim()); return { ok: true, message: `已退回：${it.title}` }; },
      "/api/local/publish": (b) => {
        const it = find(b.id); if (!it) return { ok: false, message: "找不到该项" };
        if (!b.moduleId || b.moduleId === "_ai") return { ok: false, message: "请选择一个真实的模块" };
        const n = addIssue(b.moduleId, it); if (!n) return { ok: false, message: "找不到模块" };
        it.issue = n; it.attachTo = `${b.moduleId}/issue-${n}`; it.module = b.moduleId; local.updatedAt = nowIso();
        return { ok: true, message: `已发布为需求 #${n}` };
      },
      "/api/update/check": () => { update.checkedAt = nowIso(); return { ok: true, message: "已检查更新：有 4 个更新" }; },
      "/api/update/skip": (b) => { update.skipped = true; update.skippedSha = b.sha || update.latest; return { ok: true, message: "已跳过此版本" }; },
      "/api/update/apply": () => { update.status = "applying"; return { ok: true, message: "正在升级，控制台将重启" }; },
    }),
    /** Simulated restart: a new instance answers /api/health after `ms`. */
    restartLater(ms = 2500) { setTimeout(() => { health.instance = Math.random().toString(36).slice(2, 10); }, ms); },
    /** A little live movement so SSE `local` is visible in the demo. */
    tick() { const it = find("L-109"); if (it && it.status === "doing") { push(it, "review", "缓存命中率 85%，请确认。", null); return true; } const f = find("L-101"); if (f && f.status === "doing") { f.summary = "参数已调好，等待截图。"; f.updatedAt = nowIso(); local.updatedAt = f.updatedAt; return true; } return false; },
  };
}

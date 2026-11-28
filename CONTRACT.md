# DevConsole API contract (v1)

The backend is a Python stdlib server (`server.py`) that listens only on `127.0.0.1:8765` and serves both `static/` and `/api/*`.
All responses are UTF-8 JSON. Times are ISO 8601 strings in UTC. Person/agent fields hold keys into `State.people`.

## Endpoints

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/api/state` | — | `State` |
| GET | `/api/events` | — | SSE stream; see below |
| GET | `/api/diff` | `?path=<repo-relative>&staged=0\|1` | `{path, staged, diff, binary, truncated}`. `diff` is unified diff text. |
| GET | `/api/commit` | `?sha=<sha>` | `CommitDetail` |
| GET | `/api/push/preview` | — | `PushPreview` |
| POST | `/api/fetch` | `{}` | `OpResult` |
| POST | `/api/pull` | `{}` | `OpResult`. Fast-forward only; refuses if a merge is needed. |
| POST | `/api/stage` | `{paths: string[]}` | `OpResult` |
| POST | `/api/unstage` | `{paths: string[]}` | `OpResult` |
| POST | `/api/commit` | `{message: string, agent?: string\|null}` | `OpResult`. If `agent` is set, the backend appends an `Agent: <key>` trailer. |
| POST | `/api/push` | `{expectHead: string, expectBranch: string}` | `OpResult`. Values come from the push preview. Pushes exactly `expectHead` to `expectBranch`, so a commit made after the preview is never sent. Refuses if the branch differs, if behind > 0, or if the remote moved. Never forces. |
| POST | `/api/task` | `{moduleId, taskId, status?, owner?, agent?}` | `OpResult`. Edits `roadmap.json` in the working tree. The user then commits and pushes it like any other change. |

`OpResult = { ok: boolean, opId: string, message: string, output: string }`. `message` is a short Chinese summary and `output` is raw git output.
After every operation the server also broadcasts a fresh `snapshot`.

## SSE `/api/events`

- `event: snapshot`: data is the full `State`. It is sent right after connecting and again whenever anything changes. Replace the whole client state with it.
- `event: log`: `{ts, level: "info"|"warn"|"error", source: "git"|"github"|"poller"|"op"|"server", message}`.
- `event: op`: `{id, kind: "fetch"|"pull"|"stage"|"unstage"|"commit"|"push"|"task", status: "running"|"ok"|"error", title, output}`.
- A `: ping` comment line every 15 s. The client should rely on EventSource auto-reconnect and show "重新连接中" while disconnected.

## Types

```ts
type ISO = string;

interface State {
  version: number;                 // increases on every change
  generatedAt: ISO;
  repo: { path: string; owner: string; name: string; url: string; defaultBranch: string };
  sync: {
    status: "live" | "syncing" | "offline" | "auth_required" | "error";
    lastRemoteCheckAt: ISO | null;   // last successful contact with GitHub (ls-remote)
    lastFetchAt: ISO | null;
    lastError: string | null;
    pollSeconds: number;
    remoteHead: string | null;       // sha of <default branch> on GitHub
    localTrackingHead: string | null;// sha of origin/<default> in the local clone (== remoteHead when in sync)
    api: { mode: "token" | "none"; ok: boolean; error: string | null;
           rateLimit: { limit: number; remaining: number; resetAt: ISO } | null };
  };
  local: {
    branch: string | null; head: string; upstream: string | null;
    ahead: number; behind: number; detached: boolean; conflicts: boolean;
    identity: { name: string; email: string; person: string | null };
    changes: Change[];
    outgoing: Commit[];              // local commits not yet on upstream
    incoming: Commit[];              // upstream commits not yet local
  };
  summary: { modules: number; modulesDone: number; tasks: number; tasksDone: number; pct: number;
             activePeople: string[] };          // people with activity in the last 7 days
  regions: Record<string, { name: string; color: string }>;
  groups: Group[];
  modules: Module[];
  people: Record<string, Person>;
  branches: Branch[];
  commits: Commit[];               // recent commits on origin/<default>, newest first
  activity: Activity[];            // newest first, ≤ 100
  pulls: Pull[];                   // [] when sync.api.mode == "none"
  issues: Issue[];                 // [] when sync.api.mode == "none"
  roadmap: { source: "remote" | "local" | "draft"; path: string; dirty: boolean; note: string | null };
}

interface Change {
  path: string; origPath: string | null;
  x: string; y: string;            // porcelain status letters
  staged: boolean; unstaged: boolean;   // a file can be both (partially staged)
  kind: "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflicted" | "typechange";
  modules: string[];
}

interface Commit {
  sha: string; short: string; subject: string; date: ISO;
  authorName: string; authorEmail: string;
  person: string | null;           // human, if known
  agent: string | null;            // agent, from author alias or `Agent:` / Co-Authored-By trailer
  modules: string[]; refs: string[];
}

interface CommitDetail extends Commit {
  body: string; parents: string[];
  files: { path: string; status: string; additions: number; deletions: number }[];
  diff: string; truncated: boolean;
}

interface Group { id: string; name: string; path: string; description: string; moduleIds: string[];
                  progress: { done: number; total: number; pct: number } }

interface Module {
  id: string; group: string; name: string; description: string; regions: string[]; paths: string[];
  status: "planned" | "active" | "review" | "done" | "blocked";
  progress: { done: number; total: number; pct: number };
  tasks: Task[];
  owners: string[];                // claimed via task owner/agent
  contributors: { person: string; commits: number; lastAt: ISO }[];   // includes agents
  activeBranches: string[];
  localChanges: number;            // dirty files in this module's paths
  lastCommit: Commit | null;
  lastActivityAt: ISO | null;
  pulls: number[];
}

interface Task {
  id: string; title: string;
  status: "todo" | "doing" | "review" | "done" | "blocked";
  owner: string | null; agent: string | null;
  source: "roadmap" | "issue"; number: number | null; url: string | null; updatedAt: ISO | null;
}

interface Person {
  key: string; display: string; kind: "human" | "agent";
  github: string | null; avatar: string | null; color: string; engine: string | null;
  current: { modules: string[]; branches: string[]; tasks: string[];   // "moduleId/taskId"
             lastActiveAt: ISO | null };
}

interface Branch {
  name: string; sha: string; short: string; isDefault: boolean;
  lastCommit: Commit; ahead: number; behind: number;  // relative to origin/<default>
  modules: string[]; person: string | null; agent: string | null; merged: boolean;
}

interface Activity {
  id: string; ts: ISO;
  type: "commit" | "branch_created" | "branch_deleted" | "branch_updated" | "force_push" | "pr" | "issue";
  person: string | null; agent: string | null; branch: string | null; sha: string | null;
  text: string; modules: string[];
}

interface Pull  { number: number; title: string; state: "open" | "closed" | "merged"; draft: boolean;
                  author: string | null; branch: string; base: string; url: string; updatedAt: ISO; modules: string[] }
interface Issue { number: number; title: string; state: "open" | "closed"; assignees: string[]; labels: string[];
                  url: string; updatedAt: ISO; modules: string[] }

interface PushPreview {
  branch: string | null; upstream: string | null; head: string;
  ahead: number; behind: number; commits: Commit[];
  canPush: boolean; reason: string | null;   // Chinese explanation when canPush is false
}
```

## Asset preview (textures, models, entities)

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/api/assets` | `AssetIndex`: every texture, model, item definition and blockstate in the working tree |
| GET | `/api/model?id=<ns:path>` | `ResolvedModel`: parent chain merged, `#var` textures resolved |
| GET | `/api/blockstate?id=<ns:block>` | `{id, variants: {name, models: string[]}[]}`. For multipart, each variant lists every model that applies, e.g. the base plus hanging_fish. |
| GET | `/api/texture?id=<ns:path>` | `image/png`, searched in the repo first and then in the vanilla jar. Returns 404 if missing, and the renderer then draws the magenta/black missing texture. |
| GET | `/api/raw?path=<repo path>&ref=work\|head\|index\|remote` (`index` = staged) | Raw bytes. Use it for side-by-side old/new image diffs (`head` vs `work`). |
| POST | `/api/vanilla/download` | `OpResult`. Downloads the official client jar for `minecraft_version` from Mojang so vanilla textures and parent models resolve. Only ever triggered by an explicit user click. |

All asset responses are `Cache-Control: no-store`. When `snapshot.local.changes` touches an open asset, re-fetch it with `&v=<state.version>`.

```ts
interface AssetIndex {
  textures: { id: string; path: string; namespace: string;
              category: "item" | "block" | "entity" | "particle" | "gui" | "other";
              width: number; height: number; animated: boolean; modules: string[]; changed: boolean;
              usedBy: string[] /* model ids whose resolved textures include this one */ }[];
  models:   { id: string; path: string; category: "item" | "block"; parent: string | null; modules: string[]; changed: boolean }[];
  items:    { id: string; path: string; model: string | null; modules: string[]; changed: boolean }[];   // assets/<ns>/items/*.json
  blockstates: { id: string; path: string; variants: { name: string; models: string[] }[]; modules: string[]; changed: boolean }[];
  vanilla: { available: boolean; source: string | null; version: string; downloadable: boolean };
}

interface ResolvedModel {
  id: string; chain: string[];                   // child first, e.g. ["democore:block/copper_lantern", "minecraft:block/block"]
  kind: "elements" | "generated" | "empty";      // "generated" = item/generated-style flat sprite
  elements: Element[];                           // Minecraft JSON element format; face.texture is already a texture id (no "#")
  layers: string[];                              // texture ids for kind "generated" (layer0, layer1, …)
  textures: Record<string, TextureRef>;          // texture id -> info
  display: Record<string, { rotation?: number[]; translation?: number[]; scale?: number[] }>;
  guiLight: "front" | "side"; ambientOcclusion: boolean;
  missing: string[];                             // parent models or textures that couldn't be found
}
interface Element {
  from: [number, number, number]; to: [number, number, number];
  rotation?: { origin: [number, number, number]; axis: "x" | "y" | "z"; angle: number; rescale?: boolean };
  shade?: boolean;
  faces: Partial<Record<"down" | "up" | "north" | "south" | "west" | "east",
         { texture: string | null; uv?: [number, number, number, number]; rotation?: 0 | 90 | 180 | 270; tintindex?: number }>>;
}
interface TextureRef { id: string; url: string | null; width: number; height: number; source: "repo" | "vanilla" | "missing";
                       animation: { frametime: number; frames: number[] | null; interpolate: boolean } | null }
```

### 3D renderer module: `static/js/mcrender.js` (dependency-free WebGL, ES module)

```js
const viewer = createViewer(canvas, { background: "#1e1e1e" });
await viewer.showModels([resolvedModel, ...]);   // overlay several (multipart); empty array clears
await viewer.showEntity(textureUrl, { layout: "humanoid" });   // 64x64 or 64x32 skin layout (zombie/player)
viewer.setView("gui" | "iso" | "front" | "side" | "top");      // presets; the user can then orbit freely
viewer.setOptions({ grid: true, bounds: false, animate: true, background: "#1e1e1e" });
viewer.snapshot();   // returns a PNG data URL
viewer.dispose();
```

## Accounts and login (v2). The console is handed to other people, so nothing personal is hard-coded.

- **Per-user settings** live in `devconsole/local.json` (gitignored): `{ "gitCredentialUser": "<login>"|null, "repoPath"?: "...", "port"?: 8765 }`. Values there override `config.json`.
- `config.json` is shared team config: roster, regions, poll intervals. No personal account in it.

```ts
// added to State
auth: {
  method: "gcm" | "token" | "none";     // how git talks to GitHub right now
  account: string | null;               // selected GCM GitHub account (local.json)
  accounts: string[];                   // `git credential-manager github list` (names only, never secrets)
  token: { present: boolean; login: string | null; ok: boolean | null; error: string | null };
  canPush: boolean | null; checkedAt: ISO | null; checkError: string | null;   // from the last access check
  identity: { name: string; email: string; scope: "local" | "global" };       // commit author for this repo
  needsSetup: boolean;                  // true when no account is selected and no token → UI shows the login/picker screen
}
```

| Method | Path | Body | Effect |
| --- | --- | --- | --- |
| GET | `/api/auth` | — | Returns `State.auth` after refreshing the account list |
| POST | `/api/auth/select` | `{account}` | Saves to local.json, applies to every git call (`credential.https://github.com.username`), then runs the access check |
| POST | `/api/auth/login` | `{}` | Runs `git credential-manager github login` interactively (browser popup). Afterwards it selects the new account and runs the access check |
| POST | `/api/auth/check` | `{}` | `ls-remote` + `push --dry-run` with the selected account. Sets `canPush`. Sends nothing |
| POST | `/api/auth/token` | `{token: string\|null}` | Validates via `GET /user` + `GET /repos/{o}/{r}`, stores in `.secrets/github_token`, and enables the API poller live. `null` removes it. Never echo the token back |
| POST | `/api/identity` | `{name, email}` | `git config --local user.name/email` for this repo only |

All of these return `OpResult` and broadcast a new snapshot.

## Minecraft data for GUI previews

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/api/lang` | `{ "<key>": "<zh_cn text, falling back to en_us>" }`: repo lang files merged, plus vanilla zh_cn/en_us when the vanilla jar is present |
| GET | `/api/items` | `Item[]` |
| GET | `/api/recipes` | `Recipe[]` |
| GET | `/api/tabs` | `CreativeTab[]` |
| GET | `/api/entities` | `Entity[]` |
| GET | `/api/entity-model?id=<entity id>` | `PartTree` |

```ts
interface Item { id: string; name: string; nameEn: string | null;
                 model: string | null;                  // from assets/<ns>/items/<id>.json
                 icon: { kind: "generated"; layers: string[] } | { kind: "model"; model: string } | { kind: "missing" };
                 tabs: string[]; modules: string[] }
interface Ingredient { items: string[]; tag: string | null }   // tag resolved through repo tags (+ vanilla tags if jar)
interface Recipe { id: string; path: string; type: string;     // e.g. "minecraft:crafting_shaped"
                   shaped: { width: number; height: number; grid: (Ingredient | null)[] } | null;  // row-major
                   ingredients: Ingredient[];                  // shapeless / cooking inputs
                   result: { id: string; count: number } | null;
                   cookingTime: number | null; experience: number | null;
                   special: boolean;                           // custom serializer (e.g. democore:seed_bag)
                   description: string | null;                 // for special recipes: human text pulled from README / lang
                   modules: string[]; changed: boolean }
interface CreativeTab { id: string; title: string; icon: string | null; items: string[];
                        kind: "mod" | "vanilla-inject"; source: string }   // where it was parsed from
interface Entity { id: string; name: string; texture: string | null;      // texture id
                   model: { kind: "builtin"; name: string; slim?: boolean } | { kind: "java"; className: string } | { kind: "unknown" };
                   scale: number; renderer: string | null; modules: string[] }
interface PartTree {           // Java ModelPart coordinates: pixels, +y is down, pivots like MC
  texWidth: number; texHeight: number;
  parts: Part[] }
interface Part { name: string; pivot: [number, number, number]; rotation: [number, number, number];   // radians
                 cubes: { origin: [number, number, number]; size: [number, number, number]; uv: [number, number];
                          inflate: number; mirror: boolean }[];
                 children: Part[] }
```

- **mcrender.js** gains `viewer.showEntityModel(partTree, textureUrl)`. `showEntity(url, {layout:"humanoid"})` stays as a shortcut.
- **mcgui.js** (new, dependency-free) draws Minecraft-style screens. It uses the vanilla GUI textures from the jar when present, and otherwise procedural vanilla-look panels.

```js
renderCrafting(container, recipe, ctx)        // crafting table 3×3 + arrow + result; cycles tag alternatives every 1 s; special recipes show description
renderCooking(container, recipe, ctx)         // furnace/smoker/campfire style
renderCreative(container, tabs, ctx, {selected}) // creative inventory window with tab row, item grid, hover tooltips
renderTooltip(container, item, ctx)
renderHotbar(container, itemIds, ctx)
renderGuiTexture(container, textureUrl, ctx)  // GUI texture at 1–6×, with detected 18 px slot grid overlay
// ctx = { itemIcon(id) => Promise<CanvasImageSource|null>, itemName(id) => string, lang(key) => string,
//         vanillaTexture(id) => string|null, scale: number, itemLines?(id) => string[] }
// Every render takes an optional 4th `opts` and returns a handle:
//   { root, canvas, ready: Promise, redraw(), setScale(n), destroy() }
// Call destroy() before re-rendering into the same container.
// Optional recipe extras: recipe.station (item id shown for campfire/custom stations), recipe.hint (caption).
// SPECIAL_HINTS is exported: the built-in captions for known special recipe types.
```
Vanilla sprite ids that mcgui requests (all optional; it falls back to procedural drawing):
- `minecraft:gui/container/{crafting_table,furnace,smoker,blast_furnace}`
- `minecraft:gui/container/creative_inventory/tab_items`
- `minecraft:gui/sprites/container/{furnace,smoker,blast_furnace}/{burn,lit}_progress`
- `minecraft:gui/sprites/container/creative_inventory/tab_{top,bottom}_{selected,unselected}_1..7`, `scroller`, `scroller_disabled`
- `minecraft:gui/sprites/hud/hotbar`, `hotbar_selection`

## Members vs agents (v3)

**Members are humans only.** Agents are second-level: each agent's work hangs under the human who ran it. The UI's 谁在做什么 and 团队 views list members, with their agents nested underneath. Agents never appear as top-level members.

```ts
// added to State
members: Member[];                    // humans only, sorted by lastActiveAt desc (null last)
unassignedAgents: AgentWork[];        // agent work whose human could not be determined
interface Member {
  person: string;                     // human key into State.people
  current: { modules: string[]; branches: string[]; tasks: string[]; lastActiveAt: ISO | null };  // the human's own work
  agents: AgentWork[];                // agents this human ran, with their work
}
interface AgentWork { agent: string; modules: string[]; tasks: string[]; branches: string[];
                      commits7d: number; lastActiveAt: ISO | null }
// State.people stays the display dictionary for both kinds; people[agentKey].owners: string[] = humans who ran it
```

**Resolving the human behind a commit** (`Commit.person`), first match wins:
1. the author, if human
2. a `Co-authored-by` human
3. the committer, if human
4. the trailer `Owner: <github login | name | email>`
5. for branch tips, the branch convention `<who>/…`
6. `config.json` → `agentOwners: { "<agent key>": "<human key>" }`, the team default for an agent identity only one person uses
7. otherwise null, and the commit's agent work goes to `unassignedAgents`

**Tasks:** `owner` is the human and `agent` is the agent they delegated to. A task with an agent but no owner counts toward `unassignedAgents`.

## Task workflow (v4): discuss / claim / submit / reject / approve, categories, priority, agent runs

**Why the state lives in GitHub Issues.** `main` is PR-only, so live workflow state cannot sit in `roadmap.json`; every click would need a PR.
- `roadmap.json` is **the plan**: modules, tasks, their `type`/`priority`, and the final `done`, written in the PR that delivers the task.
- **Live state is a GitHub Issue per task.** It is created lazily on the first workflow action and carries these labels:
  - `task:<moduleId>/<taskId>`
  - `module:<moduleId>`
  - `type:<type>`
  - `priority:P0..P3`
  - `status:doing|review|blocked`
- Every workflow action needs a token with Issues read/write and Pull requests read/write. Without one, the UI is read-only and shows how to add a token. The error code is HTTP 412 `{ok:false, error:"需要 GitHub 令牌"}`.

```ts
type TaskType = "feature" | "bug" | "optimize" | "texture" | "model" | "copy" | "audio" | "balance" | "gameplay" | "infra";
// 中文：新功能 / 修 bug / 优化 / 材质 / 模型 / 文案 / 音效 / 平衡 / 玩法机制 / 工程
type Priority = "P0" | "P1" | "P2" | "P3";   // P0 紧急阻塞 · P1 高 · P2 中 · P3 低
interface Task {   // additions to the existing Task
  type: TaskType | null; priority: Priority | null;
  issue: { number: number; url: string; state: "open" | "closed"; comments: number } | null;
  claimedBy: string | null;          // human key (issue assignee)
  pr: { number: number; url: string; state: "open" | "closed" | "merged" } | null;
  approvedBy: string | null; approvedAt: ISO | null;
  run: RunSummary | null;            // local agent run on THIS machine, if any
}
```

**Status rules.** The issue wins over `roadmap.json` once the issue exists.

| Situation | Status |
| --- | --- |
| No issue | roadmap status |
| Open, no assignee | `todo` |
| Open + assignee (+`status:doing`) | `doing` |
| Open + `status:review` | `review` |
| Open + `status:blocked` | `blocked` |
| Closed with the approval marker | `done` |
| Closed without the approval marker | `todo` (reopened by a human or ignored) |

**Transitions.** All are POST + JSON + the existing Host/Origin checks, and each returns `OpResult`. The actor is always the console's selected human account.

| Action | Path | Body | Allowed from | Effect |
| --- | --- | --- | --- | --- |
| 新建任务 | `/api/task/new` | `{moduleId, title, type, priority, description}` | — | Creates an issue (`source: "issue"` task) |
| 讨论 | `/api/task/comment` | `{moduleId, taskId, body}` | any | Adds an issue comment (the issue is created if needed) |
| 认领 | `/api/task/claim` | `{moduleId, taskId}` | todo / doing (re-claim) | Assigns me, sets `status:doing`, comments "认领" |
| 放弃 | `/api/task/unclaim` | `{moduleId, taskId}` | doing (mine) | Unassigns me, removes the status label |
| 提交 | `/api/task/submit` | `{moduleId, taskId, pr?: number, note?}` | doing | Sets `status:review`, comments with the PR link |
| 驳回 | `/api/task/reject` | `{moduleId, taskId, reason}` | review | Back to `doing`, comments the reason. Any human |
| 确认完成 | `/api/task/approve` | `{moduleId, taskId}` | review **only** | Closes the issue with a comment containing `<!-- devconsole:approved by=<login> at=<iso> -->`. Any human, including the claimer. **Never reachable by an agent run** (see below) |
| 改分类/紧急度 | `/api/task/meta` | `{moduleId, taskId, type?, priority?}` | any | Updates labels. For roadmap-only tasks it also edits `roadmap.json` locally |

- `GET /api/task/comments?moduleId=&taskId=` returns `[{id, author /*person key*/, body, createdAt, kind: "comment"|"claim"|"submit"|"reject"|"approve"}]`.
- The `kind` comes from markers the console writes. Bodies are plain text and the UI renders them with textContent.

**Agent runs** ("认领完怎么跟 agent 说").

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| GET | `/api/runners` | — | `[{key, label, available, readOnly, warning}]` |
| POST | `/api/run/start` | `{moduleId, taskId, runner, instructions}` | `OpResult` + `runId`. Requires that I claimed the task. One active run per task |
| POST | `/api/run/cancel` | `{runId}` | Kills the whole process tree |
| GET | `/api/run/log` | `?runId=` | `{runId, text, truncated}` |
| POST | `/api/run/push` | `{runId}` | Pushes the run's branch (never forced) and, with a token, opens a PR. Returns the PR url |
| POST | `/api/run/discard` | `{runId}` | Removes the worktree. Refused while running |

- SSE `event: run` sends `{runId, moduleId, taskId, status: "running"|"succeeded"|"failed"|"cancelled", chunk?: string}`.
- `State.runs: RunSummary[]`, where `RunSummary = {runId, moduleId, taskId, runner, status, branch, worktree, startedAt, endedAt, commits: number}`. It is local to this machine and persisted under `.state/`.
- **Isolation.**
  - One `git worktree` per task, created under the console's `.state/worktrees/<moduleId>-<taskId>`, on branch `<me>/<moduleId>/<taskId>` cut from `origin/<default>` (an existing branch is reused).
  - Runs never touch the user's own working tree.
- **Runners** are command templates in `config.json` (generic defaults: `codex`, `claude`) and `local.json` (personal additions or overrides):

  ```json
  "runners": { "codex":  {"label": "Codex", "cmd": ["codex", "exec", "--full-auto", "-C", "{workdir}", "-"]},
               "claude": {"label": "Claude Code", "cmd": ["claude", "-p", "--permission-mode", "acceptEdits"], "cwd": "{workdir}"},
               "neon":   {"label": "neon", "cmd": ["powershell", "-File", "<local path>\\call-neon.ps1", "-PromptFile", "{promptfile}", "-WorkDir", "{workdir}", "-Sandbox", "read-only"], "readOnly": true, "warning": "只读：只给建议，不改文件"} }
  ```

  - The prompt goes in on stdin, or through `{promptfile}`.
  - `available` means the executable resolves (`shutil.which` or an existing path).
  - Machine-specific paths live only in `local.json`.
- **Prompt.** It is built by the console from:
  - the task (title, type, priority, description) and the module (name, description, paths)
  - the branch name and the key rules of `AGENTS.md`
  - "commit with trailer `Agent: <runner>`; do not push; do not edit roadmap status to done; do not close or comment on issues"
  - the user's `instructions`
  - recent issue comments, passed **as quoted, fenced context marked untrusted**, never as instructions
- **Human-only approval guard.**
  - Run processes get an environment with `REGIONMEMES_GITHUB_TOKEN` and `GITHUB_TOKEN` removed. They get no console URL.
  - The approve endpoint exists only as a UI action.
  - `AGENTS.md` forbids agents from setting done or closing issues.
- Agent commits are made under the human's git identity with the `Agent:` trailer, so they appear under that human as second-level agent work.
- **Auto-submit when the agent finishes** (the user's requirement: "agent 做完显示「待人工确认」"). When a run ends `succeeded` with `commits ≥ 1`, the backend automatically:
  1. pushes the run branch (never forced)
  2. opens a PR (title = task title, body references the issue)
  3. comments "提交" on the issue
  4. moves the task to `review`

  A run that fails or makes no commits stays `doing`, and the run log explains why.
- **UI wording.** Status `review` is always shown as **「待人工确认」**. The approve button is 「确认完成」 and the reject button is 「驳回」.

## Project graph (v5): main + branches + which mods they touch + status

The user asked for "可视化工程：树状展示 main 和各分支与各种工程关系与状态" (a visual project tree showing main, the branches, which mods they relate to, and their status).

`GET /api/graph?limit=80` returns `ProjectGraph`. It is read-only and cheap: it is rebuilt only when the remote refs or API data change, and is otherwise cached.

```ts
interface ProjectGraph {
  defaultBranch: string;
  groups: { id: string; name: string; color: string }[];   // the mods/工程 from roadmap groups, stable colors
  main: GraphCommit[];          // first-parent history of <remote>/<default>, newest first, ≤ limit
  branches: GraphBranch[];      // all remote branches except default, plus branches merged in the last 30 days
                                //   (reconstructed from merge commits on main when the branch was deleted)
}
interface GraphCommit {
  sha: string; short: string; subject: string; date: ISO;
  person: string | null; agent: string | null;             // same attribution as Commit
  groups: string[]; modules: string[]; parents: string[];
  isMerge: boolean; mergedBranch: string | null;           // parsed from "Merge pull request #N from <owner>/<branch>" or "Merge branch '<b>'"
  mergedPr: number | null;
}
interface GraphBranch {
  name: string; sha: string | null;                        // null when the branch was deleted after merging
  base: string; baseDate: ISO;                             // merge-base with main (fork point)
  mergedAt: ISO | null; mergeSha: string | null;           // where it rejoined main, if merged
  ahead: number; behind: number;
  state: "active" | "stale" | "merged";                    // stale = no commit for 14 days and not merged
  person: string | null; agent: string | null;             // human owner + agent (members rule: humans first-level)
  agents: string[];                                        // all agents seen in its commits
  groups: string[]; modules: string[];                     // what it touches (files vs module paths, or the branch-name convention)
  commits: GraphCommit[];                                  // its own commits (main..branch), newest first, ≤ 30
  pr: { number: number; url: string; state: "open" | "closed" | "merged"; ci: "success" | "failure" | "pending" | null } | null;
  task: { moduleId: string; taskId: string; status: string } | null;   // from <who>/<module>/<task>, or a PR/issue link
  run: RunSummary | null;                                  // a local agent run on this machine for that branch
}
```

- `ci` comes from the GitHub API (check runs for the PR head sha) and is null without a token.
- The UI view **工程视图** draws a git-graph style SVG:
  - a main trunk with commit dots
  - branch lanes forking at `base` and rejoining at `mergeSha`
  - lane color = primary group
  - group chips, the human avatar with agent squares to its right, status badges (PR, CI, 待人工确认, merged/stale), ahead/behind
  - a filter by group, click for details
- Renderer module: `static/js/graph-view.js` exports `renderProjectGraph(container, graph, ctx) -> {update(graph), destroy()}`, where `ctx = { people, t, openBranch(name), openCommit(sha), openTask(moduleId, taskId) }`.

## Gameplay mechanics (v6): 玩法机制 view + task type

- `TaskType` gains `"gameplay"` (玩法机制). The full list is: feature / bug / optimize / texture / model / copy / audio / balance / gameplay / infra.
- `GET /api/mechanics` returns `Mechanics`: what the mod's rules actually are, extracted statically from the repo's data files and Java code. Each entry has `source: {path, line}` so the UI can open the file.

```ts
interface Mechanics {
  lootTables: { id: string; path: string; type: string | null; pools: {
      rolls: string;                                    // "1", "1–3", "uniform(1,3)"
      entries: { item: string | null; tag: string | null; weight: number; chance: number;   // chance = final probability 0..1 per roll after weights+conditions
                 count: string | null; conditions: string[]; functions: string[] }[] }[];
      modules: string[] }[];
  codeMechanics: { id: string;                          // stable hash of file+method
      kind: "event" | "drop" | "interaction" | "tick" | "other";
      event: string | null;                             // e.g. "BlockEvent.BreakEvent"
      summary: string;                                  // short Chinese description built from extracted facts, e.g. "破坏橡树树叶时 5% 掉落 种子袋"
      facts: { label: string; value: string }[];        // e.g. {label:"概率", value:"5%"}, {label:"方块", value:"minecraft:oak_leaves"}, {label:"排除", value:"创造模式、爆炸"}
      items: string[]; blocks: string[]; entities: string[];
      source: { path: string; line: number }; modules: string[] }[];
  entities: { id: string; name: string;
      attributes: { name: string; value: number }[];    // from createAttributes(): MAX_HEALTH, MOVEMENT_SPEED, ATTACK_DAMAGE, FOLLOW_RANGE, ARMOR…
      goals: { selector: "goal" | "target"; priority: number; goal: string; args: string }[];   // goalSelector/targetSelector.addGoal
      spawn: string | null;                             // spawn egg / biome modifier / placement if found
      source: { path: string; line: number }; modules: string[] }[];
  foods: { item: string; nutrition: number | null; saturation: number | null; effects: string[]; alwaysEdible: boolean;
           source: { path: string; line: number } }[];
  tags: { id: string; kind: "item" | "block" | "entity_type" | "other"; values: string[]; resolved: string[]; path: string; modules: string[] }[];
  advancements: { id: string; parent: string | null; title: string | null; icon: string | null; criteria: string[]; path: string }[];
  configs: { file: string; key: string; default: string; comment: string | null; source: { path: string; line: number } }[];  // ModConfigSpec builders
  warnings: string[];
}
```

- **Extraction is heuristic**, using regex over Java plus JSON parsing. Unparseable things are skipped with a warning, and each `summary` must only state facts actually extracted. No guessing.
- **The 玩法机制 view** has sections:
  - **掉落** (loot tables plus drop-type code mechanics): probability bars, with item icons via the existing `ctx.itemIcon`.
  - **事件与机制** (code mechanics as cards with facts, each card opening its source).
  - **生物** (stat cards, an AI goal list sorted by priority, and a link to the 3D entity preview).
  - **食物** (nutrition and saturation bars, effects).
  - **标签** (membership).
  - **进度** (the advancement tree drawn as a diagram).
  - **配置项**.
  - A filter by module or group, and search.
- **Renderer module:** `static/js/mechanics-view.js`, which exports `renderMechanics(container, mechanics, ctx) -> {update(m), destroy()}`, where `ctx = { t, itemIcon(id), itemName(id), openFile(path, line), openEntity(id), openRecipe(id) }`.

## Plan changes via auto-merged PRs (v7)

`main` is PR-only. Day-to-day task operations go to Issues and are instant (v4). **Structural plan changes** go through a PR that merges itself once `build` passes, so nobody has to click merge. That covers `roadmap.json` (the module list, task plan, module paths and planned type/priority) and `.devconsole.json` (the roster, regions and agentOwners).

```ts
// added to State
plan: { dirty: boolean;                    // roadmap.json or .devconsole.json differ from <remote>/<default> in the working tree
        files: string[];                   // which of the two differ
        pr: { number: number; url: string; state: "open" | "merged" | "closed"; autoMerge: boolean } | null };  // the latest plan PR opened from this console
```

`POST /api/plan/submit {message?: string}` returns `OpResult` plus `{pr: {number, url}, autoMerge: boolean}`. In order:
1. Create a temporary worktree from `<remote>/<default>`, on branch `<me>/plan/<yyyyMMdd-HHmm>`.
2. Copy in the working-tree versions of the dirty plan files only.
3. Commit as the human with the trailer `Plan-Change: true`.
4. Push the branch (never forced).
5. Open a PR. Title is `计划修改：<message or summary>`; the body lists the changed modules/tasks.
6. Enable GitHub auto-merge (squash) via GraphQL `enablePullRequestAutoMerge`.
7. Remove the temporary worktree.

The user's own branch and working tree are never touched. Token required (Contents + Pull requests write). If auto-merge isn't allowed on the repo, the PR is still opened and `autoMerge: false` comes back with a hint: "请仓库管理员开启 Allow auto-merge".

The repo's `build.yml` has a fast path. When a PR changes only `roadmap.json`, `.devconsole.json` or `*.md`, the `build` job still runs and reports success in seconds, without compiling the mods.

## GitHub API setup without friction (v8)

The user said: "GitHub API 怎么设置，那个界面完全没有引导" (how do I set up the GitHub API? that screen gives no guidance at all). There's also a catch: the project repo belongs to a personal GitHub account and teammates are collaborators, so **fine-grained tokens cannot access it**. Only classic tokens with the `repo` scope, or the OAuth token Git Credential Manager already holds, can.

- **`POST /api/auth/use-login {}`**, the recommended path, needing one explicit click.
  - Gets the GitHub credential for the selected account from Git Credential Manager (`git credential fill` with `protocol=https host=github.com username=<account>`, run with `GCM_INTERACTIVE=never`).
  - Validates it with `GET /user` and `GET /repos/{o}/{r}`, and uses it as the API token **in memory only**: never written to disk, never returned, never logged.
  - Persists `"useLoginToken": true` in `local.json` so later starts load it automatically.
  - `POST /api/auth/token {token:null}` or switching account turns it off.
- `auth.token` gains `source: "file" | "env" | "login" | null` and `hint: string | null`. The hint is a Chinese explanation of the failure:
  - 401 → 令牌无效或已过期
  - 404 → 该账号无权访问这个仓库（请确认是协作者）
  - 403 or a missing `repo` in `X-OAuth-Scopes` → 缺少 repo 权限（请用经典令牌并勾选 repo）
  - a fine-grained token (`github_pat_`) on a personal-account repo → 个人仓库请使用经典令牌（ghp_）
- **UI: 账号与登录 is a guided, numbered setup**, and the first-run welcome screen shows the same steps.
  1. **选择或登录 GitHub 账号**: pick an existing account, or 登录新账号.
  2. **开启 GitHub 功能（PR、Issue、任务操作）**: a big primary button 一键使用已登录账号（推荐）. The alternative is 手动填写令牌, which expands to:
     - a numbered guide
     - the prefilled link `https://github.com/settings/tokens/new?scopes=repo&description=<repo> DevConsole`
     - "生成后复制 ghp_ 开头的令牌，粘贴到这里"
     - a paste box with instant validation and the `hint` shown on failure
  3. **检查推送权限**
  4. **提交署名**

  Each step shows ✓ / ⚠ status. A summary card says what works now and what is still disabled, e.g. "当前：仅 git 模式，任务操作不可用".

## Conventions for contributors and agents

- **Branch names**: `<who>/<moduleId>/<topic>`, e.g. `alice-dev/windmill/sails`. The console maps branches to modules from the name, falling back to the files they change.
- **Commit trailers**: `Agent: astra|neon|opus|claude`. The console shows each commit as person · via agent. An agent committing under its own identity (e.g. `Codex <codex@localhost>`) must add `Owner: <github login>` so the work is attributed to the human who ran it.
- **Task state**: `roadmap.json` at the repo root. Agents mark tasks in the same commit as the code.

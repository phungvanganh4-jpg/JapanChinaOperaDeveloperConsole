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

## Task workflow (v4): discuss / claim / submit / reject / approve, categories, priority

The console reads modules and seed tasks from `roadmap.json`. Every task change goes directly to GitHub Issues. Before creating a seed task’s issue, look it up by `task:<moduleId>/<taskId>`. Create it with the seed title and description, the hidden marker `<!-- devconsole:task <moduleId>/<taskId> -->`, both task and module labels, and any seed type and priority labels.

The issue supplies the displayed title, description, type and priority. Task changes require the session secret and an Issues write token (HTTP 412 without a token).

```ts
type TaskType = "feature" | "bug" | "optimize" | "texture" | "model" | "copy" | "audio" | "balance" | "gameplay" | "infra";
// 中文：新功能 / 修 bug / 优化 / 材质 / 模型 / 文案 / 音效 / 平衡 / 玩法机制 / 工程
type Priority = "P0" | "P1" | "P2" | "P3";   // P0 紧急阻塞 · P1 高 · P2 中 · P3 低
interface Task {   // additions to the existing Task
  type: TaskType | null; priority: Priority | null;
  issue: { number: number; url: string; state: "open" | "closed"; comments: number } | null;
  planStatus: TaskStatus | null;     // seed status, including unclaimed planned work
  claimed: boolean;                 // issue has an assignee
  claimedBy: string | null;          // human key (issue assignee)
  pr: { number: number; url: string; state: "open" | "closed" | "merged" } | null;
  approvedBy: string | null; approvedAt: ISO | null;
}
```

**Status rules.** The issue determines status once it exists. A seed marked `doing` retains `planStatus: "doing"`. Its unassigned open issue reports `status: "todo"` and `claimed: false` for 「计划中·未认领」.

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
| 确认完成 | `/api/task/approve` | `{moduleId, taskId}` | review **only** | Closes the issue with a comment containing `<!-- devconsole:approved by=<login> at=<iso> -->`. Any human, including the claimer. |
| 改分类/紧急度 | `/api/task/meta` | `{moduleId, taskId, type?, priority?}` | any | Updates issue labels |

- `GET /api/task/comments?moduleId=&taskId=` returns `[{id, author /*person key*/, body, createdAt, kind: "comment"|"claim"|"submit"|"reject"|"approve"}]`.
- The `kind` comes from markers the console writes. Bodies are plain text and the UI renders them with textContent.
- `GET /api/task/brief?moduleId=&taskId=` returns `{text, rules}`. The Chinese brief contains the requirement, module and paths, branch, issue reference and fenced recent discussion. Without a token the issue URL is omitted. Commit rules are copied separately.
- An open or merged PR with head `<login>/<moduleId>/<taskId>` (optionally followed by `/…`) also fills `task.pr` when no issue reference links a PR.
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

## Agent activity must be real (v9)

The user said: "这个 agent 正在处理是什么鬼，实际上根本没有 agent 在工作" (what is this "agent is working" thing? no agent is actually working). The UI was treating roadmap task `agent` fields (assignments) as if agents were working.

`AgentWork` gains `state: "recent" | "assigned"`:

| state | Meaning | UI |
| --- | --- | --- |
| `recent` | Has commits with this agent in the last 48 h (`commits7d` stays as is; add `commits48h`) | Solid, labelled 最近活跃 |
| `assigned` | Only a task's `agent` field, with no recent commit | Hollow or outline, muted, labelled 已指派 |

- **Module agent squares count only `recent`.** An assigned-only agent shows at most as a hollow square, or not at all on compact cards.

## Editing, declining and deleting requirements (v10)

The user said: "编辑计划肯定需要，要可以编辑内容、编辑类别，或者干脆驳回删除。需求列表按 P0…P3 从高到低再按类别排列，驳回需求的折叠可以手动打开，删除则消失。" (Plan editing is definitely needed: edit the content, edit the category, or just decline or delete. The requirement list is sorted P0…P3 from high to low, then by category. Declined requirements are collapsed and can be opened manually; deleted ones disappear.)

**Naming.**
- The review-stage action stays `POST /api/task/reject`, but its UI label becomes **「退回修改」** (send back to the claimer).
- **「驳回需求」** now means the requirement itself is declined (won't do).

**TaskStatus** gains `"rejected"` (已驳回).

| Action | Path | Body | Effect |
| --- | --- | --- | --- |
| 编辑需求 | `/api/task/edit` | `{moduleId, taskId, title?, description?, type?, priority?}` | PATCH issue title, body and type/priority labels |
| 驳回需求 | `/api/task/decline` | `{moduleId, taskId, reason}` | Comment the reason, close it with `state_reason: not_planned`, add label `status:rejected`. Allowed from todo/doing (not from review or done) |
| 恢复需求 | `/api/task/restore` | `{moduleId, taskId}` | `rejected` → `todo`. Reopens the issue and removes the label |
| 删除需求 | `/api/task/delete` | `{moduleId, taskId}` | Allowed outside review. Closes the issue as not_planned with `devconsole:deleted`. The console hides tasks with that label |
| 撤销删除 | `/api/task/undelete` | `{moduleId, taskId}` | Reopens the issue, clears deleted and rejected labels, and restores doing if assigned or todo otherwise |

All actions require a session secret and an Issues write token (HTTP 412 without a token). Seed issues are created lazily.

**UI.**
- Sort order within every task list: priority P0 → P3 (no priority last), then type in the fixed order feature, bug, optimize, gameplay, texture, model, audio, copy, balance, infra, then title.
- Declined tasks sit in a collapsed 「已驳回（n）」 section that you can open by hand, and each row there has 恢复需求.
- Deleted tasks never appear.
- 编辑需求, 驳回需求 and 删除需求 live in the drawer's 「更多」 menu. 删除需求 needs a confirm dialog.

## Review data (v11)

All three GETs take `moduleId` and `taskId` and read locally available Git objects.

- `/api/review` returns `{branch, base, pr, commits, files, summary}`. The PR head branch takes precedence over `<claimer login>/<moduleId>/<taskId>`. The base is the merge base with the default branch. A deleted merged PR uses its merge commit’s first and second parents as base and head. Missing history returns `{branch: null, reason}` with a Chinese explanation.
- `pr` is the task’s `{number, url, state}` or null. Up to 50 commits from `base..head` carry `{sha, short, subject, date, person, agent}`. Each file has `{path, status, additions, deletions, kind, binary}`, plus `oldPath` for renames and `assetId` for textures and models. Status is A, M, D or R. The flat `summary` counts code, texture, model, data, lang and other files and totals additions and deletions. Binary changes contribute zero lines.
- `/api/review/diff` also takes `path` and returns `{path, diff, truncated, binary}` for a changed file. The unified patch is capped at 400,000 bytes. Use the new path for a rename.
- `/api/raw` accepts `ref=review-base` or `ref=review-head` with the repository-relative `path`. For a rename use `oldPath` on the base side. A missing blob returns HTTP 404.

## Groups and modules editable in the console (v12)

The user decided (2026-11-29): the hierarchy is **工程 (group) → 模块 (module) → 需求 (task)**, with **需求** as the only UI word for level 3. All three levels can be created and edited in the console, take effect instantly, are stored on GitHub, and **never create a branch or PR**.

**Storage.** One GitHub Issue per group and per module, created lazily the first time a seed (`roadmap.json`) group or module is edited, or on creation.
- **Group issue:** label `devconsole:group`. Title = the group name. Body = the description plus `<!-- devconsole:group {"id","path","order"} -->`.
- **Module issue:** label `devconsole:module` and `group:<groupId>`. Title = the module name. Body = the description plus `<!-- devconsole:module {"id","group","paths":[...],"regions":[...],"order"} -->`.
- **Merge rule:** start from the `roadmap.json` seed groups and modules. An issue with the same `id` overrides name, description, paths, group and order. An issue with a new `id` is added. An issue closed with `devconsole:deleted` hides it.
- Requirements keep linking via `module:<id>`. A module's requirements still count toward its progress after it moves to another group.
- **ids:** ASCII slug from the name if possible, otherwise `m-<base36 timestamp>` / `g-<…>`. Ids are immutable after creation.

**Endpoints.** All are POST + JSON with the session secret, need a token (412 otherwise), and return `OpResult`.

| Path | Body |
| --- | --- |
| `/api/group/new` | `{name, description?, path?}` → returns the new id |
| `/api/group/edit` | `{groupId, name?, description?, path?, order?}` |
| `/api/group/delete` | `{groupId}`. Refused while the group still has visible modules: 「请先移走或删除其中的模块」 |
| `/api/group/undelete` | `{groupId}` |
| `/api/module/new` | `{groupId, name, description?, paths?: string[]}` → returns the new id |
| `/api/module/edit` | `{moduleId, name?, description?, groupId?, paths?, order?}` |
| `/api/module/delete` | `{moduleId}`. Allowed; its requirements become 「未归类」 (still listed under a 未归类 node) |
| `/api/module/undelete` | `{moduleId}` |

`GET /api/paths/match?glob=<g>&glob=<g>…` → `{count, sample: [first 20 repo paths]}`. A live preview for the path editor, using the same glob semantics as module matching, over the repo's tracked files.

**State.**
- Each group and module gets `source: "seed" | "github"` and `issue: {number, url} | null`.
- A `未归类` pseudo-module exists for requirements whose module was deleted or is unknown.

## v13: self-update, agent-reported work, local branches/worktrees, switchable asset source, skins and Bedrock models

Context: teams run dozens of agents in local git worktrees, commit to local branches, merge into local integration branches, and push rarely. The console must show that work live, without anything touching `main`. Everything below is generic. No project names in code, defaults, fixtures or mocks.

### 13.1 Self-update (`updater.py`)
- **Config** (`config.json`): `"update": {"repo": "phungvanganh4-jpg/JapanChinaOperaDeveloperConsole", "branch": "main", "checkHours": 6}`.
- **Install kinds:**
  - **git**: the console base is a git work tree. Fetch from its `origin` remote.
  - **zip**: not a git repo. Download `https://codeload.github.com/<repo>/zip/refs/heads/<branch>` through the configured proxy, and record the installed sha in `.state/installed.json`.
- **Check** on startup (after about 20 s), every `checkHours`, and on demand.
  - git: `fetch origin <branch>`; behind = `rev-list --count HEAD..origin/<branch>`; the changes are `log --format=%s` of that range.
  - zip: the GitHub API `commits/<branch>` gives the sha, and `compare/<installed>...<sha>` gives the subjects. An unknown installed sha shows as 「版本未知」 and is still upgradable.
- **State:** `update: {kind, status: "idle"|"checking"|"uptodate"|"available"|"blocked"|"applying"|"error", current, latest, behind, changes: [≤20 subjects], blockedReason?, error?, checkedAt, skipped: bool}`.
- **Blocked cases** (git only), e.g. 「本地有未提交的改动，无法自动升级」 / 「本地版本比发布版本还新」:
  - tracked files modified (`status --porcelain --untracked-files=no` is non-empty);
  - HEAD is not an ancestor of `origin/<branch>`.
- **Endpoints:**
  - `POST /api/update/check`
  - `POST /api/update/apply`
    - git: `merge --ff-only origin/<branch>`.
    - zip: extract and overwrite. Never touch `local.json`, `.secrets/`, `.state/`, `.cache/` or `tests/`.
  - `POST /api/update/skip {sha}`: don't prompt again until a newer sha appears; stored in `.state/update.json`.
  - All return `OpResult`.
- **Restart** (shared by update and config change):
  1. Broadcast SSE `restart` `{reason}`.
  2. Stop serving and close the listening socket.
  3. Spawn `sys.executable` with the same argv plus `--no-browser`, in the same console window (no new console).
  4. Exit 0.

  `GET /api/health` returns `{ok, version, instance}`; `instance` is random per process. The page polls it after `restart` and reloads once `instance` changes. Don't rely on `start.cmd` being re-read.
- **Config hot reload:** every 5 s, check the mtimes of `local.json` and `config.json`. If a startup-only key changed (`repoPath`, `port`, `statusDir`, `proxy`, `apiBase`, `vanillaJar`), log 「配置已修改，正在重启使其生效」 and restart.
- **UI:** when `status == "available"` and not skipped, a prompt appears: 「控制台有新版本（N 个更新）」, with the change list and the buttons [立即升级] [稍后] [跳过此版本]. 「稍后」 hides it until the next start. 「blocked」 shows the reason and no button.

### 13.2 Agent-reported work in the module tree (`localtasks.py`)
Agents and the PM append to a local file. The console shows those items **as 需求 rows in the 模块 tree**, under their module and mixed with roadmap/Issue requirements, marked 「AI」 (or 「你交代的」 when `requestedBy == "user"`). This is read-mostly, local only, never touches `roadmap.json` or `main`.

**Location.**
- `statusDir` from `local.json` (relative to the console base).
- Otherwise auto-detect: walk up to 3 parents from the repo path and from the console base, and take the first `_pm/status` directory that exists.
- If none is found, the feature is off (`local.enabled = false`).

**Files in `statusDir`:**
- **`tasks.jsonl`**: UTF-8, one JSON object per line, append-only. Parse leniently:
  - skip bad lines (count them in `local.badLines`);
  - ignore unknown fields;
  - **id** = `id` (or legacy `task`);
  - **status** = `status` ∈ todo|doing|review|done|failed. Legacy `event` maps as: started→doing, finished→review, reviewed→review, merged→done, pushed→done, failed→failed.
  - Other fields: `ts, title, lane, agent, owner, requestedBy, source, branch, worktree, summary, previews[]` (or legacy `preview` string), `links[], parent, module, roadmapTask, priority (P0..P3), type, issue`.
  - **Merge per id, line by line:** a later line overrides each field it carries with a non-null value. `previews` and `links` from later lines replace earlier ones only when non-empty.
  - **History** = `[{ts, status, summary, agent, by}]`, one entry per line.
- **`roadmap_map.json`** (optional): `{"<localId>": "<moduleId>" | "<moduleId>/<taskId>"}`.
- **`decisions.json`** (optional): `[{id, question, options[], recommended?, link?}]`. If it is missing, parse `../USER_PENDING.md` (next to `status/`):
  - each unchecked `- [ ] text` item is a question;
  - its nested bullets are the options.
- **`lanes.json`** (optional): passed through as is.

**Module resolution, first match wins:**
1. `module` field;
2. the module part of `roadmapTask`;
3. `roadmap_map.json`;
4. the parent's module;
5. the virtual module `_ai`, 「AI 工作」, shown at the end of the tree.

**Linking to an existing requirement.** If `roadmapTask` (or a map entry `module/task`) matches an existing requirement, or an Issue requirement whose body has `<!-- devconsole:local <id> -->`, the item is **attached** to that requirement as `aiWork` instead of becoming a separate row.

**Watching.**
- `stat` the files every 1 s and read only appended bytes; re-read fully if the file shrank.
- On any change, broadcast SSE `local` with the full payload. New SSE clients also get `local` right after `snapshot`.
- Target: a new line shows in under 10 s, and the cost stays O(new bytes), not O(file).

**`GET /api/local`** returns:

```
{
  enabled, statusDir, badLines, updatedAt,
  items: [{id, title, status, lane, agent, owner, requestedBy, source, branch, worktree, summary,
           previews: [n], links, parent, children: [ids], module, attachTo: "<moduleId>/<taskId>"|null,
           priority, type, issue, updatedAt, history}],
  decisions: [...],
  lanes: {...}
}
```

`previews` is only a count; images are served by `GET /api/local/preview?id=<id>&i=<n>`.
- Preview paths may be absolute or relative to the workspace (the parent of the `_pm` directory).
- Only `.png .jpg .jpeg .gif .webp` are served.
- No `?path=` endpoint.

**Human actions** (POST, session secret required): each appends one line to `tasks.jsonl` with `by: <login>` and `ts`.
- `POST /api/local/approve {id}`: review → done.
- `POST /api/local/reject {id, reason}`: review → doing, with `summary: "退回：" + reason`.
- `POST /api/local/publish {id, moduleId}`: creates a GitHub Issue requirement in that module through the normal create flow. The body is `summary` plus `<!-- devconsole:local <id> -->`. Then it appends `{id, issue: n}`. Requires a token, and refuses `_ai`, so the user must pick a real module.

**Status display:** todo=待认领, doing=进行中, review=待人工确认, done=已完成, failed=失败 (red).

### 13.3 Local branches, worktrees, integration branches (`engine.py`, `gitio.py`)
**State** `refs`:
- **`local`**: `[{name, sha, date, upstream, ahead, behind, onOrigin: bool, mergedInto: [integration names], worktree: path|null, integration: bool}]`.
  - `ahead`/`behind` are relative to the upstream, or to `origin/<name>` when that exists; otherwise `null` with `onOrigin: false`, which shows as 「未推送」.
- **`worktrees`**: `[{path, branch, sha, dirty: n|null, modified: iso, main: bool}]`.
- **`integration`**: `[{name, sha, ahead, behind, pushable: bool}]`.
  - Integration branches match the config `integrationBranches` (default `["*/integration", "*/*/integration", "integration", "develop"]`).
  - `pushable` = ahead of origin, or not on origin yet.

**Cost** (30+ agents, several commits a minute):
- One `for-each-ref refs/heads refs/remotes` fingerprint every 3 s.
- Recompute ahead/behind only for refs whose sha changed (cached by the sha pair).
- Recompute `mergedInto` (`branch --merged <integration>`) only when an integration sha changes.
- `worktree list --porcelain` every 5 s.
- Dirty counts: round-robin a few worktrees per cycle, plus any worktree whose `<gitdir>/index` mtime changed.
- Never O(all commits) per poll.

**`POST /api/branch/push {branch, sha}`**:
- Runs `push origin <sha>:refs/heads/<branch>`. No force.
- Refused for the default branch, or when `sha` ≠ the current local sha (「分支已变化，请刷新后再推送」).
- The error text from git is returned as is (e.g. a credential failure).
- Uses the pinned credential username.

**Branch view:** groups local branches by prefix (`a/b/c` → `a/` → `a/b/`). It shows badges 未推送 / 领先 N / 落后 N / 已合入 <integration>, and worktree rows with their path, change count and modified time. An integration row shows 「领先 origin N 个 · 可推送」 and a [推送] button with a confirm step.

**People:**
- **Owner inference:** for each agent identity, if at least 3 of its commits carry `Owner: X` and X accounts for at least 60% of them, its owner is X. An explicit `agentOwners` setting wins.
- **Split:** 「未归属」 becomes 「无主 agent」 (no owner, even after inference) and 「空闲 agent」 (has an owner but no current requirement).

### 13.4 Switchable asset source (`assets.py`)
- **`GET /api/sources`** → `{current, default, options: [{id, kind: "folder"|"worktree"|"ref", label, path?, ref?, sha, date}]}`.
  - **folder** = the configured repo folder.
  - **worktree** = any `git worktree`; its files are read live, including uncommitted work.
  - **ref** = any local or remote branch, read from a snapshot.
  - **default** = the most recently committed integration branch: its worktree if one has it checked out, else its ref; else the folder.
- **`POST /api/sources/select {id}`**: switches the source and rebuilds the asset index in the background (an SSE `assets` event when ready). The selection persists in `.state/source.json`.
- **Ref snapshots:** use `git archive <sha>` limited to the resource and model paths (`**/src/main/resources/**` and `**/*.java` under `client` or `model` dirs), extracted to `.cache/snapshots/<tree-sha>/`. Keep the 3 most recent. All existing readers then just get a different root, so nothing else is refactored.

### 13.5 Skins, Bedrock/Blockbench models, entity textures, paintings
- **`GET /api/skins`** → `{groups: [{id, label, skins: [{id, path, name, w, h, slim, overlay, refs: [{file, name, fields}]}]}]}`.
  - **Skin detection:** any PNG under `textures/entity/**` that is 64×64 or 64×32, with the head-front and body-front regions mostly opaque.
  - **Grouping:** by parent folder.
  - **`slim`:** the 64×64 columns x∈[54,55], y∈[20,31] are all transparent. A JSON `slim` or `model: "slim"` field overrides this.
  - **`refs`:** any `data/**/*.json` whose string value names the texture (`ns:textures/…png` or `ns:entity/…`), with its top-level scalar fields (e.g. `faction`, `weight`). The display name prefers the referencing file's stem.
  - **Equipment textures** (`textures/entity/equipment/**`) form their own group and can be worn on the player model as an armor layer.
- **`GET /api/models3d`** → `[{path, name, kind: "geo"|"bbmodel", texture: path|null, candidates: [paths]}]`, covering `**/*.geo.json` and `**/*.bbmodel`.
  - **Texture match:** same stem under `textures/**` of the same namespace, preferring the same sub-folder.
  - **`GET /api/models3d/model?path=`** returns a normalized model `{texW, texH, bones: [{name, parent, pivot, rotation, mirror, cubes: [{origin, size, inflate, pivot, rotation, mirror, uv}]}], textures?: [dataUrl]}`.
    - `uv` is either box `[u,v]` or per-face `{north: {uv, uv_size}, …}`.
    - Both geo formats are supported: `format_version` 1.12+ (`minecraft:geometry`) and legacy 1.8 (`geometry.*`).
    - `.bbmodel` elements are converted the same way, with their embedded textures as data URLs.
- **`GET /api/paintings`** → painting variants (`data/*/painting_variant/*.json`), each with its size in blocks and its texture path.
- **Entity texture gallery:** a flat list of all PNGs under `textures/entity/**`, as `{path, w, h}`.
- **`entitymodels.py`:** no hard-coded 64×64 or 64×32. UV space is the declared `texWidth`/`texHeight`, and a high-resolution texture is scaled to it.
- **Renderer (`mcrender.js`):**
  - `renderGeoModel(canvas, model, textureImage, opts)`;
  - `renderPlayer(canvas, skinImage, {slim, overlay: true, armor?: image})`.

  Both reuse the existing WebGL pipeline and orbit controls.

## Conventions for contributors and agents

- **Branch names**: `<who>/<moduleId>/<topic>`, e.g. `alice-dev/windmill/sails`. The console maps branches to modules from the name, falling back to the files they change.
- **Commit trailers**: `Agent: astra|neon|opus|claude`. The console shows each commit as person · via agent. An agent committing under its own identity (e.g. `Codex <codex@localhost>`) must add `Owner: <github login>` so the work is attributed to the human who ran it.
- **Task state**: `roadmap.json` at the repo root. Agents mark tasks in the same commit as the code.

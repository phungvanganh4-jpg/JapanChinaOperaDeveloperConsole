// UI copy table: every user-visible string in the console. Look up with t()/th() from ./t.js.
// One entry per line:  "key": "text", // where (one short line) | max Chinese chars
// Placeholders are {name}; keep the same placeholders when rewriting.
export const S = {
  // ---------- common ----------
  "common.appName": "开发控制台", // title bar, after repo name | 8
  "common.appTitle": "{repo} · 开发控制台", // browser tab title | 20
  "common.demo.badge": "演示数据", // badge in title bar and status bar when mock data is shown | 5
  "common.demo.tip": "后端未连接或地址带有 ?mock=1：当前展示 static/mock/ 中的示例数据，所有操作仅在本页模拟，不会改动仓库。", // tooltip on the demo badge | 80
  "common.demo.fallback": "无法连接后端（/api/state：{error}），已切换到演示数据。", // output log line when falling back to mock | 50
  "common.toggleSidebar": "切换侧边栏 (Ctrl+B)", // title bar button tooltip | 14
  "common.togglePanel": "切换面板 (Ctrl+J)", // title bar button tooltip | 14
  "common.opFailed": "操作失败", // toast title when an action throws | 8
  "common.opFailedLog": "{title}失败：{message}", // output log line for a failed op | 40
  "common.done": "已完成", // toast when an op succeeds without a message | 6
  "common.closeToast": "关闭通知", // aria label of toast close button | 6
  "common.notJson": "{path} 未返回 JSON", // error text when backend answers non-JSON | 20
  "common.backendUnreachable": "无法连接控制台后端", // op result when the POST itself fails | 12
  "common.listSep": "、", // separator between names in a list | 1
  "common.unknown": "未知", // placeholder for unknown person | 4
  "common.via": "通过", // "person · via agent" connector | 3
  "common.avatar.agent": "{name}（Agent）", // avatar tooltip for an agent | 20
  "common.avatar.agentEngine": "{name}（Agent · {engine}）", // avatar tooltip for an agent with engine | 30
  "common.openModuleTip": "打开模块「{name}」", // tooltip on module chips | 20
  "common.commitTip": "{sha}（点击查看提交）", // tooltip on sha chips, shows full sha | 60
  "common.progressTip": "已完成 {done}/{total} 个任务（{pct}%）", // tooltip on progress bars | 24
  "common.copy": "复制", // copy button | 4
  "common.copied": "已复制", // toast after copying | 6
  "common.cancel": "取消", // dialog cancel button | 4
  "common.save": "保存", // dialog save button | 4
  "common.refresh": "刷新", // refresh button tooltip | 4
  "common.none": "无", // "none" option in selects | 3
  "common.loading": "正在加载…", // loading placeholder | 8
  "common.loadFailed": "加载失败：{error}", // load error line | 40
  "common.openOnGithub": "在 GitHub 上打开", // link to GitHub | 12
  "common.human": "人类", // person kind | 4
  "common.agent": "Agent", // person kind | 6
  "common.status.planned": "计划中", // module status badge | 4
  "common.status.active": "进行中", // module status badge | 4
  "common.status.review": "评审中", // module status badge | 4
  "common.status.done": "已完成", // module status badge | 4
  "common.status.blocked": "已阻塞", // module status badge | 4
  "common.task.todo": "待办", // task status / kanban column | 4
  "common.task.doing": "进行中", // task status / kanban column | 4
  "common.task.review": "待人工确认", // task status / kanban column | 5
  "common.task.done": "已完成", // task status / kanban column | 4
  "common.task.blocked": "已阻塞", // task status / kanban column | 4
  "common.kind.modified": "已修改", // file change kind tooltip | 5
  "common.kind.added": "已添加", // file change kind tooltip | 5
  "common.kind.deleted": "已删除", // file change kind tooltip | 5
  "common.kind.renamed": "已重命名", // file change kind tooltip | 5
  "common.kind.untracked": "未跟踪", // file change kind tooltip | 5
  "common.kind.conflicted": "有冲突", // file change kind tooltip | 5
  "common.kind.typechange": "类型已变更", // file change kind tooltip | 5
  "common.time.now": "刚刚", // relative time < 5 s | 4
  "common.time.sec": "{n} 秒前", // relative time | 6
  "common.time.min": "{n} 分钟前", // relative time | 7
  "common.time.hour": "{n} 小时前", // relative time | 7
  "common.time.yesterday": "昨天", // relative time / day header | 4
  "common.time.days": "{n} 天前", // relative time | 6
  "common.time.today": "今天", // day header in timelines | 4
  "common.time.date": "{m}月{d}日", // short date | 8
  "common.tab.close": "关闭", // tab close button / menu | 4
  "common.tab.closeAria": "关闭 {title}", // aria label of tab close | 30
  "common.tab.closeOthers": "关闭其他", // tab context menu | 6
  "common.tab.closeRight": "关闭右侧", // tab context menu | 6
  "common.tab.pin": "固定", // tab context menu | 4
  "common.tab.previewTip": "{title}（预览，双击固定）", // tooltip of a preview tab | 50
  "common.editor.empty": "没有打开的编辑器", // empty editor area | 12
  "common.editor.openDashboard": "打开仪表盘", // button in empty editor area | 6
  "common.editor.paletteHint": "按 {keys} 打开命令面板", // hint in empty editor area | 10
  "common.editor.unknownKind": "未知的编辑器类型：{kind}", // fallback pane text | 20
  "common.editor.renderFailed": "渲染失败：{error}", // fallback pane text | 40
  "common.sash.sidebar": "拖动调整宽度，双击还原", // sash tooltip | 14
  "common.sash.panel": "拖动调整高度，双击还原", // sash tooltip | 14

  // ---------- activity bar ----------
  "activity.dashboard": "仪表盘", // bottom activity icon tooltip | 6
  "activity.palette": "命令面板", // bottom activity icon aria | 6

  // ---------- status bar ----------
  "status.remoteTip": "{repo}\n{url}\n点击在 GitHub 上打开", // remote item tooltip | 60
  "status.branchTip": "当前分支：{branch}\n上游：{upstream}\nHEAD：{sha}", // branch item tooltip | 80
  "status.detached": "游离 {sha}", // branch item when HEAD is detached | 10
  "status.abTip": "领先 {upstream} {ahead} 个提交，落后 {behind} 个提交\n点击选择拉取或推送预览", // ahead/behind tooltip | 50
  "status.problemsTip": "{errors} 个错误，{warnings} 个警告（共 {total} 个问题）", // problems tooltip | 30
  "status.sync.live": "已与 GitHub 同步 · {time}", // sync state text, live | 16
  "status.sync.stale": "可能已过期 · 上次检查 {time}", // sync state text when the last check is too old | 18
  "status.sync.remoteNew": "GitHub 新提交 · 待获取", // remote moved but not fetched yet | 18
  "status.sync.syncing": "同步中…", // sync state text | 8
  "status.sync.offline": "离线 · 上次同步 {time}", // sync state text | 16
  "status.sync.auth": "需要登录 GitHub", // sync state text | 12
  "status.sync.error": "同步错误", // sync state text | 8
  "status.sync.reconnecting": "重新连接中…", // SSE disconnected | 8
  "status.sync.reconnectingTip": "与控制台后端的事件流已断开，正在自动重连", // tooltip | 40
  "status.sync.connecting": "正在连接…", // first connection | 8
  "status.sync.tip": "上次检查 GitHub：{check}\n上次获取：{fetch}\n轮询间隔：{n} 秒", // sync state tooltip | 80
  "status.remoteHeadTip": "GitHub 上 {branch} 的最新提交\n{sha}\n点击查看", // remote head tooltip | 80
  "status.remoteHeadUnknown": "尚未获取远端 HEAD", // remote head tooltip when null | 12
  "status.api.none": "API 未启用", // API mode item | 8
  "status.api.error": "API 错误", // API mode item | 8
  "status.api.token": "API {remaining}/{limit}", // API mode item with rate limit | 16
  "status.api.tokenNoRate": "API 已启用", // API mode item without rate info | 8
  "status.api.tipNone": "未配置 GitHub 令牌：拉取请求与议题不可用，Git 同步不受影响", // API tooltip | 40
  "status.api.tipToken": "GitHub API 额度将在 {time} 重置", // API tooltip | 40
  "status.versionTip": "状态版本 {v} · 生成于 {time}", // bell item tooltip | 40
  "status.menu.pull": "拉取（仅快进）↓{n}", // sync menu item | 12
  "status.menu.push": "打开推送预览… ↑{n}", // sync menu item | 12
  "status.menu.fetch": "获取 origin", // sync menu item | 10
  "status.menu.problems": "查看问题", // sync state menu item | 6

  // ---------- panel ----------
  "panel.tab.output": "输出", // panel tab | 4
  "panel.tab.ops": "Git 操作", // panel tab | 6
  "panel.tab.problems": "问题", // panel tab | 4
  "panel.maximize": "最大化面板", // panel button tooltip | 8
  "panel.restore": "还原面板大小", // panel button tooltip | 8
  "panel.close": "关闭面板 (Ctrl+J)", // panel button tooltip | 13
  "panel.output.filterTip": "按来源筛选", // output source filter tooltip | 8
  "panel.output.allSources": "全部来源", // output filter option | 6
  "panel.output.clear": "清除输出", // output clear tooltip | 6
  "panel.output.empty": "暂无输出，静得像和平模式的夜晚。git、GitHub 轮询和操作日志会显示在这里。", // empty output | 50
  "panel.ops.clear": "清除已完成的操作", // ops clear tooltip | 10
  "panel.ops.empty": "还没有执行 Git 操作。获取、拉取、暂存、提交和推送的过程与原始输出会显示在这里。", // empty ops list | 60
  "panel.ops.running": "运行中…", // op output placeholder | 6
  "panel.ops.noOutput": "（无输出）", // op output placeholder | 6
  "panel.ops.kind.fetch": "获取", // op kind label | 4
  "panel.ops.kind.pull": "拉取", // op kind label | 4
  "panel.ops.kind.stage": "暂存", // op kind label | 4
  "panel.ops.kind.unstage": "取消暂存", // op kind label | 4
  "panel.ops.kind.commit": "提交", // op kind label | 4
  "panel.ops.kind.push": "推送", // op kind label | 4
  "panel.ops.kind.task": "任务", // op kind label | 4
  "panel.ops.kind.vanilla": "下载", // op kind label | 4
  "panel.prob.none": "未发现问题：控制台与 GitHub 保持一致。", // problems empty | 30
  "panel.prob.fetch": "获取", // problem action button | 4
  "panel.prob.retry": "重试", // problem action button | 4
  "panel.prob.pull": "拉取", // problem action button | 4
  "panel.prob.pushPreview": "推送预览", // problem action button | 5
  "panel.prob.openScm": "源代码管理", // problem action button | 6
  "panel.prob.authSetup": "还没有选择 GitHub 账号或令牌", // problem when State.auth.needsSetup | 20
  "panel.prob.authSetupHint": "在控制台后端选择 Git 凭据管理器账号或填写令牌（保存在 {file}，不会提交）。", // problem hint | 50
  "panel.prob.sse": "与控制台后端的事件流已断开，正在重连", // problem | 30
  "panel.prob.sseHint": "请确认 {cmd} 仍在运行；连接恢复后界面会自动刷新。", // problem hint | 50
  "panel.prob.auth": "需要登录 GitHub：无法访问远端仓库", // problem | 30
  "panel.prob.authHint": "在终端运行 {cmd}，或通过 Git 凭据管理器登录（运行 {fetch} 会弹出登录窗口），完成后点击「获取」重试。", // problem hint | 80
  "panel.prob.offline": "离线：无法连接 GitHub", // problem | 20
  "panel.prob.offlineHint": "请检查网络或代理设置；控制台将每 {n} 秒自动重试。", // problem hint | 50
  "panel.prob.error": "与 GitHub 同步时出错", // problem | 20
  "panel.prob.errorHint": "请在「输出」面板中查看 poller 与 git 日志以了解详情。", // problem hint | 50
  "panel.prob.api": "GitHub API 调用失败", // problem | 20
  "panel.prob.apiHint": "请检查令牌是否过期，或是否缺少 repo 权限。", // problem hint | 40
  "panel.prob.rate": "GitHub API 剩余额度不足：{remaining}/{limit}", // problem | 30
  "panel.prob.rateHint": "额度将在 {time} 重置。", // problem hint | 40
  "panel.prob.conflicts": "工作区存在合并冲突", // problem | 20
  "panel.prob.conflictsHint": "请在编辑器中解决冲突并暂存文件后再提交；存在冲突时无法推送。", // problem hint | 50
  "panel.prob.detached": "HEAD 处于游离状态", // problem | 20
  "panel.prob.detachedHint": "请运行 {cmd} 切回分支后再推送。", // problem hint | 40
  "panel.prob.diverged": "本地与 {upstream} 已分叉（↑{ahead} ↓{behind}）", // problem | 30
  "panel.prob.divergedHint": "拉取仅支持快进。请在终端运行 {cmd}，再通过「推送预览」推送。", // problem hint | 50
  "panel.prob.behind": "{upstream} 有 {n} 个新提交", // problem | 30
  "panel.prob.behindHint": "拉取（仅快进）以与 GitHub 保持一致。", // problem hint | 30
  "panel.prob.tracking": "GitHub 上的 main 已更新，本地跟踪分支尚未获取", // problem | 30
  "panel.prob.trackingHint": "控制台会自动获取，也可以立即获取。", // problem hint | 30
  "panel.prob.identity": "当前 Git 身份未关联到成员：{name} <{email}>", // problem | 60
  "panel.prob.identityHint": "请在 {file} 的 {key} 中为此邮箱添加成员，以便正确归属提交。", // problem hint | 50
  "panel.prob.roadmapLocal": "任务清单来自本地工作区，而非 GitHub", // problem | 30
  "panel.prob.roadmapDraft": "任务清单来自默认草稿", // problem | 20
  "panel.prob.roadmapHint": "提交并推送 {file} 后，所有人的控制台都会以 GitHub 上的版本为准。", // problem hint | 50
  "panel.prob.roadmapDirty": "{file} 有未提交的更改", // problem | 30
  "panel.prob.roadmapDirtyHint": "任务状态的更改需提交并推送后，其他成员才能看到。", // problem hint | 40

  // ---------- explorer (modules view) ----------
  "explorer.title": "模块", // side bar title and activity tooltip | 6
  "explorer.expandAll": "全部展开", // view action tooltip | 6
  "explorer.collapseAll": "全部折叠", // view action tooltip | 6
  "explorer.openDashboard": "打开仪表盘", // view action tooltip | 6
  "explorer.dirtyTip": "{n} 个文件有本地更改", // dirty marker tooltip | 14
  "explorer.empty": "roadmap 中还没有模块。", // empty tree | 16

  // ---------- dashboard ----------
  "dashboard.tab": "仪表盘", // dashboard tab label and breadcrumb | 6
  "dashboard.title": "开发进度", // dashboard heading after repo name | 8
  "dashboard.version": "状态版本 {v}", // small meta in dashboard header | 12
  "dashboard.kpi.overall": "总体进度", // KPI tile label | 6
  "dashboard.kpi.tasksDone": "{done}/{total} 个任务已完成", // KPI tile sub text | 14
  "dashboard.kpi.segTip": "{status}：{n} 个任务", // tooltip on the overall stacked bar segments | 12
  "dashboard.kpi.modules": "已完成模块", // KPI tile label | 6
  "dashboard.kpi.people": "近 7 天活跃", // KPI tile label | 8
  "dashboard.kpi.peopleUnit": "位成员", // KPI unit after number | 4
  "dashboard.kpi.branches": "进行中的分支", // KPI tile label | 7
  "dashboard.kpi.branchesUnit": "条", // KPI unit after number | 2
  "dashboard.kpi.prs": "{n} 个打开的拉取请求", // KPI foot text | 12
  "dashboard.kpi.local": "本地 {branch}", // KPI tile label for local branch | 10
  "dashboard.kpi.changes": "{n} 个未提交的更改", // KPI foot text | 10
  "dashboard.kpi.pushPreview": "推送预览", // small button in KPI tile | 5
  "dashboard.who.title": "谁在做什么", // card heading | 8
  "dashboard.who.sub": "按任务清单认领与分支实时汇总", // card sub heading | 21
  "dashboard.who.colPerson": "成员与自己的工作", // table column | 8
  "dashboard.who.idle": "暂未认领任务", // table cell when idle | 8
  "dashboard.who.liveTip": "15 分钟内有活动", // tooltip of green live dot | 12
  "dashboard.sync.match": "已同步 GitHub", // sync card verdict | 11
  "dashboard.sync.catchingUp": "正在追上 GitHub", // sync card verdict when remote moved but not fetched | 11
  "dashboard.sync.mismatch": "未能确认与 GitHub 一致", // sync card verdict when offline/error/stale | 15
  "dashboard.sync.remoteHead": "GitHub {branch}", // sync card row label | 14
  "dashboard.sync.trackingHead": "本地跟踪分支", // sync card row label | 7
  "dashboard.sync.lastCheck": "上次检查", // sync card row label | 5
  "dashboard.sync.lastFetch": "上次获取", // sync card row label | 5
  "dashboard.sync.poll": "轮询", // sync card row label | 4
  "dashboard.sync.pollValue": "每 {n} 秒", // sync card row value | 6
  "dashboard.sync.api": "API 状态", // sync card row label | 10
  "dashboard.sync.apiNone": "未启用", // sync card row value | 5
  "dashboard.sync.apiOn": "已启用", // sync card row value | 5
  "dashboard.sync.apiToken": "令牌 · 剩余 {remaining}/{limit}", // sync card row value | 14
  "dashboard.sync.roadmap": "任务清单", // sync card row label | 5
  "dashboard.sync.roadmap.remote": "来自 GitHub", // roadmap source value | 9
  "dashboard.sync.roadmap.local": "来自本地工作区", // roadmap source value | 8
  "dashboard.sync.roadmap.draft": "默认草稿", // roadmap source value | 8
  "dashboard.sync.roadmapDirty": "roadmap.json 有未提交的更改", // tooltip on dirty dot | 20
  "dashboard.sync.fetch": "立即获取", // sync card button | 5
  "dashboard.modules.title": "模块进度", // section heading | 6
  "dashboard.group.progress": "{done}/{total} 任务 · {pct}%", // group header progress text | 14
  "dashboard.card.dirtyTip": "{n} 个文件有本地更改", // module card dirty indicator tooltip | 14
  "dashboard.card.prTip": "{n} 个打开的拉取请求", // module card PR count tooltip | 12
  "dashboard.activity.title": "最近动态", // card heading | 6
  "dashboard.activity.all": "查看全部", // card button | 5
  "dashboard.activity.empty": "暂无动态。", // empty activity | 10

  // ---------- command palette ----------
  "palette.tip": "命令面板 (Ctrl+Shift+P)", // tooltip of command center / activity icon | 19
  "palette.centerLabel": "{repo} — 搜索命令、模块与材质", // command center label in title bar | 24
  "palette.placeholder": "输入命令；删除 > 按名称打开模块，输入 # 打开材质", // palette input placeholder | 30
  "palette.noMatch": "没有匹配的结果", // palette empty list | 8
  "palette.foot.cmd": "命令：↑↓ 选择，Enter 执行，Esc 关闭", // palette footer in command mode | 30
  "palette.foot.module": "打开模块：输入 > 切换到命令，# 切换到材质", // palette footer in module mode | 27
  "palette.foot.asset": "打开材质、模型、物品定义或方块状态", // palette footer in asset mode | 20
  "palette.moduleDesc": "{done}/{total} 任务", // module item description | 8
  "palette.assetTexture": "材质 · {w}×{h}", // asset item description | 8
  "palette.assetModel": "模型", // asset item description | 4
  "palette.assetBlockstate": "方块状态", // asset item description | 5
  "palette.assetItem": "物品定义", // asset item description | 5
  "palette.cmd.fetch": "Git: 获取", // command | 10
  "palette.cmd.pull": "Git: 拉取（仅快进）", // command | 12
  "palette.cmd.pushPreview": "Git: 打开推送预览…", // command (never pushes directly) | 12
  "palette.cmd.stageAll": "Git: 暂存所有更改", // command | 12
  "palette.cmd.commit": "Git: 提交…（聚焦提交信息框）", // command | 18
  "palette.cmd.dashboard": "视图: 打开仪表盘", // command | 12
  "palette.cmd.openModule": "视图: 打开模块…", // command | 12
  "palette.cmd.openAsset": "材质: 打开材质或模型…", // command | 14
  "palette.cmd.togglePanel": "视图: 切换面板", // command | 10
  "palette.cmd.toggleSidebar": "视图: 切换侧边栏", // command | 10
  "palette.cmd.showOutput": "视图: 显示输出", // command | 10
  "palette.cmd.showOps": "视图: 显示 Git 操作", // command | 13
  "palette.cmd.showProblems": "视图: 显示问题", // command | 10
  "palette.cmd.reload": "开发者: 重新加载状态", // command | 12
  "palette.cmd.showView": "视图: 显示{view}", // command, one per side bar view | 12
  "palette.demo.sync": "演示: 切换同步状态（同步/离线/需要登录/错误）", // mock-only command | 26
  "palette.demo.api": "演示: 切换 GitHub API 状态", // mock-only command | 25
  "palette.demo.rebase": "演示: 变基本地提交（解决分叉）", // mock-only command | 18
  "palette.demo.remote": "演示: 远端 main 有新提交", // mock-only command | 17
  "palette.demo.branch": "演示: Agent 推送分支", // mock-only command | 15
  "palette.demo.drop": "演示: 事件流断线 5 秒", // mock-only command | 15

  // ---------- source control ----------
  "scm.title": "源代码管理", // side bar title and activity tooltip | 6
  "scm.fetch": "获取", // view action tooltip | 4
  "scm.pull": "拉取（仅快进）", // view action tooltip | 8
  "scm.pushPreview": "推送预览…", // view action tooltip | 6
  "scm.msgAria": "提交信息", // aria label of commit message box | 6
  "scm.msgPlaceholder": "消息（Ctrl+Enter 提交到 {branch}）", // commit message placeholder | 21
  "scm.agentLabel": "Agent 署名", // label before agent picker | 8
  "scm.agentTip": "选择后提交会附带 Agent: 尾注，显示为「成员 · 通过 Agent」", // agent picker tooltip | 42
  "scm.agentNone": "无（人工提交）", // agent picker empty option | 8
  "scm.commit": "提交", // commit button | 4
  "scm.commitTip": "将 {n} 个已暂存的更改提交到 {branch}", // commit button tooltip | 24
  "scm.commitNeedStaged": "没有已暂存的更改，请先点击 + 暂存文件", // commit disabled reason / toast | 20
  "scm.commitNeedMsg": "请先填写提交信息", // commit disabled reason / toast | 10
  "scm.commitBlockedConflicts": "存在冲突，解决后才能提交", // commit disabled reason | 14
  "scm.pullBtn": "拉取 ↓{n}", // sync row button | 6
  "scm.pullTip": "从 {upstream} 快进拉取 {n} 个提交", // pull button tooltip | 24
  "scm.pushBtn": "推送预览 ↑{n}", // sync row button (opens push preview, never pushes directly) | 7
  "scm.pushTip": "查看将要推送到 {upstream} 的 {n} 个提交，并在预览页确认推送", // push button tooltip | 40
  "scm.roadmapDirty": "{file} 有任务状态更改，提交并推送后其他人才能看到", // hint under commit box | 30
  "scm.staged": "暂存的更改", // pane title | 6
  "scm.stagedEmpty": "没有暂存的更改", // empty staged list | 10
  "scm.changes": "更改", // pane title | 4
  "scm.changesEmpty": "工作区干净如新区块", // empty changes list | 10
  "scm.stageAll": "暂存所有更改", // pane action tooltip | 8
  "scm.unstageAll": "取消暂存所有更改", // pane action tooltip | 9
  "scm.stage": "暂存更改", // row action tooltip | 6
  "scm.unstage": "取消暂存更改", // row action tooltip | 6
  "scm.openDiff": "打开更改（固定标签页）", // row action tooltip | 12
  "scm.partial": "部分暂存", // file tooltip suffix when partially staged | 6
  "scm.outgoing": "传出提交 ↑{n}", // pane title | 8
  "scm.outgoingEmpty": "没有待推送的提交", // empty outgoing list | 10
  "scm.incoming": "传入提交 ↓{n}", // pane title | 8
  "scm.incomingEmpty": "没有待拉取的提交", // empty incoming list | 10
  "scm.op.stage": "暂存 {file}", // op title | 30
  "scm.op.unstage": "取消暂存 {file}", // op title | 30
  "scm.op.stageAll": "暂存 {n} 个文件", // op title | 10
  "scm.op.unstageAll": "取消暂存 {n} 个文件", // op title | 10
  "scm.op.commit": "提交已暂存的更改", // op title | 10

  // ---------- team ----------
  "team.title": "团队", // side bar title and activity tooltip | 4
  "team.liveTip": "15 分钟内有活动", // green live dot tooltip | 12
  "team.idle": "空闲挂机：无进行中的任务", // person card when idle | 14
  "team.none": "暂无成员", // empty pane | 6

  // ---------- branches ----------
  "branches.title": "分支", // side bar title and activity tooltip | 4
  "branches.active": "远端分支", // pane title | 6
  "branches.mergedPane": "已合并", // pane title | 4
  "branches.default": "默认", // badge on default branch | 3
  "branches.merged": "已合并", // badge on merged branch | 4
  "branches.abTip": "相对 {base}：领先 {ahead} 个提交，落后 {behind} 个提交", // ahead/behind tooltip | 30
  "branches.none": "暂无远端分支", // empty pane | 8
  "branches.noneMerged": "暂无已合并的分支", // empty pane | 10
  "branches.convention": "分支命名约定：{pattern}，控制台据此将分支关联到模块。", // footer hint | 30

  // ---------- timeline ----------
  "timeline.title": "动态", // side bar title and activity tooltip | 4
  "timeline.filterTip": "按类型筛选", // filter select tooltip | 6
  "timeline.filter.all": "全部", // filter option | 4
  "timeline.filter.commit": "提交", // filter option | 4
  "timeline.filter.branch": "分支", // filter option | 4
  "timeline.filter.pr": "拉取请求", // filter option | 5
  "timeline.filter.issue": "议题", // filter option | 4
  "timeline.empty": "暂无动态", // empty timeline | 8

  // ---------- GitHub ----------
  "github.title": "GitHub", // side bar title and activity tooltip | 6
  "github.disabled": "GitHub API 未启用", // empty state title when api.mode is none | 14
  "github.disabledBody": "开启后这里会显示 PR 和 Issue，也能在任务上认领、讨论、确认。", // empty state body | 34
  "account.cta.use": "一键使用已登录账号", // primary button in API-off states | 9
  "account.cta.pick": "选择 GitHub 账号", // primary button when no account selected | 11
  "account.cta.manual": "手动填写令牌…", // secondary link opening account step 2 | 7
  "account.cta.willUse": "将使用账号 {name}", // line above button in GitHub side view | 22
  "account.cta.noAccount": "还没有选择 GitHub 账号", // line above button when no account | 13
  "tree.mode.tree": "结构树", // structure tree / history mode switch | 5
  "tree.mode.history": "提交历史", // structure tree / history mode switch | 5
  "tree.search": "搜索模块、分支、成员", // tree search placeholder | 12
  "tree.activeOnly": "只看进行中", // tree filter toggle | 7
  "tree.activeOnlyTip": "隐藏没有分支的已完成和未开始模块", // tree filter toggle tooltip | 18
  "tree.main.default": "默认分支", // tree main branch row | 5
  "tree.main.meta": "{n} 个提交 · 最新 {time}", // tree main branch row | 20
  "tree.group.tasks": "{done}/{total} 个任务", // tree project group header | 15
  "tree.group.modules": "{n} 个模块", // tree project group header | 9
  "tree.group.branches": "{n} 个分支", // tree project group header | 9
  "tree.group.review": "{n} 个待人工确认", // tree project group header | 13
  "tree.group.running": "{n} 个运行中", // tree project group header | 11
  "tree.group.done": "完成", // tree project group header | 5
  "tree.group.toggle": "展开或折叠「{name}」", // tree project group header | 13
  "tree.mod.active": "进行中", // tree module row | 5
  "tree.mod.done": "完成", // tree module row | 5
  "tree.mod.planned": "未开始", // tree module row | 5
  "tree.mod.review": "待人工确认", // tree module row | 7
  "tree.mod.blocked": "受阻", // tree module row | 5
  "tree.mod.progressTip": "已完成 {done}/{total} 个任务", // tree module row | 19
  "tree.mod.open": "打开模块「{name}」", // tree module row | 12
  "tree.agentTip": "{agent}（{person} 在用）", // tree agent chip tooltip | 15
  "tree.agentTipUnassigned": "{agent}（未归属）", // tree agent chip tooltip | 11
  "tree.quiet": "其余 {n} 个模块", // tree folded modules row | 13
  "tree.uncat": "未归类分支", // tree uncategorized branches group | 7
  "tree.uncatTip": "这些分支没有对应到任何模块", // tree uncategorized group tooltip | 15
  "tree.br.moreMods": "+{n} 个模块", // tree branch card | 11
  "tree.br.moreModsTip": "也涉及：{names}", // tree branch card | 9
  "tree.br.expandTip": "{name}（点击展开提交）", // tree branch card | 14
  "tree.br.reviewHint": "任务 {module}/{task} 等待人工确认", // tree branch card | 21
  "tree.br.noCommits": "这个分支还没有自己的提交", // tree branch card | 14
  "tree.br.moreCommits": "还有 {n} 个更早的提交", // tree branch card | 16
  "tree.act.commit": "查看提交", // tree branch card action | 5
  "tree.act.task": "打开任务", // tree branch card action | 5
  "tree.act.pr": "打开 PR", // tree branch card action | 7
  "tree.merged.title": "最近合并", // tree recently merged section | 5
  "tree.merged.none": "30 天内没有合并", // tree recently merged section | 11
  "tree.merged.tip": "{branch} · {date} 合并（点击查看提交）", // tree recently merged section | 24
  "tree.merged.more": "另 {n} 个", // tree recently merged section | 9
  "tree.empty": "没有符合条件的模块或分支", // tree empty state | 14
  "github.apiError": "GitHub API 调用失败，以下显示的可能是旧数据。", // banner | 30
  "github.pulls": "拉取请求", // pane title | 5
  "github.issues": "议题", // pane title | 4
  "github.noPulls": "暂无拉取请求", // empty pane | 8
  "github.noIssues": "暂无议题", // empty pane | 6
  "github.openTip": "在 GitHub 上打开\n{url}", // item tooltip | 60
  "github.rate": "API 剩余额度 {remaining}/{limit}", // footer | 20

  // ---------- module tab ----------
  "module.missing": "未找到模块 {id}（可能已从 roadmap 中移除）", // module tab when the module no longer exists | 30
  "module.tasks": "任务", // kanban heading | 4
  "module.task.unclaimed": "无人认领", // task card when no owner/agent | 6
  "module.task.status": "状态", // task editor field label | 4
  "module.task.owner": "负责人", // task editor field label | 4
  "module.task.agent": "Agent", // task editor field label | 5
  "module.task.note": "更改将写入工作区的 {file}，提交并推送后对所有人生效。", // task editor note | 40
  "module.task.issueNote": "任务来自 GitHub 议题 #{n}，状态请在 GitHub 修改；负责人与 Agent 可在此调整。", // task editor note for issue tasks | 51
  "module.task.op": "更新任务：{module} / {task}", // op title | 40
  "module.commits": "{n} 次提交", // contributor commit count | 6
  "module.noContributors": "暂无提交记录", // empty contributors | 10
  "module.noBranches": "暂无活跃分支", // empty branches | 10
  "module.noCommits": "最近没有涉及此模块的提交", // empty commits | 14
  "module.noPulls": "暂无相关拉取请求", // empty PRs | 10
  "module.apiOff": "GitHub API 未启用", // PR card when api is off | 14
  "module.noTextures": "此模块暂无材质", // empty textures | 10
  "module.unpushed": "未推送", // badge on outgoing commit | 4
  "module.staged": "已暂存", // badge on staged change | 4
  "module.dirty": "{n} 个本地更改", // header dirty indicator | 8
  "module.lastActivity": "最近活动", // header meta label | 5
  "module.lastCommit": "最近提交", // header meta label | 5
  "module.contributors": "贡献者", // card title | 5
  "module.branches": "活跃分支", // card title | 5
  "module.recentCommits": "最近提交", // card title | 5
  "module.localChanges": "本地更改", // card title | 5
  "module.textures": "材质", // card title | 4
  "module.texturesAll": "在材质视图中查看", // card button | 8
  "module.pulls": "拉取请求", // card title | 5
  "module.paths": "路径", // card title | 4

  // ---------- textures (asset browser) ----------
  "assets.title": "材质", // side bar title and activity tooltip | 4
  "assets.search": "搜索材质、模型…", // search box placeholder | 10
  "assets.moduleFilter": "按模块筛选", // module filter aria | 6
  "assets.allModules": "全部模块", // module filter option | 6
  "assets.noMatch": "没有匹配的资源", // empty tree after filtering | 10
  "assets.cat.item": "物品材质", // tree folder | 5
  "assets.cat.block": "方块材质", // tree folder | 5
  "assets.cat.entity": "实体材质", // tree folder | 5
  "assets.cat.particle": "粒子材质", // tree folder | 5
  "assets.cat.gui": "界面材质", // tree folder | 5
  "assets.cat.other": "其他材质", // tree folder | 5
  "assets.models": "模型", // tree folder | 4
  "assets.items": "物品定义", // tree folder | 5
  "assets.blockstates": "方块状态", // tree folder | 5
  "assets.variants": "{n} 个变体", // blockstate row meta | 6
  "assets.animated": "动画", // thumbnail tooltip marker | 3
  "assets.changed": "工作区有更改", // dirty marker tooltip | 8
  "assets.vanillaOk": "原版 {version} 材质可用", // footer | 14
  "assets.vanillaMissing": "原版 {version} 材质不可用，引用原版的面将显示为缺失材质。", // footer | 30
  "assets.vanillaDownload": "下载…", // footer link | 4
  "assets.vanillaDlgTitle": "下载 Minecraft {version} 客户端？", // confirm dialog title | 20
  "assets.vanillaDlgBody": "将从 Mojang 官方服务器下载 {version} 客户端 jar（约 30 MB），仅用于在本机预览原版材质与父模型，不会提交到仓库。", // confirm dialog body | 70
  "assets.vanillaDlgOk": "下载", // confirm dialog button | 4
  "assets.vanillaOp": "下载 Minecraft {version} 客户端", // op title | 20

  // ---------- diff ----------
  "diff.descStaged": "已暂存", // tab description and badge for an index diff | 4
  "diff.descWork": "工作区", // tab description and badge for a working-tree diff | 4
  "diff.noLonger": "此文件在该侧已无更改。", // diff tab when the change disappeared | 20
  "diff.binary": "二进制文件，无法显示文本差异。", // binary non-image file | 20
  "diff.truncated": "差异过大，仅显示部分内容。", // truncated diff banner | 20
  "diff.cut": "为保证流畅，后续行已省略。", // client-side line cap note | 20
  "diff.empty": "没有可显示的内容差异。", // diff with no hunks | 16
  "diff.renameOnly": "仅重命名，内容无变化。", // rename without content change | 16
  "diff.img.side": "并排", // image diff mode | 3
  "diff.img.swipe": "滑动", // image diff mode | 3
  "diff.img.onion": "洋葱皮", // image diff mode | 4
  "diff.img.head": "HEAD", // label of the old image | 6
  "diff.img.work": "工作区", // label of the new image | 4
  "diff.img.none": "不存在", // placeholder when one side is missing | 4
  "diff.img.resized": "尺寸 {from} → {to}", // image size change info | 16
  "diff.img.changedPx": "{n} 个像素有变化", // changed pixel count | 10

  // ---------- commit detail ----------
  "commit.crumb": "提交", // breadcrumb of commit tab | 4
  "commit.fullSha": "完整 SHA", // tooltip on the full sha | 6
  "commit.parents": "父提交", // label before parent shas | 4
  "commit.unpushed": "尚未推送", // badge when commit is outgoing | 5
  "commit.incoming": "待拉取", // badge when commit is incoming | 4
  "commit.noDiff": "此提交没有可显示的差异。", // empty commit diff | 16

  // ---------- push preview ----------
  "push.tab": "推送预览", // tab label and breadcrumb | 5
  "push.title": "推送预览", // page heading | 6
  "push.refresh": "刷新预览", // button | 5
  "push.ab": "↑{ahead} 待推送 · ↓{behind} 待拉取", // route summary | 14
  "push.loading": "正在生成推送预览…", // loading line | 10
  "push.staleHead": "HEAD 已变更，正在刷新预览；刷新完成前不可推送。", // banner when preview is stale | 30
  "push.blocked": "当前无法推送", // warning banner title | 8
  "push.pullFirst": "先拉取 ↓{n}", // button in warning banner | 6
  "push.fetch": "获取", // button in warning banner | 4
  "push.problems": "查看问题", // button in warning banner | 5
  "push.commits": "将要推送的 {n} 个提交", // list heading | 12
  "push.nothing": "没有需要推送的提交。", // empty list | 12
  "push.confirm": "确认推送 {n} 个提交到 {target}", // the big confirm button | 20
  "push.pushing": "正在推送…", // confirm button while pushing | 6
  "push.note": "推送前，后端会再次校验 HEAD（{head}）与远端是否变化，绝不强制推送。", // note under confirm button | 40
  "push.op": "推送 {n} 个提交到 {target}", // op title | 20

  // ---------- asset preview tab ----------
  "assets.type.texture": "材质", // asset type badge / tab description | 4
  "assets.type.model": "模型", // asset type badge / tab description | 4
  "assets.type.item": "物品定义", // asset type badge / tab description | 5
  "assets.type.blockstate": "方块状态", // asset type badge / tab description | 5
  "assets.layout.tex": "2D", // layout switch | 4
  "assets.layout.3d": "3D", // layout switch | 4
  "assets.layout.split": "分屏", // layout switch | 4
  "assets.notFound": "资源索引中未找到 {id}", // error | 30
  "assets.itemNoModel": "物品定义 {id} 未指向模型", // error | 30
  "assets.missing": "{n} 项缺失：", // missing strip title | 8
  "assets.missingVanilla": "这些通常是原版 {version} 的材质或父模型；下载原版客户端后即可显示。缺失的面按 Minecraft 惯例显示为紫黑格。", // missing strip hint | 60
  "assets.vanillaButton": "下载原版材质…", // button in missing strip (opens confirmation) | 8
  "assets.variant": "变体", // blockstate variant picker label | 4
  "assets.variantDefault": "（默认）", // name of the unnamed variant | 5
  "assets.usedBy": "使用此材质的模型", // texture → model picker label | 9
  "assets.entityNote": "实体按 64×64 人形（僵尸/玩家）布局渲染", // note above entity preview | 25
  "assets.modelTextures": "模型材质", // texture strip label | 5
  "assets.source.repo": "仓库", // texture source tooltip | 4
  "assets.source.vanilla": "原版", // texture source tooltip | 4
  "assets.source.missing": "缺失", // texture source tooltip | 4
  "assets.chain": "继承链：", // model parent chain label | 5
  "assets.tex.zoomIn": "放大（滚轮）", // 2D tool tooltip | 8
  "assets.tex.zoomOut": "缩小（滚轮）", // 2D tool tooltip | 8
  "assets.tex.zoom": "缩放倍数", // zoom select tooltip | 5
  "assets.tex.fit": "适合窗口", // 2D tool tooltip | 5
  "assets.tex.grid": "像素网格", // 2D tool tooltip | 5
  "assets.tex.checker": "透明棋盘格", // 2D tool tooltip | 6
  "assets.tex.play": "播放动画", // animation tool tooltip | 5
  "assets.tex.pause": "暂停动画", // animation tool tooltip | 5
  "assets.tex.prev": "上一帧", // animation tool tooltip | 4
  "assets.tex.next": "下一帧", // animation tool tooltip | 4
  "assets.tex.scrub": "动画帧", // frame scrubber aria | 4
  "assets.tex.frame": "帧 {i}/{n}（第 {index} 格）", // frame label | 14
  "assets.tex.size": "{w}×{h}", // size in info line | 2
  "assets.tex.pixel": "像素 ({x}, {y})", // hovered pixel coordinates | 7
  "assets.tex.hoverHint": "将鼠标移到像素上查看颜色", // info line hint | 14
  "assets.view.gui": "GUI", // 3D view preset | 4
  "assets.view.iso": "等轴", // 3D view preset | 3
  "assets.view.front": "正面", // 3D view preset | 3
  "assets.view.side": "侧面", // 3D view preset | 3
  "assets.view.top": "顶部", // 3D view preset | 3
  "assets.view.grid": "地面网格", // 3D toggle tooltip | 5
  "assets.view.animate": "播放材质动画", // 3D toggle tooltip | 7
  "assets.view.shot": "截图（保存 PNG）", // 3D button tooltip | 10
  "assets.view.canvas": "可交互的 3D 预览", // canvas aria label | 10
  "assets.view.hint": "拖动旋转，右键或 Shift 平移，滚轮缩放，双击复位", // footer hint under 3D view | 35
  "assets.view.stub": "占位渲染器：mcrender.js 未就绪，仅显示首张材质", // footer when the stub renderer is used | 31
  "assets.stubLabel": "占位渲染器", // label drawn on the stub canvas | 6

  // ---------- members (humans) and their agents ----------
  "members.agentCount": "{n} 个 Agent", // count of agents under a member | 8
  "members.commits7d": "7 天 {n} 次提交", // agent commits in the last 7 days | 8
  "members.withAgentsTip": "{person}，通过 {agents}", // tooltip of a human avatar with agent badges | 20
  "members.unassignedShort": "未归属", // small marker next to an agent with no known human | 3
  "members.unassignedTip": "无法确定是谁运行了 {agent}", // tooltip on the unassigned marker | 20
  "members.unassignedTitle": "未归属的 Agent 工作", // group title for unassignedAgents | 13
  "members.unassignedHint": "让 Agent 在提交里加上 {trailer} 尾注，或在 {file} 的 {key} 中为它指定负责人。", // hint under the unassigned group | 50
  "team.members": "成员", // team pane title (humans only) | 4
  "module.viaAgents": "通过 {agents}", // contributor row: agents with their commit counts | 20

  // ---------- account & login ----------
  "account.tab": "账号与登录", // tab label and breadcrumb | 6
  "account.title": "账号与登录", // settings page heading | 6
  "account.sub": "这些设置只保存在本机（local.json 与 .secrets/），不会提交到仓库。", // settings page sub heading | 43
  "account.unsupported": "后端没有提供账号信息（State.auth）。", // when the backend predates v2 | 24
  "account.refreshFailed": "刷新账号列表失败", // toast | 10
  "account.method.gcm": "Git 凭据管理器", // auth method badge | 9
  "account.method.token": "令牌", // auth method badge | 4
  "account.method.none": "未配置", // auth method badge | 4
  "account.sb.none": "未登录", // status bar account item when nothing is set | 4
  "account.sb.tipAccount": "GitHub 账号：{name}（{method}）", // status bar account tooltip line | 24
  "account.sb.tipNone": "还没有选择 GitHub 账号，点击设置", // status bar account tooltip line | 20
  "account.gcm.hint": "选择本机 Git 凭据管理器里已登录的账号，控制台的所有 git 操作都会以它的身份访问 GitHub。", // section hint | 52
  "account.gcm.none": "凭据管理器里还没有已登录的 GitHub 账号。", // empty account list | 24
  "account.gcm.current": "当前使用中", // account row sub text | 6
  "account.gcm.available": "已在本机登录", // account row sub text | 7
  "account.gcm.inUse": "使用中", // badge on the selected account | 4
  "account.gcm.use": "使用此账号", // button on other accounts | 6
  "account.gcm.refresh": "刷新列表", // button | 5
  "account.login.button": "登录新账号…", // button (opens a browser) | 7
  "account.login.waiting": "正在等待浏览器中的 GitHub 登录…", // waiting banner title | 20
  "account.login.waitingHint": "已打开 GitHub 授权页面，完成后此处会自动更新；关闭浏览器窗口会取消登录。", // waiting banner hint | 44
  "account.check.never": "尚未检查推送权限", // status line | 10
  "account.check.ok": "可以读取并推送到 {repo}", // status line | 14
  "account.check.denied": "不能推送到这个仓库", // status line | 10
  "account.check.at": "检查于 {time}", // tooltip line | 6
  "account.check.atRel": "检查于 ", // prefix before relative time | 4
  "account.check.button": "检查权限", // button | 5
  "account.check.hint": "只运行 ls-remote 与 push --dry-run，不会改动远端。", // hint next to button | 38
  "account.token.title": "GitHub 令牌（可选）", // settings section title | 13
  "account.token.source.file": "令牌文件", // token source suffix | 8
  "account.token.source.env": "环境变量", // token source suffix | 8
  "account.token.placeholder": "粘贴 GitHub 个人访问令牌（ghp_… 或 github_pat_…）", // token input placeholder | 38
  "account.token.save": "验证并保存", // button | 6
  "account.token.clear": "清除令牌", // button | 5
  "account.token.empty": "请先粘贴令牌", // toast | 8
  "account.identity.hint": "提交时写入的作者名字与邮箱，只对这个仓库生效。邮箱需要与 config.json 中的成员对应，提交才能正确归属。", // hint | 60
  "account.identity.name": "名字", // field label | 4
  "account.identity.email": "邮箱", // field label | 4
  "account.identity.save": "保存到此仓库", // button | 7
  "account.identity.invalid": "请填写名字和有效的邮箱", // toast | 12
  "account.identity.scope.local": "本仓库", // identity scope badge | 4
  "account.identity.scope.global": "来自全局配置", // identity scope badge | 7
  "account.op.select": "切换到 GitHub 账号 {name}", // op title | 20
  "account.op.login": "登录新的 GitHub 账号", // op title | 14
  "account.op.check": "检查 GitHub 推送权限", // op title | 14
  "account.op.token": "验证并保存 GitHub 令牌", // op title | 15
  "account.op.tokenClear": "清除 GitHub 令牌", // op title | 12
  "account.op.identity": "设置本仓库的提交身份", // op title | 10
  "panel.ops.kind.auth": "账号", // op kind label | 4
  "welcome.title": "欢迎使用 {repo} 开发控制台", // first-run heading | 16
  "welcome.sub": "开始之前，请选择你在这台电脑上用于 GitHub 的账号。控制台用它获取、拉取和推送；密码不会经过控制台。", // first-run sub heading | 56
  "welcome.identity": "提交将署名为 {name} <{email}>。", // identity line | 12
  "welcome.change": "修改", // link to the account tab | 4
  "welcome.skip": "稍后设置", // dismiss button | 5
  "welcome.done": "已连接 GitHub", // toast after setup completes | 10

  // ---------- game content (mcgui previews) ----------
  "game.title": "游戏内容", // side bar title and activity tooltip | 6
  "game.openCreative": "打开创造模式物品栏", // view action tooltip | 10
  "game.creative": "创造模式物品栏", // pane title / tab label | 8
  "game.creativeHint": "按游戏内的样子预览物品栏；悬停物品查看提示", // creative tab header hint | 24
  "game.recipes": "配方", // pane title / breadcrumb | 4
  "game.recipeTab": "配方", // recipe tab description | 4
  "game.noTabs": "没有找到创造模式标签页", // empty pane | 12
  "game.noRecipes": "仓库里没有配方", // empty pane | 8
  "game.tabKind.mod": "模组", // badge: tab defined by the mod | 3
  "game.tabKind.inject": "原版", // badge: items injected into a vanilla tab | 3
  "game.type.shaped": "有序合成", // recipe type badge | 5
  "game.type.shapeless": "无序合成", // recipe type badge | 5
  "game.type.smelting": "熔炉", // recipe type badge | 4
  "game.type.blasting": "高炉", // recipe type badge | 4
  "game.type.smoking": "烟熏炉", // recipe type badge | 4
  "game.type.campfire": "营火", // recipe type badge | 4
  "game.type.special": "特殊", // recipe type badge (custom serializer) | 4
  "game.type.other": "其他", // recipe type badge | 4
  "game.anyOf": "{first} 等 {n} 种", // ingredient with alternatives | 8
  "game.summary": "材料：{inputs} → {output}", // text summary under the recipe screen | 6
  "game.special": "特殊配方：由代码动态生成", // banner title for special recipes | 14
  "game.cooking": "加工时间 {s} 秒 · 经验 {xp}", // cooking recipe meta | 14
  "game.recipeMissing": "找不到配方 {id}", // recipe tab when the recipe disappeared | 10
  "game.guiFailed": "无法加载游戏界面预览：{error}", // when mcgui.js fails | 14
  "assets.layout.gui": "GUI 检视", // layout switch for GUI textures | 6
  "assets.entities": "实体", // tree folder | 4
  "assets.entity.model": "模型：{kind}", // entity preview meta | 6
  "assets.entity.scale": "游戏内缩放 ×{scale}", // entity scale badge | 8
  "assets.entity.scaleTip": "实体渲染器设置的缩放；预览按模型原尺寸显示", // tooltip on the scale badge | 24
  "assets.entity.height": "游戏内身高约 {h} 格", // entity height note | 10
  "assets.type.entity": "实体", // asset type badge / tab description | 4
  "diff.img.index": "暂存区", // label of the staged image | 4

  // ---------- members v2 (agents as second level, module squares) ----------
  "dashboard.who.colAgents": "他的 Agent", // column label for the agent cards | 8
  "members.noAgents": "没有正在运行的 Agent", // right column when a member has no agents | 13
  "members.squaresAria": "{n} 个 Agent 正在处理此模块", // aria label of the agent squares | 16
  "members.squareTip": "{agent} · {person} 的 Agent", // tooltip on one agent square | 11
  "members.squareTipUnassigned": "{agent} · 未归属", // tooltip on an unassigned agent square | 6
  "members.agentsWorking": "{n} 个 Agent 正在处理", // module header next to the squares | 13

  // ---------- task workflow (v4) ----------
  "tf.typeTip": "任务分类", // tooltip on the type chip | 4
  "tf.type.feature": "新功能", // task type | 4
  "tf.type.bug": "修 bug", // task type | 5
  "tf.type.optimize": "优化", // task type | 4
  "tf.type.texture": "材质", // task type | 4
  "tf.type.model": "模型", // task type | 4
  "tf.type.copy": "文案", // task type | 4
  "tf.type.audio": "音效", // task type | 4
  "tf.type.balance": "平衡", // task type | 4
  "tf.type.gameplay": "玩法机制", // task type | 4
  "tf.type.infra": "工程", // task type | 4
  "tf.prio.P0": "P0 紧急阻塞", // priority tooltip / picker | 7
  "tf.prio.P1": "P1 高", // priority tooltip / picker | 4
  "tf.prio.P2": "P2 中", // priority tooltip / picker | 4
  "tf.prio.P3": "P3 低", // priority tooltip / picker | 4
  "tf.guard.token": "需要 GitHub 令牌（Issues 与拉取请求读写）才能操作任务", // disabled-action tooltip | 34
  "tf.guard.done": "任务已完成", // disabled-action tooltip | 6
  "tf.guard.mine": "你已经认领了这个任务", // disabled-action tooltip | 12
  "tf.guard.claimState": "只能认领待办或进行中的任务", // disabled-action tooltip | 14
  "tf.guard.unclaim": "只能放弃自己认领、进行中的任务", // disabled-action tooltip | 16
  "tf.guard.running": "agent 正在运行，结束后才能操作", // disabled-action tooltip | 18
  "tf.guard.submit": "只有进行中的任务可以提交", // disabled-action tooltip | 14
  "tf.guard.reviewOnly": "只有待人工确认的任务可以操作", // disabled-action tooltip | 14
  "tf.guard.runMine": "先认领这个任务，才能派给 agent", // disabled-action tooltip | 18
  "tf.guard.runState": "只有进行中的任务可以派给 agent", // disabled-action tooltip | 18
  "tf.panel": "任务详情与讨论", // aria label of the task drawer | 8
  "tf.composer": "写下讨论内容…（会作为评论发到任务的 GitHub 议题）", // comment box placeholder | 29
  "tf.composerHint": "纯文本，所有成员可见", // hint next to send button | 10
  "tf.send": "发表评论", // send button | 4
  "tf.gone": "这个任务已不在清单中。", // drawer when task disappeared | 12
  "tf.noIssue": "尚无议题（第一次操作时创建）", // meta line | 14
  "tf.prState.open": "打开", // PR state | 3
  "tf.prState.closed": "已关闭", // PR state | 3
  "tf.prState.merged": "已合并", // PR state | 3
  "tf.claimedBy": "{name} 已认领", // claimer line | 6
  "tf.unclaimed": "无人认领", // meta line | 4
  "tf.approvedBy": "由 {name} 确认完成", // meta line | 8
  "tf.readOnly": "当前没有 GitHub 令牌，任务只能查看，不能讨论、认领或提交。", // read-only banner | 33
  "tf.readOnlyLink": "去设置令牌", // link to the account tab | 5
  "tf.reviewTitle": "待人工确认", // attention banner title | 5
  "tf.reviewHint": "agent 或成员已提交成果。任何成员检查后都可以「确认完成」或「驳回」。", // attention banner text | 37
  "tf.act.claim": "认领", // action button | 4
  "tf.act.unclaim": "放弃", // action button | 4
  "tf.act.run": "派给 agent", // action button | 8
  "tf.act.runOk": "开始运行", // dispatch dialog confirm | 4
  "tf.act.submit": "提交", // action button | 4
  "tf.act.reject": "驳回", // action button | 4
  "tf.act.approve": "确认完成", // action button | 4
  "tf.act.meta": "改分类/紧急度", // action button | 7
  "tf.act.plan": "编辑计划", // action button: roadmap owner/agent editor | 4
  "tf.act.planTip": "修改 roadmap.json 里的负责人与 Agent（需要提交推送）", // tooltip | 36
  "tf.act.new": "新建任务", // board button | 4
  "tf.act.create": "创建", // new-task dialog confirm | 4
  "tf.boardHint": "点击任务卡讨论、认领、提交或确认", // kanban hint | 18
  "tf.cardTip": "{title}\n点击打开任务：讨论、认领、提交、确认", // task card tooltip | 22
  "tf.noComments": "还没有讨论。", // empty thread | 8
  "tf.kind.claim": "认领", // comment kind badge | 4
  "tf.kind.submit": "提交", // comment kind badge | 4
  "tf.kind.reject": "驳回", // comment kind badge | 4
  "tf.kind.approve": "确认完成", // comment kind badge | 4
  "tf.dlg.submit": "提交任务", // dialog title | 6
  "tf.dlg.pr": "PR 编号", // field label | 5
  "tf.dlg.prPh": "可选，例如 12", // field placeholder | 8
  "tf.dlg.note": "说明", // field label | 4
  "tf.dlg.notePh": "可选：做了什么、需要确认什么", // field placeholder | 16
  "tf.dlg.submitNote": "提交后任务显示为「待人工确认」，任何成员都可以确认完成或驳回。", // dialog note | 34
  "tf.dlg.reject": "驳回任务", // dialog title | 6
  "tf.dlg.reason": "理由", // field label | 4
  "tf.dlg.reasonPh": "必填：哪里需要修改", // field placeholder | 10
  "tf.dlg.approve": "确认完成", // dialog title | 6
  "tf.dlg.approveBody": "将由 {name} 确认「{task}」已完成，并关闭议题 {issue}。这一步只能由人来做，agent 无法替你确认。", // dialog body | 50
  "tf.dlg.approveOk": "以 {name} 的身份确认完成", // dialog confirm | 12
  "tf.dlg.meta": "修改分类与紧急度", // dialog title | 8
  "tf.dlg.type": "分类", // field label | 4
  "tf.dlg.prio": "紧急度", // field label | 4
  "tf.dlg.new": "新建任务", // dialog title | 6
  "tf.dlg.title": "标题", // field label | 4
  "tf.dlg.titlePh": "一句话说明要做什么", // field placeholder | 10
  "tf.dlg.desc": "描述", // field label | 4
  "tf.dlg.descPh": "可选：背景、验收标准、相关文件", // field placeholder | 16
  "tf.dlg.run": "派给 agent", // dispatch dialog title | 8
  "tf.dlg.instructions": "指令", // field label | 4
  "tf.dlg.instructionsPh": "告诉 agent 具体要做什么、注意什么（任务标题、模块与规则会自动带上）", // field placeholder | 37
  "tf.dlg.runNote": "agent 在独立的 git 工作目录和分支中运行，不会改动你的工作区，也无法确认完成。成功并产生提交后会自动推送、开 PR，并把任务转为「待人工确认」。", // dispatch note | 80
  "tf.dlg.discard": "丢弃工作目录？", // dialog title | 8
  "tf.dlg.discardBody": "会删除这次运行的 git 工作目录（未推送的提交会丢失）。", // dialog body | 30
  "tf.op.claim": "认领：{task}", // op title | 30
  "tf.op.unclaim": "放弃：{task}", // op title | 30
  "tf.op.comment": "评论：{task}", // op title | 30
  "tf.op.submit": "提交：{task}", // op title | 30
  "tf.op.reject": "驳回：{task}", // op title | 30
  "tf.op.approve": "确认完成：{task}", // op title | 30
  "tf.op.meta": "修改分类/紧急度：{task}", // op title | 30
  "tf.op.new": "在 {module} 新建任务", // op title | 20
  "tf.op.run": "派给 {runner}：{task}", // op title | 30
  "tf.op.cancel": "停止 agent 运行", // op title | 11
  "tf.op.push": "推送运行分支并开 PR", // op title | 12
  "tf.op.discard": "丢弃运行工作目录", // op title | 10
  "tf.run.status.running": "运行中", // run status | 4
  "tf.run.status.succeeded": "已完成", // run status | 4
  "tf.run.status.failed": "失败", // run status | 4
  "tf.run.status.cancelled": "已停止", // run status | 4
  "tf.run.openLog": "查看运行日志", // drawer button | 6
  "tf.run.noRunners": "没有可用的运行器（在 config.json / local.json 的 runners 中配置）", // dispatch empty | 50
  "tf.run.readOnly": "只读", // runner badge | 3
  "tf.run.unavailable": "本机找不到这个命令", // runner warning | 10
  "tf.run.crumb": "agent 运行", // breadcrumb | 8
  "tf.run.stop": "停止", // run tab button | 4
  "tf.run.push": "推送并开 PR", // run tab button | 7
  "tf.run.discard": "丢弃工作目录", // run tab button | 6
  "tf.run.commits": "{n} 个提交", // run meta | 6
  "tf.run.started": "开始于 ", // run meta prefix | 4
  "tf.run.autoSubmitted": "已自动提交：任务进入「待人工确认」", // banner after a successful run | 18
  "tf.run.noSubmit": "运行失败或没有产生提交，任务保持「进行中」；查看下面的日志了解原因。", // banner | 36
  "tf.run.truncated": "…（前面的日志已省略）", // log prefix when truncated | 12
  "tf.run.runningTitle": "正在运行", // team view sub heading | 4

  // ---------- project graph (graph-view.js) ----------
  "graph.title": "工程视图", // project graph view (title) | 4
  "graph.summary": "{branches} 个分支 · {active} 个进行中", // project graph view (summary) | 12
  "graph.summary.review": "{n} 个待人工确认", // project graph view (summary.review) | 7
  "graph.summary.running": "{n} 个 agent 运行中", // project graph view (summary.running) | 12
  "graph.filter.all": "全部工程", // project graph view (filter.all) | 4
  "graph.filter.groupTip": "只看涉及「{name}」的分支（可多选）", // project graph view (filter.groupTip) | 14
  "graph.toggle.merged": "显示已合并", // project graph view (toggle.merged) | 5
  "graph.toggle.stale": "显示陈旧分支", // project graph view (toggle.stale) | 6
  "graph.legend.commit": "提交", // project graph view (legend.commit) | 4
  "graph.legend.merge": "合并提交", // project graph view (legend.merge) | 4
  "graph.legend.squash": "压缩合并", // project graph view (legend.squash) | 4
  "graph.legend.lane": "线色 = 主工程", // project graph view (legend.lane) | 8
  "graph.legend.agent": "Agent", // project graph view (legend.agent) | 5
  "graph.main.default": "默认分支", // project graph view (main.default) | 4
  "graph.main.count": "{n} 个提交", // project graph view (main.count) | 4
  "graph.main.older": "更早的历史未显示", // project graph view (main.older) | 8
  "graph.aheadBehind.tip": "领先 {base} {ahead} 个提交，落后 {behind} 个", // project graph view (aheadBehind.tip) | 14
  "graph.pr.open": "待合并", // project graph view (pr.open) | 4
  "graph.pr.merged": "已合并", // project graph view (pr.merged) | 4
  "graph.pr.closed": "已关闭", // project graph view (pr.closed) | 4
  "graph.pr.badge": "PR #{n} {state}", // project graph view (pr.badge) | 5
  "graph.pr.short": "PR #{n}", // project graph view (pr.short) | 4
  "graph.ci.label": "CI", // project graph view (ci.label) | 4
  "graph.ci.success": "CI 通过", // project graph view (ci.success) | 5
  "graph.ci.failure": "CI 失败", // project graph view (ci.failure) | 5
  "graph.ci.pending": "CI 运行中", // project graph view (ci.pending) | 6
  "graph.task.review": "待人工确认", // project graph view (task.review) | 5
  "graph.task.doing": "进行中", // project graph view (task.doing) | 4
  "graph.task.todo": "待办", // project graph view (task.todo) | 4
  "graph.task.blocked": "受阻", // project graph view (task.blocked) | 4
  "graph.task.done": "已完成", // project graph view (task.done) | 4
  "graph.task.badge": "任务{status}", // project graph view (task.badge) | 4
  "graph.task.tip": "任务 {module}/{task}：{status}（点击查看）", // project graph view (task.tip) | 11
  "graph.run.running": "{runner} 运行中", // project graph view (run.running) | 4
  "graph.run.failed": "{runner} 运行失败", // project graph view (run.failed) | 5
  "graph.run.tip": "本机 agent 运行 {id}，开始于 {time}", // project graph view (run.tip) | 17
  "graph.state.merged": "已合并 {date}", // project graph view (state.merged) | 4
  "graph.state.stale": "陈旧 · {days} 天无提交", // project graph view (state.stale) | 10
  "graph.state.deleted": "分支已删除", // project graph view (state.deleted) | 5
  "graph.unassigned": "未归属", // project graph view (unassigned) | 4
  "graph.unassignedTip": "无法确定是谁运行的 agent", // project graph view (unassignedTip) | 15
  "graph.agentTip": "{name}（Agent）", // project graph view (agentTip) | 7
  "graph.merge.row": "合并", // project graph view (merge.row) | 4
  "graph.squash.chip": "压缩合并", // project graph view (squash.chip) | 4
  "graph.base.older": "分叉点早于显示范围", // project graph view (base.older) | 9
  "graph.lastCommit": "最近提交 {time}", // project graph view (lastCommit) | 5
  "graph.branchTip": "{name}（点击查看分支详情）", // project graph view (branchTip) | 10
  "graph.today": "今天", // project graph view (today) | 4
  "graph.yesterday": "昨天", // project graph view (yesterday) | 4
  "graph.weekdays": "日一二三四五六", // project graph view (weekdays) | 7
  "graph.date.md": "{m}月{d}日", // project graph view (date.md) | 4
  "graph.date.day": "{date} 周{wd}", // project graph view (date.day) | 4
  "graph.time.now": "刚刚", // project graph view (time.now) | 4
  "graph.time.min": "{n} 分钟前", // project graph view (time.min) | 4
  "graph.time.hour": "{n} 小时前", // project graph view (time.hour) | 4
  "graph.time.day": "{n} 天前", // project graph view (time.day) | 4
  "graph.empty": "没有符合筛选条件的分支", // project graph view (empty) | 11
  "graph.side.hint": "工程视图用分支图展示 main 与各分支涉及哪些工程、PR 与任务状态。", // side bar text of the graph view | 36
  "graph.side.open": "打开工程视图", // side bar button | 6
  // ---------- plan changes (v7) ----------
  "plan.dirty": "计划有未提交的修改（{files}）", // banner title in SCM view and module tab | 14
  "plan.dirtyHint": "main 只接受 PR：计划修改会在独立分支上开 PR，CI 通过后自动合并，不会动你的工作区。", // banner hint | 48
  "plan.submit": "提交计划修改", // banner / dialog button | 6
  "plan.pr": "计划 PR #{n}", // link to the plan PR | 7
  "plan.prState.open": "待合并", // plan PR state | 3
  "plan.prState.merged": "已合并", // plan PR state | 3
  "plan.prState.closed": "已关闭", // plan PR state | 3
  "plan.autoMerge": "已开启自动合并", // plan PR note | 7
  "plan.noAutoMerge": "未能开启自动合并：请仓库管理员开启 Allow auto-merge", // plan PR hint | 34
  "plan.sb": "计划 PR #{n} 待合并", // status bar item while the plan PR is open | 11
  "plan.sbTipAuto": "计划修改 PR #{n}：CI 通过后自动合并", // status bar tooltip | 20
  "plan.sbTipManual": "计划修改 PR #{n}：需要手动合并（仓库未开启自动合并）", // status bar tooltip | 27
  "plan.dlgTitle": "提交计划修改", // dialog title | 6
  "plan.dlgMessage": "说明", // dialog field label | 4
  "plan.dlgPlaceholder": "可选：例如「调整风车任务的紧急度」", // dialog placeholder | 18
  "plan.dlgNote": "会从 GitHub 上的 main 新建临时分支，只带上计划文件，提交时附加 {trailer}，开 PR 并开启自动合并。", // dialog note | 53
  "plan.op": "提交计划修改", // op title | 6

  // ---------- gameplay mechanics (mechanics-view.js) ----------
  "mechanics.title": "玩法机制", // gameplay mechanics view (title) | 4
  "mechanics.subtitle": "从数据文件与 Java 代码静态提取，只列出能确定的事实", // gameplay mechanics view (subtitle) | 28
  "mechanics.search": "搜索物品、事件、生物、标签、配置…", // gameplay mechanics view (search) | 17
  "mechanics.filter.all": "全部模块", // gameplay mechanics view (filter.all) | 4
  "mechanics.filter.modules": "模块", // gameplay mechanics view (filter.modules) | 4
  "mechanics.filter.namespaces": "命名空间", // gameplay mechanics view (filter.namespaces) | 4
  "mechanics.filter.title": "按模块或命名空间筛选", // gameplay mechanics view (filter.title) | 10
  "mechanics.sec.loot": "掉落", // gameplay mechanics view (sec.loot) | 4
  "mechanics.sec.code": "事件与机制", // gameplay mechanics view (sec.code) | 5
  "mechanics.sec.mobs": "生物", // gameplay mechanics view (sec.mobs) | 4
  "mechanics.sec.food": "食物", // gameplay mechanics view (sec.food) | 4
  "mechanics.sec.tags": "标签", // gameplay mechanics view (sec.tags) | 4
  "mechanics.sec.adv": "进度", // gameplay mechanics view (sec.adv) | 4
  "mechanics.sec.config": "配置项", // gameplay mechanics view (sec.config) | 4
  "mechanics.hint.loot": "概率为每次抽取的最终概率，已计入权重与 random_chance 条件", // gameplay mechanics view (hint.loot) | 36
  "mechanics.hint.code": "来自 Java 事件处理器与 tick 逻辑", // gameplay mechanics view (hint.code) | 22
  "mechanics.hint.mobs": "属性来自 createAttributes()，AI 目标按优先级排序（数字越小越优先）", // gameplay mechanics view (hint.mobs) | 44
  "mechanics.hint.food": "1 个鸡腿 = 2 点饥饿值；饱和度 = 饥饿值 × 饱和系数 × 2", // gameplay mechanics view (hint.food) | 35
  "mechanics.hint.tags": "展开查看解析后的全部成员", // gameplay mechanics view (hint.tags) | 12
  "mechanics.hint.adv": "父进度 → 子进度，点击节点打开 JSON", // gameplay mechanics view (hint.adv) | 21
  "mechanics.hint.config": "ModConfigSpec 中声明的默认值", // gameplay mechanics view (hint.config) | 21
  "mechanics.empty": "无匹配项", // gameplay mechanics view (empty) | 4
  "mechanics.noData": "暂无数据", // gameplay mechanics view (noData) | 4
  "mechanics.unfiltered": "此分区数据不含模块信息，未按模块筛选", // gameplay mechanics view (unfiltered) | 18
  "mechanics.countOf": "{n}/{total}", // gameplay mechanics view (countOf) | 4
  "mechanics.openSource": "打开源码 {loc}", // gameplay mechanics view (openSource) | 5
  "mechanics.source": "源码", // gameplay mechanics view (source) | 4
  "mechanics.loot.pool": "池 {n}", // gameplay mechanics view (loot.pool) | 4
  "mechanics.loot.rolls": "抽取 {rolls} 次", // gameplay mechanics view (loot.rolls) | 5
  "mechanics.loot.totalWeight": "总权重 {w}", // gameplay mechanics view (loot.totalWeight) | 4
  "mechanics.loot.weightTip": "权重 {w} / {total}", // gameplay mechanics view (loot.weightTip) | 6
  "mechanics.loot.chanceTip": "每次抽取的概率 {p}", // gameplay mechanics view (loot.chanceTip) | 8
  "mechanics.loot.empty": "空（不掉落）", // gameplay mechanics view (loot.empty) | 6
  "mechanics.loot.code": "代码掉落", // gameplay mechanics view (loot.code) | 4
  "mechanics.loot.codeTag": "Java", // gameplay mechanics view (loot.codeTag) | 4
  "mechanics.loot.noChance": "概率未知", // gameplay mechanics view (loot.noChance) | 4
  "mechanics.loot.type.entity": "生物", // gameplay mechanics view (loot.type.entity) | 4
  "mechanics.loot.type.block": "方块", // gameplay mechanics view (loot.type.block) | 4
  "mechanics.loot.type.chest": "箱子", // gameplay mechanics view (loot.type.chest) | 4
  "mechanics.loot.type.fishing": "钓鱼", // gameplay mechanics view (loot.type.fishing) | 4
  "mechanics.loot.type.gift": "赠礼", // gameplay mechanics view (loot.type.gift) | 4
  "mechanics.loot.type.archaeology": "考古", // gameplay mechanics view (loot.type.archaeology) | 4
  "mechanics.loot.type.equipment": "装备", // gameplay mechanics view (loot.type.equipment) | 4
  "mechanics.loot.type.shearing": "剪毛", // gameplay mechanics view (loot.type.shearing) | 4
  "mechanics.kind.event": "事件", // gameplay mechanics view (kind.event) | 4
  "mechanics.kind.drop": "掉落", // gameplay mechanics view (kind.drop) | 4
  "mechanics.kind.interaction": "交互", // gameplay mechanics view (kind.interaction) | 4
  "mechanics.kind.tick": "定时", // gameplay mechanics view (kind.tick) | 4
  "mechanics.kind.other": "其他", // gameplay mechanics view (kind.other) | 4
  "mechanics.mob.preview": "3D 预览", // gameplay mechanics view (mob.preview) | 5
  "mechanics.mob.spawn": "生成", // gameplay mechanics view (mob.spawn) | 4
  "mechanics.mob.goals": "行为目标", // gameplay mechanics view (mob.goals) | 4
  "mechanics.mob.targets": "攻击目标", // gameplay mechanics view (mob.targets) | 4
  "mechanics.mob.noTargets": "无目标选择器", // gameplay mechanics view (mob.noTargets) | 6
  "mechanics.mob.noGoals": "未找到 AI 目标", // gameplay mechanics view (mob.noGoals) | 9
  "mechanics.mob.hearts": "{n} 颗心", // gameplay mechanics view (mob.hearts) | 4
  "mechanics.mob.blocks": "{v} 格", // gameplay mechanics view (mob.blocks) | 4
  "mechanics.mob.ref": "参考 僵尸：{v}", // gameplay mechanics view (mob.ref) | 6
  "mechanics.mob.priority": "优先级 {n}", // gameplay mechanics view (mob.priority) | 4
  "mechanics.attr.max_health": "生命值", // gameplay mechanics view (attr.max_health) | 4
  "mechanics.attr.movement_speed": "移动速度", // gameplay mechanics view (attr.movement_speed) | 4
  "mechanics.attr.attack_damage": "攻击伤害", // gameplay mechanics view (attr.attack_damage) | 4
  "mechanics.attr.armor": "护甲", // gameplay mechanics view (attr.armor) | 4
  "mechanics.attr.armor_toughness": "护甲韧性", // gameplay mechanics view (attr.armor_toughness) | 4
  "mechanics.attr.follow_range": "追踪范围", // gameplay mechanics view (attr.follow_range) | 4
  "mechanics.attr.knockback_resistance": "击退抗性", // gameplay mechanics view (attr.knockback_resistance) | 4
  "mechanics.attr.attack_knockback": "攻击击退", // gameplay mechanics view (attr.attack_knockback) | 4
  "mechanics.attr.attack_speed": "攻击速度", // gameplay mechanics view (attr.attack_speed) | 4
  "mechanics.attr.flying_speed": "飞行速度", // gameplay mechanics view (attr.flying_speed) | 4
  "mechanics.attr.swim_speed": "游泳速度", // gameplay mechanics view (attr.swim_speed) | 4
  "mechanics.attr.step_height": "跨越高度", // gameplay mechanics view (attr.step_height) | 4
  "mechanics.attr.scale": "体型", // gameplay mechanics view (attr.scale) | 4
  "mechanics.attr.gravity": "重力", // gameplay mechanics view (attr.gravity) | 4
  "mechanics.attr.jump_strength": "跳跃力度", // gameplay mechanics view (attr.jump_strength) | 4
  "mechanics.attr.luck": "幸运", // gameplay mechanics view (attr.luck) | 4
  "mechanics.food.nutrition": "饥饿值", // gameplay mechanics view (food.nutrition) | 4
  "mechanics.food.saturation": "饱和度", // gameplay mechanics view (food.saturation) | 4
  "mechanics.food.satTip": "饱和系数 {m} × 饥饿值 {n} × 2 = {s}", // gameplay mechanics view (food.satTip) | 19
  "mechanics.food.modifier": "系数 {m}", // gameplay mechanics view (food.modifier) | 4
  "mechanics.food.alwaysEdible": "饱食也可吃", // gameplay mechanics view (food.alwaysEdible) | 5
  "mechanics.food.noEffects": "无附加效果", // gameplay mechanics view (food.noEffects) | 5
  "mechanics.tag.kind.item": "物品", // gameplay mechanics view (tag.kind.item) | 4
  "mechanics.tag.kind.block": "方块", // gameplay mechanics view (tag.kind.block) | 4
  "mechanics.tag.kind.entity_type": "实体", // gameplay mechanics view (tag.kind.entity_type) | 4
  "mechanics.tag.kind.other": "其他", // gameplay mechanics view (tag.kind.other) | 4
  "mechanics.tag.count": "{n} 项", // gameplay mechanics view (tag.count) | 4
  "mechanics.tag.raw": "声明", // gameplay mechanics view (tag.raw) | 4
  "mechanics.adv.criteria": "条件：{list}", // gameplay mechanics view (adv.criteria) | 4
  "mechanics.cfg.key": "键", // gameplay mechanics view (cfg.key) | 4
  "mechanics.cfg.default": "默认值", // gameplay mechanics view (cfg.default) | 4
  "mechanics.cfg.comment": "说明", // gameplay mechanics view (cfg.comment) | 4
  "mechanics.warnings": "提取警告", // gameplay mechanics view (warnings) | 4
  "mechanics.cond.killed_by_player": "玩家击杀", // gameplay mechanics view (cond.killed_by_player) | 4
  "mechanics.cond.random_chance": "随机", // gameplay mechanics view (cond.random_chance) | 4
  "mechanics.cond.random_chance_with_looting": "随机·抢夺加成", // gameplay mechanics view (cond.random_chance_with_looting) | 7
  "mechanics.cond.random_chance_with_enchanted_bonus": "随机·附魔加成", // gameplay mechanics view (cond.random_chance_with_enchanted_bonus) | 7
  "mechanics.cond.survives_explosion": "未被炸毁", // gameplay mechanics view (cond.survives_explosion) | 4
  "mechanics.cond.match_tool": "工具匹配", // gameplay mechanics view (cond.match_tool) | 4
  "mechanics.cond.table_bonus": "附魔加成", // gameplay mechanics view (cond.table_bonus) | 4
  "mechanics.cond.block_state_property": "方块状态", // gameplay mechanics view (cond.block_state_property) | 4
  "mechanics.cond.entity_properties": "实体属性", // gameplay mechanics view (cond.entity_properties) | 4
  "mechanics.cond.damage_source_properties": "伤害来源", // gameplay mechanics view (cond.damage_source_properties) | 4
  "mechanics.cond.location_check": "位置", // gameplay mechanics view (cond.location_check) | 4
  "mechanics.cond.weather_check": "天气", // gameplay mechanics view (cond.weather_check) | 4
  "mechanics.cond.time_check": "时间", // gameplay mechanics view (cond.time_check) | 4
  "mechanics.cond.inverted": "取反", // gameplay mechanics view (cond.inverted) | 4
  "mechanics.side.hint": "从数据文件与 Java 代码静态提取掉落、生物、食物、标签等玩法事实。", // side bar text of the mechanics view | 35
  "mechanics.side.open": "打开玩法机制", // side bar button | 6
  "mechanics.fileLine": "第 {n} 行", // source viewer badge | 4
  "mechanics.fileReadOnly": "只读：工作区中的文件", // source viewer note | 10
  "mechanics.fileMissing": "无法读取这个文件：{error}", // source viewer error | 12

  "mechanics.fileDemo": "演示数据不包含源文件", // source viewer message in demo mode | 10

  // ---------- guided GitHub setup (v8) ----------
  "account.step.n": "第 {n} 步", // step number label | 4
  "account.step.state.ok": "已完成", // step state tooltip | 3
  "account.step.state.warn": "需要处理", // step state tooltip | 4
  "account.step.state.todo": "未完成", // step state tooltip | 3
  "account.step1": "选择或登录 GitHub 账号", // step title | 15
  "account.step2": "开启 GitHub 功能（PR、Issue、任务操作）", // step title | 27
  "account.step3": "检查推送权限", // step title | 6
  "account.step4": "提交署名", // step title | 4
  "account.sum.none": "尚未连接 GitHub：获取、拉取和推送都不可用", // summary card | 24
  "account.sum.gitOnly": "当前：仅 git 模式——任务认领/讨论/确认、PR、Issue 不可用", // summary card | 36
  "account.sum.noPush": "GitHub 功能已开启，但这个账号不能推送到仓库", // summary card | 25
  "account.sum.full": "全部可用：git 同步、PR、Issue 与任务操作", // summary card | 26
  "account.sum.goto": "去第 {n} 步", // summary card button | 5
  "account.cap.git": "获取/拉取", // capability chip | 5
  "account.cap.tasks": "任务操作", // capability chip | 4
  "account.cap.prs": "PR 与 Issue", // capability chip | 10
  "account.cap.push": "推送", // capability chip | 3
  "account.api.why": "任务认领、讨论、确认完成，以及 PR 和 Issue 都需要 GitHub API。推荐直接复用第 1 步的登录。", // step 2 intro | 57
  "account.api.useLogin": "一键使用已登录账号（推荐）", // big primary button | 13
  "account.api.useLoginTip": "从 Git 凭据管理器取出 {name} 的登录，只保存在内存中", // button tooltip | 26
  "account.api.useLoginNote": "复用 {name} 在本机的 GitHub 登录，不需要复制任何令牌；令牌不写入磁盘。", // note under the button | 37
  "account.api.needAccount": "先完成第 1 步：选择一个 GitHub 账号", // tooltip / note when no account | 23
  "account.api.manual": "手动填写令牌", // expander | 6
  "account.api.g1": "打开 {link}（已预填 repo 权限与说明）", // manual guide step | 19
  "account.api.g1Link": "GitHub 新建令牌页面", // manual guide link text | 13
  "account.api.g2": "保持「repo」勾选，有效期按团队约定选择。", // manual guide step | 22
  "account.api.g3": "选 Generate token，复制 ghp_ 开头的令牌。", // manual guide step | 31
  "account.api.g4": "粘贴到下面的框里，格式正确时会立即验证。", // manual guide step | 20
  "account.api.classicOnly": "{repo} 属于个人账号，细粒度令牌（github_pat_）无法访问，请使用经典令牌（ghp_）。", // manual guide note | 45
  "account.api.failed": "开启失败", // hint banner title | 4
  "account.api.on": "已开启：{login}（来源：{source}）", // step 2 status when active | 12
  "account.api.offLogin": "停止使用登录", // button to turn off use-login | 6
  "account.token.source.login": "登录账号", // token source label | 4
  "account.op.useLogin": "使用已登录账号开启 GitHub 功能", // op title | 19
};

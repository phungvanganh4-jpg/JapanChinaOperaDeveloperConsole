// UI copy table: every user-visible string in the console. Look up with t()/th() from ./t.js.
// One entry per line:  "key": "text", // where (one short line) | max Chinese chars
// Placeholders are {name}; keep the same placeholders when rewriting.
export const S = {
  // ---------- common ----------
  "common.appName": "开发控制台", // title bar, after repo name | 8
  "common.appTitle": "{repo} · 开发控制台", // browser tab title | 20
  "common.demo.badge": "演示数据", // badge in title bar and status bar when mock data is shown | 5
  "common.demo.tip": "后端未连接或 ?mock=1：展示 static/mock/ 演示数据，仅本页模拟", // tooltip on the demo badge | 80
  "common.demo.fallback": "无法连接后端（/api/state：{error}），已切至演示数据", // output log line when falling back to mock | 50
  "common.toggleSidebar": "切换侧边栏 (Ctrl+B)", // title bar button tooltip | 14
  "common.togglePanel": "切换面板 (Ctrl+J)", // title bar button tooltip | 14
  "common.opFailed": "操作失败", // toast title when an action throws | 8
  "common.opFailedLog": "{title}失败：{message}", // output log line for a failed op | 40
  "common.done": "已完成", // toast when an op succeeds without a message | 6
  "common.closeToast": "关闭通知", // aria label of toast close button | 6
  "common.notJson": "{path} 未返回 JSON", // error text when backend answers non-JSON | 20
  "common.backendUnreachable": "无法连接后端", // op result when the POST itself fails | 12
  "common.listSep": "、", // separator between names in a list | 1
  "common.unknown": "未知", // placeholder for unknown person | 4
  "common.via": "通过", // "person · via agent" connector | 3
  "common.avatar.agent": "{name}（Agent）", // avatar tooltip for an agent | 20
  "common.avatar.agentEngine": "{name}（Agent · {engine}）", // avatar tooltip for an agent with engine | 30
  "common.openModuleTip": "打开模块「{name}」", // tooltip on module chips | 20
  "common.commitTip": "{sha}（查看提交）", // tooltip on sha chips, shows full sha | 60
  "common.progressTip": "已完成 {done}/{total}（{pct}%）", // tooltip on progress bars | 24
  "common.copy": "复制", // copy button | 4
  "common.copied": "已复制", // toast after copying | 6
  "common.cancel": "取消", // dialog cancel button | 4
  "common.save": "保存", // dialog save button | 4
  "common.refresh": "刷新", // refresh button tooltip | 4
  "common.loading": "加载中…", // loading placeholder | 8
  "common.loadFailed": "加载失败：{error}", // load error line | 40
  "common.human": "人类", // person kind | 4
  "common.agent": "Agent", // person kind | 6
  "common.status.planned": "计划中", // module status badge | 4
  "common.status.active": "进行中", // module status badge | 4
  "common.status.review": "评审中", // module status badge | 4
  "common.status.done": "已完成", // module status badge | 4
  "common.status.blocked": "已阻塞", // module status badge | 4
  "common.task.todo": "待认领", // task status / kanban column | 4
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
  "common.editor.unknownKind": "未知编辑器类型：{kind}", // fallback pane text | 20
  "common.editor.renderFailed": "渲染失败：{error}", // fallback pane text | 40
  "common.sash.sidebar": "拖动调整宽度，双击还原", // sash tooltip | 14
  "common.sash.panel": "拖动调整高度，双击还原", // sash tooltip | 14

  // ---------- activity bar ----------
  "activity.dashboard": "仪表盘", // bottom activity icon tooltip | 6
  "activity.palette": "命令面板", // bottom activity icon aria | 6

  // ---------- status bar ----------
  "status.remoteTip": "{repo}\n{url}\n点击在 GitHub 打开", // remote item tooltip | 60
  "status.branchTip": "当前分支：{branch}\n上游：{upstream}\nHEAD：{sha}", // branch item tooltip | 80
  "status.detached": "游离 {sha}", // branch item when HEAD is detached | 10
  "status.problemsTip": "{errors} 错误，{warnings} 警告（共 {total}）", // problems tooltip | 30
  "status.sync.live": "已同步 GitHub · {time}", // sync state text, live | 16
  "status.sync.stale": "可能过期 · {time}", // sync state text when the last check is too old | 18
  "status.sync.remoteNew": "GitHub 新提交 · 待获取", // remote moved but not fetched yet | 18
  "status.sync.syncing": "同步中…", // sync state text | 8
  "status.sync.offline": "离线 · {time}", // sync state text | 16
  "status.sync.auth": "需登录 GitHub", // sync state text | 12
  "status.sync.error": "同步错误", // sync state text | 8
  "status.sync.reconnecting": "重连中…", // SSE disconnected | 8
  "status.sync.reconnectingTip": "后端连接断开，正在重连", // tooltip | 40
  "status.sync.connecting": "连接中…", // first connection | 8
  "status.sync.tip": "上次检查：{check}\n上次获取：{fetch}\n轮询：每 {n} 秒", // sync state tooltip | 80
  "status.remoteHeadTip": "GitHub {branch} 最新提交\n{sha}\n点击查看", // remote head tooltip | 80
  "status.remoteHeadUnknown": "未获取远端 HEAD", // remote head tooltip when null | 12
  "status.api.none": "API 未启用", // API mode item | 8
  "status.api.error": "API 错误", // API mode item | 8
  "status.api.token": "API {remaining}/{limit}", // API mode item with rate limit | 16
  "status.api.tokenNoRate": "API 已启用", // API mode item without rate info | 8
  "status.api.tipNone": "未配置令牌：PR 与 Issue 不可用", // API tooltip | 40
  "status.api.tipToken": "API 额度将于 {time} 重置", // API tooltip | 40
  "status.versionTip": "状态版本 {v} · {time}", // bell item tooltip | 40
  "status.menu.pull": "拉取（仅快进）↓{n}", // sync menu item | 12
  "status.menu.push": "推送预览… ↑{n}", // sync menu item | 12
  "status.menu.fetch": "获取 origin", // sync menu item | 10
  "status.menu.problems": "查看问题", // sync state menu item | 6

  // ---------- panel ----------
  "panel.tab.output": "输出", // panel tab | 4
  "panel.tab.ops": "Git 操作", // panel tab | 6
  "panel.tab.problems": "问题", // panel tab | 4
  "panel.maximize": "最大化面板", // panel button tooltip | 8
  "panel.restore": "还原面板", // panel button tooltip | 8
  "panel.close": "关闭面板 (Ctrl+J)", // panel button tooltip | 13
  "panel.output.filterTip": "按来源筛选", // output source filter tooltip | 8
  "panel.output.allSources": "全部来源", // output filter option | 6
  "panel.output.clear": "清除输出", // output clear tooltip | 6
  "panel.output.empty": "暂无输出，操作与同步日志显示在此", // empty output | 50
  "panel.ops.clear": "清除已完成操作", // ops clear tooltip | 10
  "panel.ops.empty": "暂无 Git 操作记录", // empty ops list | 60
  "panel.ops.running": "运行中…", // op output placeholder | 6
  "panel.ops.noOutput": "（无输出）", // op output placeholder | 6
  "panel.ops.kind.fetch": "获取", // op kind label | 4
  "panel.ops.kind.pull": "拉取", // op kind label | 4
  "panel.ops.kind.stage": "暂存", // op kind label | 4
  "panel.ops.kind.unstage": "取消暂存", // op kind label | 4
  "panel.ops.kind.commit": "提交", // op kind label | 4
  "panel.ops.kind.push": "推送", // op kind label | 4
  "panel.ops.kind.task": "需求", // op kind label | 4
  "panel.ops.kind.vanilla": "下载", // op kind label | 4
  "panel.prob.none": "无问题，已与 GitHub 同步", // problems empty | 30
  "panel.prob.fetch": "获取", // problem action button | 4
  "panel.prob.retry": "重试", // problem action button | 4
  "panel.prob.pull": "拉取", // problem action button | 4
  "panel.prob.openScm": "源代码管理", // problem action button | 6
  "panel.prob.authSetup": "未选择 GitHub 账号或令牌", // problem when State.auth.needsSetup | 20
  "panel.prob.authSetupHint": "在后端选择 Git 凭据或填写令牌，存至 {file}", // problem hint | 50
  "panel.prob.sse": "后端事件流已断开，重连中", // problem | 30
  "panel.prob.sseHint": "请确认 {cmd} 仍在运行", // problem hint | 50
  "panel.prob.auth": "未登录 GitHub，无法访问远端", // problem | 30
  "panel.prob.authHint": "请运行 {cmd} 或通过 {fetch} 弹窗登录，再点「获取」", // problem hint | 80
  "panel.prob.offline": "离线：无法连接 GitHub", // problem | 20
  "panel.prob.offlineHint": "请检查网络或代理，每 {n} 秒自动重试", // problem hint | 50
  "panel.prob.error": "GitHub 同步失败", // problem | 20
  "panel.prob.errorHint": "请在「输出」面板查看 poller 与 git 日志", // problem hint | 50
  "panel.prob.api": "GitHub API 调用失败", // problem | 20
  "panel.prob.apiHint": "请检查令牌是否过期或缺少 repo 权限", // problem hint | 40
  "panel.prob.rate": "GitHub API 额度不足：{remaining}/{limit}", // problem | 30
  "panel.prob.rateHint": "将于 {time} 重置", // problem hint | 40
  "panel.prob.conflicts": "存在合并冲突", // problem | 20
  "panel.prob.conflictsHint": "请先解决冲突并暂存，再提交推送", // problem hint | 50
  "panel.prob.detached": "HEAD 处于游离状态", // problem | 20
  "panel.prob.detachedHint": "请运行 {cmd} 切回分支", // problem hint | 40
  "panel.prob.diverged": "本地与 {upstream} 已分叉（↑{ahead} ↓{behind}）", // problem | 30
  "panel.prob.divergedHint": "拉取仅支持快进，请运行 {cmd} 后再推送", // problem hint | 50
  "panel.prob.behind": "{upstream} 有 {n} 个新提交", // problem | 30
  "panel.prob.behindHint": "快进拉取以同步 GitHub", // problem hint | 30
  "panel.prob.tracking": "远端 main 已更新，尚未获取", // problem | 30
  "panel.prob.trackingHint": "可立即获取或等待自动同步", // problem hint | 30
  "panel.prob.identity": "Git 身份未关联成员：{name} <{email}>", // problem | 60
  "panel.prob.identityHint": "请在 {file} 的 {key} 中添加此邮箱", // problem hint | 50
  "panel.prob.roadmapLocal": "需求清单来自本地，非 GitHub", // problem | 30
  "panel.prob.roadmapDraft": "需求清单来自默认草稿", // problem | 20
  "panel.prob.roadmapHint": "提交并推送 {file} 以同步到 GitHub", // problem hint | 50

  // ---------- explorer (modules view) ----------
  "explorer.title": "模块", // side bar title and activity tooltip | 6
  "explorer.expandAll": "全部展开", // view action tooltip | 6
  "explorer.collapseAll": "全部折叠", // view action tooltip | 6
  "explorer.dirtyTip": "{n} 个文件有更改", // dirty marker tooltip | 14
  "explorer.empty": "还没有模块", // empty tree | 5

  // ---------- dashboard ----------
  "dashboard.tab": "仪表盘", // dashboard tab label and breadcrumb | 6
  "dashboard.title": "开发进度", // dashboard heading after repo name | 8
  "dashboard.version": "状态版本 {v}", // small meta in dashboard header | 12
  "dashboard.kpi.overall": "总体进度", // KPI tile label | 6
  "dashboard.kpi.tasksDone": "{done}/{total} 需求已完成", // KPI tile sub text | 14
  "dashboard.kpi.segTip": "{status}：{n} 个需求", // tooltip on the overall stacked bar segments | 12
  "dashboard.kpi.modules": "已完成模块", // KPI tile label | 6
  "dashboard.kpi.people": "近 7 天活跃", // KPI tile label | 8
  "dashboard.kpi.peopleUnit": "位成员", // KPI unit after number | 4
  "dashboard.kpi.branches": "进行中分支", // KPI tile label | 7
  "dashboard.kpi.branchesUnit": "条", // KPI unit after number | 2
  "dashboard.kpi.prs": "{n} 个打开的 PR", // KPI foot text | 12
  "dashboard.who.title": "谁在做什么", // card heading | 8
  "dashboard.who.sub": "按认领与分支汇总", // card sub heading | 21
  "dashboard.who.colPerson": "成员与工作", // table column | 8
  "dashboard.who.idle": "未认领需求", // table cell when idle | 8
  "dashboard.who.liveTip": "15 分钟内有活动", // tooltip of green live dot | 12
  "dashboard.sync.match": "已同步 GitHub", // sync card verdict | 11
  "dashboard.sync.catchingUp": "正在追上 GitHub", // sync card verdict when remote moved but not fetched | 11
  "dashboard.sync.mismatch": "未确认与 GitHub 一致", // sync card verdict when offline/error/stale | 15
  "dashboard.sync.remoteHead": "GitHub {branch}", // sync card row label | 14
  "dashboard.sync.trackingHead": "本地跟踪分支", // sync card row label | 7
  "dashboard.sync.lastCheck": "上次检查", // sync card row label | 5
  "dashboard.sync.lastFetch": "上次获取", // sync card row label | 5
  "dashboard.sync.poll": "轮询", // sync card row label | 4
  "dashboard.sync.pollValue": "每 {n} 秒", // sync card row value | 6
  "dashboard.sync.api": "API 状态", // sync card row label | 10
  "dashboard.sync.apiNone": "未启用", // sync card row value | 5
  "dashboard.sync.apiOn": "已启用", // sync card row value | 5
  "dashboard.sync.apiToken": "令牌 · {remaining}/{limit}", // sync card row value | 14
  "dashboard.sync.roadmap": "需求清单", // sync card row label | 5
  "dashboard.sync.roadmap.remote": "来自 GitHub", // roadmap source value | 9
  "dashboard.sync.roadmap.local": "本地工作区", // roadmap source value | 8
  "dashboard.sync.roadmap.draft": "默认草稿", // roadmap source value | 8
  "dashboard.sync.fetch": "立即获取", // sync card button | 5
  "dashboard.modules.title": "模块进度", // section heading | 6
  "dashboard.group.progress": "{done}/{total} 需求 · {pct}%", // group header progress text | 14
  "dashboard.card.dirtyTip": "{n} 个文件有更改", // module card dirty indicator tooltip | 14
  "dashboard.card.prTip": "{n} 个打开的 PR", // module card PR count tooltip | 12
  "dashboard.activity.title": "最近动态", // card heading | 6
  "dashboard.activity.all": "查看全部", // card button | 5
  "dashboard.activity.empty": "暂无动态", // empty activity | 10

  // ---------- command palette ----------
  "palette.tip": "命令面板 (Ctrl+Shift+P)", // tooltip of command center / activity icon | 19
  "palette.centerLabel": "{repo} — 搜索命令、模块与材质", // command center label in title bar | 24
  "palette.placeholder": "输入命令；删 > 搜模块，# 搜材质", // palette input placeholder | 30
  "palette.noMatch": "无匹配结果", // palette empty list | 8
  "palette.foot.cmd": "命令：↑↓ 选择，Enter 执行，Esc 关闭", // palette footer in command mode | 30
  "palette.foot.module": "模块：> 命令，# 材质", // palette footer in module mode | 27
  "palette.foot.asset": "材质、模型、物品定义或方块状态", // palette footer in asset mode | 20
  "palette.moduleDesc": "{done}/{total} 需求", // module item description | 8
  "palette.assetTexture": "材质 · {w}×{h}", // asset item description | 8
  "palette.assetModel": "模型", // asset item description | 4
  "palette.assetBlockstate": "方块状态", // asset item description | 5
  "palette.assetItem": "物品定义", // asset item description | 5
  "palette.cmd.fetch": "Git: 获取", // command | 10
  "palette.cmd.pull": "Git: 拉取（仅快进）", // command | 12
  "palette.cmd.pushPreview": "Git: 推送预览…", // command (never pushes directly) | 12
  "palette.cmd.stageAll": "Git: 暂存所有更改", // command | 12
  "palette.cmd.commit": "Git: 提交…", // command | 18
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
  "palette.demo.sync": "演示: 切换同步状态", // mock-only command | 26
  "palette.demo.api": "演示: 切换 GitHub API 状态", // mock-only command | 25
  "palette.demo.rebase": "演示: 变基本地提交", // mock-only command | 18
  "palette.demo.remote": "演示: 远端 main 有新提交", // mock-only command | 17
  "palette.demo.branch": "演示: Agent 推送分支", // mock-only command | 15
  "palette.demo.drop": "演示: 事件流断线 5 秒", // mock-only command | 15

  // ---------- source control ----------
  "scm.fetch": "获取", // view action tooltip | 4
  "scm.stage": "暂存更改", // row action tooltip | 6
  "scm.unstage": "取消暂存更改", // row action tooltip | 6
  "scm.op.stage": "暂存 {file}", // op title | 30
  "scm.op.unstage": "取消暂存 {file}", // op title | 30

  // ---------- team ----------
  "team.title": "团队", // side bar title and activity tooltip | 4
  "team.liveTip": "15 分钟内有活动", // green live dot tooltip | 12
  "team.idle": "无进行中需求", // person card when idle | 14
  "team.none": "暂无成员", // empty pane | 6

  // ---------- branches ----------
  "branches.title": "分支", // side bar title and activity tooltip | 4
  "branches.active": "远端分支", // pane title | 6
  "branches.mergedPane": "已合并", // pane title | 4
  "branches.default": "默认", // badge on default branch | 3
  "branches.merged": "已合并", // badge on merged branch | 4
  "branches.abTip": "相对 {base}：领先 {ahead}、落后 {behind} 提交", // ahead/behind tooltip | 30
  "branches.none": "暂无远端分支", // empty pane | 8
  "branches.noneMerged": "暂无已合并分支", // empty pane | 10
  "branches.convention": "分支命名：{pattern}（用于关联模块）", // footer hint | 30
  // ---------- v13 local branches / worktrees / integration branches (side-localrefs.js) ----------
  "lr.int.title": "集成分支", // pane title | 6
  "lr.local.title": "本地分支", // pane title | 6
  "lr.wt.title": "工作树", // pane title | 6
  "lr.unpushed": "未推送", // badge: branch not on origin | 4
  "lr.ahead": "领先 {n}", // badge | 8
  "lr.behind": "落后 {n}", // badge | 8
  "lr.abTip": "相对 {upstream}：领先 {ahead}、落后 {behind}", // ahead/behind tooltip | 40
  "lr.mergedInto": "已合入 {name}", // badge | 30
  "lr.mergedIntoTip": "已合入：{names}", // badge tooltip | 60
  "lr.int.pushable": "领先 origin {n} 个 · 可推送", // integration row status | 20
  "lr.int.newPushable": "origin 上没有 · 可推送", // integration row status, not on origin yet | 20
  "lr.int.synced": "已与 origin 同步", // integration row status | 10
  "lr.int.behind": "落后 origin {n} 个", // integration row status | 12
  "lr.push": "推送", // push button | 4
  "lr.pushTip": "推送 {name} 到 origin（不强推）", // push button tooltip | 40
  "lr.dlg.title": "推送 {name}？", // confirm dialog title | 40
  "lr.dlg.body": "把 {sha} 推送到 origin/{name}，领先 {n} 个提交。不会强推。", // confirm dialog body | 60
  "lr.dlg.bodyNew": "origin 上还没有 {name}，将新建远端分支并指向 {sha}。", // confirm dialog body | 60
  "lr.op.push": "推送 {name}", // op title | 40
  "lr.wt.changes": "{n} 处改动", // worktree row | 8
  "lr.wt.clean": "无改动", // worktree row | 4
  "lr.wt.counting": "统计中", // worktree row while the dirty count is unknown | 4
  "lr.wt.main": "主", // badge on the main worktree | 2
  "lr.wt.mainTip": "主工作区", // badge tooltip | 6
  "lr.wt.detached": "游离", // worktree without a branch | 4
  "lr.wt.tip": "{path}\n分支：{branch}\n修改于 {time}", // worktree row tooltip | 60
  "lr.inWt": "工作树：{path}", // tooltip on the worktree marker of a branch row | 60
  "lr.none": "暂无本地分支", // empty pane | 8
  "lr.wt.none": "暂无工作树", // empty pane | 8
  "lr.int.none": "暂无集成分支", // empty pane | 8
  "lr.unpushedN": "{n} 未推送", // folder row meta | 8
  "lr.ctx.copyPath": "复制路径", // context menu | 6
  "lr.ctx.push": "推送到 origin…", // context menu | 10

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
  "github.disabledBody": "启用后显示 PR、Issue 与需求操作", // empty state body | 35
  "account.cta.use": "一键使用已登录账号", // primary button in API-off states | 9
  "account.cta.pick": "选择 GitHub 账号", // primary button when no account selected | 12
  "account.cta.manual": "手动填写令牌…", // secondary link opening account step 2 | 7
  "account.cta.willUse": "将使用账号 {name}", // line above button in GitHub side view | 22
  "account.cta.noAccount": "未选择 GitHub 账号", // line above button when no account | 15
  "tree.mode.tree": "结构树", // structure tree / history mode switch | 5
  "tree.mode.history": "提交历史", // structure tree / history mode switch | 5
  "tree.search": "搜索模块、分支、成员", // tree search placeholder | 12
  "tree.activeOnly": "只看进行中", // tree filter toggle | 7
  "tree.activeOnlyTip": "隐藏无分支的已完成/未开始模块", // tree filter toggle tooltip | 18
  "tree.main.default": "默认分支", // tree main branch row | 5
  "tree.main.meta": "{n} 个提交 · 最新 {time}", // tree main branch row | 20
  "tree.group.tasks": "{done}/{total} 个需求", // tree project group header | 15
  "tree.group.modules": "{n} 个模块", // tree project group header | 9
  "tree.group.branches": "{n} 个分支", // tree project group header | 9
  "tree.group.review": "{n} 个待人工确认", // tree project group header | 13
  "tree.group.running": "{n} 个运行中", // tree project group header | 11
  "tree.group.done": "完成", // tree project group header | 5
  "tree.group.toggle": "展开/折叠「{name}」", // tree project group header | 13
  "tree.mod.active": "进行中", // tree module row | 5
  "tree.mod.done": "完成", // tree module row | 5
  "tree.mod.planned": "未开始", // tree module row | 5
  "tree.mod.review": "待人工确认", // tree module row | 7
  "tree.mod.blocked": "受阻", // tree module row | 5
  "tree.mod.progressTip": "已完成 {done}/{total} 个需求", // tree module row | 19
  "tree.mod.open": "打开模块「{name}」", // tree module row | 12
  "tree.agentTip": "{agent}（{person} 在用）", // tree agent chip tooltip | 15
  "tree.agentTipUnassigned": "{agent}（未归属）", // tree agent chip tooltip | 11
  "tree.quiet": "其余 {n} 个模块", // tree folded modules row | 13
  "tree.uncat": "未归类分支", // tree uncategorized branches group | 7
  "tree.uncatTip": "未对应模块的分支", // tree uncategorized group tooltip | 15
  "tree.br.moreMods": "+{n} 个模块", // tree branch card | 11
  "tree.br.moreModsTip": "也涉及：{names}", // tree branch card | 9
  "tree.br.expandTip": "{name}（展开提交）", // tree branch card | 14
  "tree.br.reviewHint": "{module}/{task} 待人工确认", // tree branch card | 21
  "tree.br.reviewHintTitle": "「{title}」等待人工确认", // 结构树分支卡上的待确认提示（含任务标题） | 30
  "tree.br.noCommits": "尚无独立提交", // tree branch card | 14
  "tree.br.moreCommits": "另有 {n} 个更早提交", // tree branch card | 16
  "tree.act.commit": "查看提交", // tree branch card action | 5
  "tree.act.task": "打开需求", // tree branch card action | 5
  "tree.act.pr": "打开 PR", // tree branch card action | 7
  "tree.merged.title": "最近合并", // tree recently merged section | 5
  "tree.merged.none": "近 30 天无合并", // tree recently merged section | 11
  "tree.merged.tip": "{branch} · {date} 合并（查看提交）", // tree recently merged section | 24
  "tree.merged.more": "另 {n} 个", // tree recently merged section | 9
  "tree.empty": "无匹配模块或分支", // tree empty state | 14
  "github.apiError": "GitHub API 失败，当前可能为旧数据", // banner | 30
  "github.pulls": "拉取请求", // pane title | 5
  "github.issues": "议题", // pane title | 4
  "github.noPulls": "暂无拉取请求", // empty pane | 8
  "github.noIssues": "暂无议题", // empty pane | 6
  "github.openTip": "在 GitHub 打开\n{url}", // item tooltip | 60
  "github.rate": "API 额度 {remaining}/{limit}", // footer | 20

  // ---------- module tab ----------
  "module.missing": "未找到模块 {id}，可能已移除", // module tab when the module no longer exists | 30
  "module.tasks": "需求", // kanban heading | 4
  "module.task.unclaimed": "无人认领", // task card when no owner/agent | 6
  "module.commits": "{n} 次提交", // contributor commit count | 6
  "module.noContributors": "暂无提交", // empty contributors | 10
  "module.noBranches": "暂无活跃分支", // empty branches | 10
  "module.noCommits": "暂无近期提交", // empty commits | 14
  "module.noPulls": "暂无拉取请求", // empty PRs | 10
  "module.apiOff": "GitHub API 未启用", // PR card when api is off | 14
  "module.noTextures": "暂无材质", // empty textures | 10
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
  "module.texturesAll": "打开材质视图", // card button | 8
  "module.pulls": "拉取请求", // card title | 5
  "module.paths": "路径", // card title | 4

  // ---------- textures (asset browser) ----------
  "assets.title": "材质", // side bar title and activity tooltip | 4
  "assets.search": "搜索材质、模型…", // search box placeholder | 10
  "assets.moduleFilter": "按模块筛选", // module filter aria | 6
  "assets.allModules": "全部模块", // module filter option | 6
  "assets.noMatch": "无匹配资源", // empty tree after filtering | 10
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
  "assets.vanillaMissing": "缺少原版 {version} 材质", // footer | 30
  "assets.vanillaDownload": "下载…", // footer link | 4
  "assets.vanillaDlgTitle": "下载 Minecraft {version} 客户端？", // confirm dialog title | 20
  "assets.vanillaDlgBody": "从 Mojang 下载 {version} 客户端 jar（约 30 MB），仅用于本地预览。", // confirm dialog body | 70
  "assets.vanillaDlgOk": "下载", // confirm dialog button | 4
  "assets.vanillaOp": "下载 Minecraft {version} 客户端", // op title | 20
  // ---------- v13 asset source + skins / 3D models / entity textures / paintings (side-assets-v13.js) ----------
  "as13.src": "来源：", // label before the source picker in the side bar header | 3
  "as13.srcTip": "资源来源：文件夹、工作树或分支快照", // source picker tooltip | 24
  "as13.src.default": "最活跃", // suffix on the default source option | 3
  "as13.src.grp.folder": "文件夹", // optgroup | 4
  "as13.src.grp.worktree": "工作树", // optgroup | 4
  "as13.src.grp.local": "本地分支", // optgroup | 4
  "as13.src.grp.remote": "远端分支", // optgroup | 4
  "as13.src.rebuilding": "切换到 {label}，正在重建资源索引…", // notice at the top of the view while switching | 40
  "as13.src.done": "资源来源：{label}", // toast after switching | 40
  "as13.src.failed": "切换资源来源失败", // toast title | 10
  "as13.skins": "皮肤", // tree folder | 4
  "as13.models3d": "3D 模型", // tree folder | 5
  "as13.entTex": "实体贴图", // tree row (opens a gallery) | 5
  "as13.paintings": "画", // tree row (opens a gallery) | 3
  "as13.slim": "细臂", // badge on slim skins | 3
  "as13.slimTip": "细手臂模型", // badge tooltip | 8
  "as13.armor": "盔甲", // armor picker label | 3
  "as13.armorNone": "不穿", // armor picker option | 3
  "as13.overlay": "外层", // overlay toggle | 3
  "as13.texture": "贴图", // texture candidate picker label | 3
  "as13.noTexture": "无贴图", // badge / option when a model has no texture | 4
  "as13.embedded": "内嵌贴图", // option: use the textures embedded in a .bbmodel | 5
  "as13.blocks": "{w}×{h} 格", // painting size | 8
  "as13.fallback2d": "3D 渲染不可用，显示原始贴图", // note when the renderer lacks the function | 20
  "as13.missingTex": "贴图缺失", // painting / model without a texture | 5
  "as13.count": "{n} 张", // gallery header count | 6
  "as13.loadErr": "加载失败：{error}", // gallery error | 40
  "as13.empty": "没有内容", // empty gallery | 6
  "as13.refFrom": "引用：{file}", // card tooltip | 60
  "as13.cardTip": "{name}\n{path}", // card tooltip | 60

  // ---------- diff ----------
  "diff.descStaged": "已暂存", // tab description and badge for an index diff | 4
  "diff.descWork": "工作区", // tab description and badge for a working-tree diff | 4
  "diff.noLonger": "该侧已无更改", // diff tab when the change disappeared | 20
  "diff.binary": "二进制文件，无法显示差异", // binary non-image file | 20
  "diff.truncated": "差异过大，仅显示部分", // truncated diff banner | 20
  "diff.cut": "后续行已省略", // client-side line cap note | 20
  "diff.empty": "无内容差异", // diff with no hunks | 16
  "diff.renameOnly": "仅重命名，内容未变", // rename without content change | 16
  "diff.img.side": "并排", // image diff mode | 3
  "diff.img.swipe": "滑动", // image diff mode | 3
  "diff.img.onion": "洋葱皮", // image diff mode | 4
  "diff.img.head": "HEAD", // label of the old image | 6
  "diff.img.work": "工作区", // label of the new image | 4
  "diff.img.none": "不存在", // placeholder when one side is missing | 4
  "diff.img.resized": "尺寸 {from} → {to}", // image size change info | 16
  "diff.img.changedPx": "{n} 像素变化", // changed pixel count | 10

  // ---------- commit detail ----------
  "commit.crumb": "提交", // breadcrumb of commit tab | 4
  "commit.fullSha": "完整 SHA", // tooltip on the full sha | 6
  "commit.parents": "父提交", // label before parent shas | 4
  "commit.unpushed": "未推送", // badge when commit is outgoing | 5
  "commit.incoming": "待拉取", // badge when commit is incoming | 4
  "commit.noDiff": "此提交无差异", // empty commit diff | 16

  // ---------- push preview ----------

  // ---------- asset preview tab ----------
  "assets.type.texture": "材质", // asset type badge / tab description | 4
  "assets.type.model": "模型", // asset type badge / tab description | 4
  "assets.type.item": "物品定义", // asset type badge / tab description | 5
  "assets.type.blockstate": "方块状态", // asset type badge / tab description | 5
  "assets.layout.tex": "2D", // layout switch | 4
  "assets.layout.3d": "3D", // layout switch | 4
  "assets.layout.split": "分屏", // layout switch | 4
  "assets.notFound": "未找到资源 {id}", // error | 30
  "assets.itemNoModel": "物品定义 {id} 未指向模型", // error | 30
  "assets.missing": "{n} 项缺失：", // missing strip title | 8
  "assets.missingVanilla": "多为原版 {version} 材质或模型，下载客户端即可显示。", // missing strip hint | 60
  "assets.vanillaButton": "下载原版材质…", // button in missing strip (opens confirmation) | 8
  "assets.variant": "变体", // blockstate variant picker label | 4
  "assets.variantDefault": "（默认）", // name of the unnamed variant | 5
  "assets.usedBy": "使用此材质的模型", // texture → model picker label | 9
  "assets.entityNote": "按 64×64 人形布局渲染", // note above entity preview | 25
  "assets.geoNote": "按 {name} 模型渲染", // note above a texture rendered on its geo / bbmodel model | 30
  "assets.noModel": "没有找到使用这张贴图的模型", // note on an entity texture that is neither a skin nor used by a model | 16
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
  "assets.tex.hoverHint": "悬停像素查看颜色", // info line hint | 14
  "assets.view.gui": "GUI", // 3D view preset | 4
  "assets.view.iso": "等轴", // 3D view preset | 3
  "assets.view.front": "正面", // 3D view preset | 3
  "assets.view.side": "侧面", // 3D view preset | 3
  "assets.view.top": "顶部", // 3D view preset | 3
  "assets.view.grid": "地面网格", // 3D toggle tooltip | 5
  "assets.view.animate": "播放材质动画", // 3D toggle tooltip | 7
  "assets.view.shot": "截图（PNG）", // 3D button tooltip | 10
  "assets.view.canvas": "3D 预览", // canvas aria label | 10
  "assets.view.hint": "拖动旋转，右键/Shift 平移，滚轮缩放，双击复位", // footer hint under 3D view | 35
  "assets.view.stub": "mcrender.js 未就绪，仅显示首张材质", // footer when the stub renderer is used | 31
  "assets.stubLabel": "占位渲染器", // label drawn on the stub canvas | 6

  // ---------- members (humans) and their agents ----------
  "members.agentCount": "{n} 个 Agent", // count of agents under a member | 8
  "members.commits7d": "7 天 {n} 次提交", // agent commits in the last 7 days | 8
  "members.withAgentsTip": "{person}，通过 {agents}", // tooltip of a human avatar with agent badges | 20
  "members.unassignedShort": "未归属", // small marker next to an agent with no known human | 3
  "members.unassignedTip": "未知 {agent} 负责人", // tooltip on the unassigned marker | 20
  "members.unassignedTitle": "未归属 Agent", // group title for unassignedAgents | 13
  "members.unassignedHint": "在提交中添加 {trailer}，或在 {file} 的 {key} 中指定负责人。", // hint under the unassigned group | 50
  "team.members": "成员", // team pane title (humans only) | 4
  "module.viaAgents": "通过 {agents}", // contributor row: agents with their commit counts | 20

  // ---------- account & login ----------
  "account.tab": "账号与登录", // tab label and breadcrumb | 6
  "account.title": "账号与登录", // settings page heading | 6
  "account.sub": "仅保存在本机（local.json、.secrets/）", // settings page sub heading | 43
  "account.unsupported": "后端未提供账号信息（State.auth）", // when the backend predates v2 | 24
  "account.refreshFailed": "刷新账号列表失败", // toast | 10
  "account.method.gcm": "Git 凭据管理器", // auth method badge | 9
  "account.method.token": "令牌", // auth method badge | 4
  "account.method.none": "未配置", // auth method badge | 4
  "account.sb.none": "未登录", // status bar account item when nothing is set | 4
  "account.sb.tipAccount": "GitHub 账号：{name}（{method}）", // status bar account tooltip line | 24
  "account.sb.tipNone": "未选择 GitHub 账号，点击设置", // status bar account tooltip line | 20
  "account.gcm.hint": "所有 Git 操作将使用所选账号", // section hint | 52
  "account.gcm.none": "凭据管理器中无 GitHub 账号", // empty account list | 24
  "account.gcm.current": "当前使用中", // account row sub text | 6
  "account.gcm.available": "本机已登录", // account row sub text | 7
  "account.gcm.inUse": "使用中", // badge on the selected account | 4
  "account.gcm.use": "使用此账号", // button on other accounts | 6
  "account.gcm.refresh": "刷新列表", // button | 5
  "account.login.button": "登录新账号…", // button (opens a browser) | 7
  "account.login.waiting": "等待浏览器登录 GitHub…", // waiting banner title | 20
  "account.login.waitingHint": "授权后自动更新，关闭浏览器将取消", // waiting banner hint | 44
  "account.check.never": "未检查推送权限", // status line | 10
  "account.check.ok": "可读取并推送到 {repo}", // status line | 14
  "account.check.denied": "无推送权限", // status line | 10
  "account.check.at": "检查于 {time}", // tooltip line | 6
  "account.check.atRel": "检查于 ", // prefix before relative time | 4
  "account.check.button": "检查权限", // button | 5
  "account.check.hint": "仅执行 ls-remote 与 push --dry-run", // hint next to button | 38
  "account.token.title": "GitHub 令牌（可选）", // settings section title | 13
  "account.token.source.file": "令牌文件", // token source suffix | 8
  "account.token.source.env": "环境变量", // token source suffix | 8
  "account.token.placeholder": "粘贴令牌（ghp_… 或 github_pat_…）", // token input placeholder | 38
  "account.token.save": "验证并保存", // button | 6
  "account.token.clear": "清除令牌", // button | 5
  "account.token.empty": "请先粘贴令牌", // toast | 8
  "account.identity.hint": "仅对本仓库生效；邮箱需匹配 config.json 成员", // hint | 60
  "account.identity.name": "名字", // field label | 4
  "account.identity.email": "邮箱", // field label | 4
  "account.identity.save": "保存到此仓库", // button | 7
  "account.identity.invalid": "请填写名字与有效邮箱", // toast | 12
  "account.identity.scope.local": "本仓库", // identity scope badge | 4
  "account.identity.scope.global": "全局配置", // identity scope badge | 7
  "account.op.select": "切换 GitHub 账号 {name}", // op title | 20
  "account.op.login": "登录 GitHub 账号", // op title | 14
  "account.op.check": "检查 GitHub 推送权限", // op title | 14
  "account.op.token": "验证并保存 GitHub 令牌", // op title | 15
  "account.op.tokenClear": "清除 GitHub 令牌", // op title | 12
  "account.op.identity": "设置本仓库提交身份", // op title | 10
  "panel.ops.kind.auth": "账号", // op kind label | 4
  "welcome.title": "欢迎使用 {repo} 开发控制台", // first-run heading | 16
  "welcome.sub": "选择本机 GitHub 账号用于获取、拉取和推送", // first-run sub heading | 56
  "welcome.identity": "提交署名：{name} <{email}>", // identity line | 12
  "welcome.change": "修改", // link to the account tab | 4
  "welcome.skip": "稍后设置", // dismiss button | 5
  "welcome.done": "已连接 GitHub", // toast after setup completes | 10

  // ---------- game content (mcgui previews) ----------
  "game.title": "游戏内容", // side bar title and activity tooltip | 6
  "game.openCreative": "打开创造模式物品栏", // view action tooltip | 10
  "game.creative": "创造模式物品栏", // pane title / tab label | 8
  "game.creativeHint": "预览游戏内物品栏，悬停查看提示", // creative tab header hint | 24
  "game.recipes": "配方", // pane title / breadcrumb | 4
  "game.recipeTab": "配方", // recipe tab description | 4
  "game.noTabs": "无创造模式标签页", // empty pane | 12
  "game.noRecipes": "暂无配方", // empty pane | 8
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
  "game.special": "特殊配方（代码生成）", // banner title for special recipes | 14
  "game.cooking": "耗时 {s} 秒 · 经验 {xp}", // cooking recipe meta | 14
  "game.recipeMissing": "找不到配方 {id}", // recipe tab when the recipe disappeared | 10
  "game.guiFailed": "界面预览加载失败：{error}", // when mcgui.js fails | 14
  "assets.layout.gui": "GUI 检视", // layout switch for GUI textures | 6
  "assets.entities": "实体", // tree folder | 4
  "assets.entity.model": "模型：{kind}", // entity preview meta | 6
  "assets.entity.scale": "游戏内缩放 ×{scale}", // entity scale badge | 8
  "assets.entity.scaleTip": "实体渲染器缩放；预览按原尺寸显示", // tooltip on the scale badge | 24
  "assets.entity.height": "游戏内身高约 {h} 格", // entity height note | 10
  "assets.type.entity": "实体", // asset type badge / tab description | 4
  "diff.img.index": "暂存区", // label of the staged image | 4

  // ---------- members v2 (agents as second level, module squares) ----------
  "dashboard.who.colAgents": "他的 Agent", // column label for the agent cards | 8
  "members.noAgents": "无运行中的 Agent", // right column when a member has no agents | 13
  "members.squaresAria": "{n} 个 Agent 处理中", // aria label of the agent squares | 16
  "members.squareTip": "{agent} · {person}", // tooltip on one agent square | 11
  "members.squareTipUnassigned": "{agent} · 未归属", // tooltip on an unassigned agent square | 6
  "members.agentsWorking": "{n} 个 Agent 活跃", // module header next to the squares | 13

  // ---------- task workflow (v4) ----------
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
  "tf.guard.token": "需要 GitHub 令牌（Issue 与 PR 读写）", // disabled-action tooltip | 34
  "tf.panel": "需求详情与讨论", // aria label of the task drawer | 8
  "tf.composer": "输入评论（发至 GitHub Issue）", // comment box placeholder | 29
  "tf.composerHint": "纯文本", // hint next to send button | 10
  "tf.send": "发表评论", // send button | 4
  "tf.gone": "需求已不在清单中", // drawer when task disappeared | 12
  "tf.noIssue": "尚无议题，操作时创建", // meta line | 14
  "tf.prState.open": "打开", // PR state | 3
  "tf.prState.closed": "已关闭", // PR state | 3
  "tf.prState.merged": "已合并", // PR state | 3
  "tf.claimedBy": "{name} 已认领", // claimer line | 6
  "tf.readOnly": "无 GitHub 令牌，仅可查看", // read-only banner | 33
  "tf.readOnlyLink": "设置令牌", // link to the account tab | 5
  "tf.act.claim": "认领", // action button | 4
  "tf.act.unclaim": "放弃", // action button | 4
  "tf.act.submit": "提交审核", // action button | 4
  "tf.act.reject": "退回修改", // action button | 4
  "tf.act.approve": "确认完成", // action button | 4
  "tf.act.new": "新建需求", // board button | 4
  "tf.act.create": "创建", // new-task dialog confirm | 4
  "tf.boardHint": "点击需求卡查看或操作", // kanban hint | 18
  "tf.cardTip": "{title}\n点击打开需求", // task card tooltip | 22
  "tf.noComments": "暂无讨论", // empty thread | 8
  "tf.kind.claim": "认领", // comment kind badge | 4
  "tf.kind.submit": "提交", // comment kind badge | 4
  "tf.kind.reject": "退回修改", // comment kind badge | 4
  "tf.kind.approve": "确认完成", // comment kind badge | 4
  "tf.dlg.submit": "提交审核", // submit dialog title (same as the button) | 4
  "tf.dlg.pr": "PR 编号", // field label | 5
  "tf.dlg.note": "说明", // field label | 4
  "tf.dlg.reject": "退回修改", // dialog title | 6
  "tf.dlg.reason": "理由", // field label | 4
  "tf.dlg.reasonPh": "必填：哪里需要修改", // field placeholder | 10
  "tf.dlg.approve": "确认完成", // dialog title | 6
  "tf.dlg.approveBody": "由 {name} 确认「{task}」完成并关闭议题 {issue}（仅限人工）", // dialog body | 50
  "tf.dlg.approveOk": "以 {name} 确认完成", // dialog confirm | 12
  "tf.dlg.type": "分类", // field label | 4
  "tf.dlg.prio": "紧急度", // field label | 4
  "tf.dlg.new": "新建需求", // dialog title | 6
  "tf.dlg.title": "标题", // field label | 4
  "tf.dlg.titlePh": "简述需求内容", // field placeholder | 10
  "tf.dlg.desc": "描述", // field label | 4
  "tf.dlg.descPh": "可选：背景、验收标准、相关文件", // field placeholder | 16
  "tf.op.claim": "认领：{task}", // op title | 30
  "tf.op.unclaim": "放弃：{task}", // op title | 30
  "tf.op.comment": "评论：{task}", // op title | 30
  "tf.op.submit": "提交：{task}", // op title | 30
  "tf.op.reject": "驳回：{task}", // op title | 30
  "tf.op.approve": "确认完成：{task}", // op title | 30
  "tf.op.new": "在 {module} 新建需求", // op title | 20

  // ---------- project graph (graph-view.js) ----------
  "graph.title": "工程视图", // project graph view (title) | 4
  "graph.summary": "{branches} 个分支 · {active} 个进行中", // project graph view (summary) | 12
  "graph.summary.review": "{n} 个待人工确认", // project graph view (summary.review) | 7
  "graph.summary.running": "{n} 个 Agent 运行中", // project graph view (summary.running) | 12
  "graph.filter.all": "全部工程", // project graph view (filter.all) | 4
  "graph.filter.groupTip": "筛选「{name}」分支（可多选）", // project graph view (filter.groupTip) | 14
  "graph.toggle.merged": "显示已合并", // project graph view (toggle.merged) | 5
  "graph.toggle.stale": "显示陈旧分支", // project graph view (toggle.stale) | 6
  "graph.legend.commit": "提交", // project graph view (legend.commit) | 4
  "graph.legend.merge": "合并提交", // project graph view (legend.merge) | 4
  "graph.legend.squash": "压缩合并", // project graph view (legend.squash) | 4
  "graph.legend.lane": "线色 = 主工程", // project graph view (legend.lane) | 8
  "graph.legend.agent": "Agent", // project graph view (legend.agent) | 5
  "graph.main.default": "默认分支", // project graph view (main.default) | 4
  "graph.main.count": "{n} 个提交", // project graph view (main.count) | 4
  "graph.main.older": "更早历史未显示", // project graph view (main.older) | 8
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
  "graph.task.badge": "需求{status}", // project graph view (task.badge) | 4
  "graph.task.tip": "需求 {module}/{task}：{status}", // project graph view (task.tip) | 11
  "graph.run.running": "{runner} 运行中", // project graph view (run.running) | 4
  "graph.run.failed": "{runner} 运行失败", // project graph view (run.failed) | 5
  "graph.run.tip": "本机 Agent {id}（{time} 启动）", // project graph view (run.tip) | 17
  "graph.state.merged": "已合并 {date}", // project graph view (state.merged) | 4
  "graph.state.stale": "陈旧 · {days} 天无提交", // project graph view (state.stale) | 10
  "graph.state.deleted": "分支已删除", // project graph view (state.deleted) | 5
  "graph.unassigned": "未归属", // project graph view (unassigned) | 4
  "graph.unassignedTip": "未知 Agent 负责人", // project graph view (unassignedTip) | 15
  "graph.agentTip": "{name}（Agent）", // project graph view (agentTip) | 7
  "graph.merge.row": "合并", // project graph view (merge.row) | 4
  "graph.squash.chip": "压缩合并", // project graph view (squash.chip) | 4
  "graph.base.older": "分叉点早于显示范围", // project graph view (base.older) | 9
  "graph.lastCommit": "最近提交 {time}", // project graph view (lastCommit) | 5
  "graph.branchTip": "{name}（查看详情）", // project graph view (branchTip) | 10
  "graph.today": "今天", // project graph view (today) | 4
  "graph.yesterday": "昨天", // project graph view (yesterday) | 4
  "graph.weekdays": "日一二三四五六", // project graph view (weekdays) | 7
  "graph.date.md": "{m}月{d}日", // project graph view (date.md) | 4
  "graph.date.day": "{date} 周{wd}", // project graph view (date.day) | 4
  "graph.time.now": "刚刚", // project graph view (time.now) | 4
  "graph.time.min": "{n} 分钟前", // project graph view (time.min) | 4
  "graph.time.hour": "{n} 小时前", // project graph view (time.hour) | 4
  "graph.time.day": "{n} 天前", // project graph view (time.day) | 4
  "graph.empty": "无匹配分支", // project graph view (empty) | 11
  "graph.side.hint": "按分支查看工程、PR 与需求状态。", // side bar text of the graph view | 36
  "graph.side.open": "打开工程视图", // side bar button | 6
  // ---------- plan changes (v7) ----------

  // ---------- gameplay mechanics (mechanics-view.js) ----------
  "mechanics.title": "玩法机制", // gameplay mechanics view (title) | 4
  "mechanics.subtitle": "静态提取自数据文件与 Java 代码", // gameplay mechanics view (subtitle) | 28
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
  "mechanics.hint.loot": "单次抽取概率，含权重与 random_chance", // gameplay mechanics view (hint.loot) | 36
  "mechanics.hint.code": "Java 事件处理器与 tick 逻辑", // gameplay mechanics view (hint.code) | 22
  "mechanics.hint.mobs": "属性来自 createAttributes()；AI 优先级越小越优先", // gameplay mechanics view (hint.mobs) | 44
  "mechanics.hint.food": "1 鸡腿 = 2 饥饿值；饱和度 = 饥饿值 × 系数 × 2", // gameplay mechanics view (hint.food) | 35
  "mechanics.hint.tags": "展开查看全部成员", // gameplay mechanics view (hint.tags) | 12
  "mechanics.hint.adv": "父 → 子进度，点击打开 JSON", // gameplay mechanics view (hint.adv) | 21
  "mechanics.hint.config": "ModConfigSpec 默认值", // gameplay mechanics view (hint.config) | 21
  "mechanics.empty": "无匹配项", // gameplay mechanics view (empty) | 4
  "mechanics.noData": "暂无数据", // gameplay mechanics view (noData) | 4
  "mechanics.unfiltered": "无模块信息，未按模块筛选", // gameplay mechanics view (unfiltered) | 18
  "mechanics.countOf": "{n}/{total}", // gameplay mechanics view (countOf) | 4
  "mechanics.openSource": "打开源码 {loc}", // gameplay mechanics view (openSource) | 5
  "mechanics.source": "源码", // gameplay mechanics view (source) | 4
  "mechanics.loot.pool": "池 {n}", // gameplay mechanics view (loot.pool) | 4
  "mechanics.loot.rolls": "抽取 {rolls} 次", // gameplay mechanics view (loot.rolls) | 5
  "mechanics.loot.totalWeight": "总权重 {w}", // gameplay mechanics view (loot.totalWeight) | 4
  "mechanics.loot.weightTip": "权重 {w} / {total}", // gameplay mechanics view (loot.weightTip) | 6
  "mechanics.loot.chanceTip": "单次概率 {p}", // gameplay mechanics view (loot.chanceTip) | 8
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
  "mechanics.mob.noGoals": "无 AI 目标", // gameplay mechanics view (mob.noGoals) | 9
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
  "mechanics.food.satTip": "系数 {m} × 饥饿值 {n} × 2 = {s}", // gameplay mechanics view (food.satTip) | 19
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
  "mechanics.side.hint": "静态提取掉落、生物、食物等数据", // side bar text of the mechanics view | 35
  "mechanics.side.open": "打开玩法机制", // side bar button | 6
  "mechanics.fileLine": "第 {n} 行", // source viewer badge | 4
  "mechanics.fileReadOnly": "只读：工作区文件", // source viewer note | 10
  "mechanics.fileMissing": "无法读取文件：{error}", // source viewer error | 12

  "mechanics.fileDemo": "演示模式无源文件", // source viewer message in demo mode | 10

  // ---------- guided GitHub setup (v8) ----------
  "account.step.n": "第 {n} 步", // step number label | 4
  "account.step.state.ok": "已完成", // step state tooltip | 3
  "account.step.state.warn": "待处理", // step state tooltip | 4
  "account.step.state.todo": "未完成", // step state tooltip | 3
  "account.step1": "选择或登录 GitHub 账号", // step title | 15
  "account.step2": "开启 GitHub 功能", // step title | 27
  "account.step3": "检查推送权限", // step title | 6
  "account.step4": "提交署名", // step title | 4
  "account.sum.none": "未连接 GitHub：无法获取、拉取、推送", // summary card | 24
  "account.sum.gitOnly": "仅 Git 模式：PR、Issue 与需求操作不可用", // summary card | 36
  "account.sum.noPush": "GitHub 功能已开启，无推送权限", // summary card | 25
  "account.sum.full": "全部可用：Git 同步、PR、Issue、需求", // summary card | 26
  "account.sum.goto": "去第 {n} 步", // summary card button | 5
  "account.cap.git": "获取/拉取", // capability chip | 5
  "account.cap.tasks": "需求操作", // capability chip | 4
  "account.cap.prs": "PR 与 Issue", // capability chip | 10
  "account.cap.push": "推送", // capability chip | 3
  "account.api.why": "需求操作、PR 和 Issue 需要 GitHub API", // step 2 intro | 57
  "account.api.useLogin": "一键使用已登录账号（推荐）", // big primary button | 13
  "account.api.useLoginTip": "复用 {name} 的本机登录，仅存内存", // button tooltip | 26
  "account.api.useLoginNote": "复用 {name} 的本机登录，令牌仅存内存", // note under the button | 37
  "account.api.needAccount": "先在第 1 步选择 GitHub 账号", // tooltip / note when no account | 23
  "account.api.manual": "手动填写令牌", // expander | 6
  "account.api.g1": "打开 {link}（已预填 repo）", // manual guide step | 19
  "account.api.g1Link": "GitHub 新建令牌页面", // manual guide link text | 13
  "account.api.g2": "保留 repo 勾选并选择有效期", // manual guide step | 22
  "account.api.g3": "点 Generate token，复制 ghp_ 令牌", // manual guide step | 31
  "account.api.g4": "粘贴到下方输入框，自动验证", // manual guide step | 20
  "account.api.classicOnly": "{repo} 为个人仓库，需用经典令牌 ghp_（不支持 github_pat_）", // manual guide note | 45
  "account.api.failed": "开启失败", // hint banner title | 4
  "account.api.on": "已开启：{login}（{source}）", // step 2 status when active | 12
  "account.api.offLogin": "停用登录", // button to turn off use-login | 6
  "account.token.source.login": "登录账号", // token source label | 4
  "account.op.useLogin": "复用登录开启 GitHub 功能", // op title | 19

  // ---------- explicit task steps (tutorial labels are fixed) ----------
  "flow.claim": "待认领", // workflow step 1 | 3
  "flow.doing": "进行中", // workflow step 2 | 3
  "flow.review": "待人工确认", // workflow step 3 | 5
  "flow.done": "已完成", // workflow step 4 | 3
  "flow.planOnly": "计划中·未认领", // roadmap says in progress but nobody claimed it | 7
  "flow.reject": "退回修改回到进行中", // loop hint under the stepper | 10
  "flow.rejectTip": "退回修改：待人工确认 → 进行中", // loop tooltip | 21
  "flow.mine": "我认领的", // badge on cards I claimed | 4
  "tf.act.brief": "复制需求说明", // step action (mine, in progress) | 6
  "tf.act.rules": "复制提交规则", // small button beside 复制任务说明 | 6
  "tf.act.submitPr": "提交审核（PR #{n}）", // step action when the task already has a PR | 10
  "tf.act.discuss": "讨论", // discussion section title | 4
  "tf.more": "更多", // drawer menu button | 4
  "tf.ex.claim": "认领后归属到你名下", // explanation under 认领 | 22
  "tf.ex.brief": "含需求与分支，粘贴给 Agent", // explanation under 复制任务说明 | 21
  "tf.ex.submit": "提交后转为「待人工确认」", // explanation under 提交审核 | 20
  "tf.ex.approve": "检查无误后确认，任意成员均可", // explanation under 确认完成 | 18
  "tf.ex.reject": "写明原因，退回进行中", // explanation under 驳回 | 14
  "tf.next.done": "已完成", // done state line | 4
  "tf.next.doneBy": "{name} 已确认完成", // done state line | 8
  "tf.next.claimedByOther": "由 {name} 认领", // prominent line when someone else claimed it | 6
  "tf.next.otherGuide": "他人处理中，可在下方讨论", // guidance under it | 20
  "tf.my.title": "我的需求", // panel title | 4
  "tf.my.sub": "以 {name} 身份", // panel sub title | 6
  "tf.my.doing": "我认领的 · 进行中", // group title | 10
  "tf.my.toConfirm": "待我确认", // group title: all tasks awaiting confirmation | 4
  "tf.my.empty": "还没有认领的需求", // empty 我的任务 card | 8
  "tf.toast.claimed": "已认领：{task} · {issue}", // toast after claiming | 7
  "tf.toast.submitted": "已提交，待成员确认", // toast after submitting | 14
  "tf.brief.copied": "已复制需求说明", // toast | 8
  "tf.brief.copiedRules": "已复制提交规则", // toast | 8
  "tf.brief.failed": "无法生成需求说明", // toast | 8
  "tf.brief.manual": "自动复制失败，请手动复制下方内容", // fallback dialog | 24
  "tf.dlg.prOptional": "PR 可选，也可仅填写说明", // submit dialog note | 34
  "tf.dlg.noPr": "（不关联 PR）", // PR select empty option | 8
  "tf.dlg.notePh2": "例如：已在控制台仓库完成", // submit note placeholder | 12
  "members.state.recent": "活跃 · {n} 次提交", // agent card state | 11
  "members.state.assigned": "已指派", // agent card state (assignment only) | 4
  "members.assignedTip": "{agent}：已指派，暂无活动", // tooltip on a hollow square | 12

  // ---------- requirements editing (v10) ----------
  "tf.act.edit": "编辑需求", // 更多 menu item | 4
  "tf.act.decline": "驳回需求", // 更多 menu item / dialog confirm | 4
  "tf.act.delete": "删除需求", // 更多 menu item / dialog confirm | 4
  "tf.act.restore": "恢复需求", // declined row / drawer button | 4
  "tf.declined": "已驳回（{n}）", // collapsed section header | 5
  "tf.declinedState": "已驳回（不做）", // drawer line for a declined task | 12
  "tf.declinedReason": "理由：{reason}", // reason line | 3
  "tf.dlg.edit": "编辑需求", // dialog title | 4
  "tf.dlg.decline": "驳回需求", // dialog title | 8
  "tf.dlg.declinePh": "必填：不做的原因", // dialog placeholder | 12
  "tf.dlg.delete": "删除需求？", // dialog title | 5
  "tf.dlg.deleteBody": "删除「{module}」里的 {task}？对应议题会关闭（不计划）。", // delete dialog body | 30
  "tf.op.edit": "编辑需求：{task}", // op title | 30
  "tf.op.decline": "驳回需求：{task}", // op title | 30
  "tf.op.delete": "删除需求：{task}", // op title | 30
  "tf.op.restore": "恢复需求：{task}", // op title | 30

  "common.task.rejected": "已驳回", // task status label for a declined requirement | 3

  // ---------- request feedback (处理中) ----------
  "common.busy": "处理中…", // busy button label | 4
  "common.busyElapsed": "处理…{s}s", // busy button label after 3 s | 4
  "common.retry": "重试", // retry button in failure toasts | 2
  "common.ghFailed": "GitHub 失败：{reason}", // failure toast when the backend reports an error | 10
  "status.pending": "请求中（{n}）", // status bar item while requests are in flight | 8
  "status.pendingTip": "查看进行中的请求", // tooltip | 12
  "status.pendingItem": "{title} {s}s", // pending menu row | 2
  "status.pendingSlow": "较慢，可能网络异常", // pending menu note after 30 s | 10
  "status.pendingNone": "无进行中请求", // pending menu empty | 9

  // ---------- explorer v2 + context menus ----------
  "explorer.openTasks": "{n} 个未完成", // open task count tooltip | 5
  "explorer.doneN": "已完成（{n}）", // collapsed sub-row | 5
  "explorer.rejectedN": "已驳回（{n}）", // collapsed sub-row | 5
  "explorer.openOnly": "只看未完成", // filter toggle tooltip | 5
  "tf.dlg.module": "模块", // new task dialog field | 2
  "ctx.copied": "已复制{what}", // toast after copy | 6
  "ctx.openIssue": "在 GitHub 打开 Issue", // context menu | 17
  "ctx.copyTaskId": "复制需求 ID", // context menu | 7
  "ctx.taskId": "需求 ID", // copied-what label | 5
  "ctx.newTaskHere": "新建需求（此模块）", // context menu | 9
  "ctx.newTaskPick": "新建需求（选模块）", // context menu | 9
  "ctx.openModule": "打开模块", // context menu | 4
  "ctx.toggle": "展开/折叠", // context menu | 5
  "ctx.locate": "在工程视图中定位", // context menu | 8
  "ctx.copyModuleId": "复制模块 ID", // context menu | 7
  "ctx.moduleId": "模块 ID", // copied-what label | 5
  "ctx.collapseOthers": "折叠其余", // context menu | 4
  "ctx.copyPath": "复制路径", // context menu | 4
  "ctx.path": "路径", // copied-what label | 2
  "ctx.viewCommit": "查看提交", // context menu | 4
  "ctx.openPr": "打开 PR", // context menu | 5
  "ctx.openTask": "打开需求", // context menu | 4
  "ctx.copyBranch": "复制分支名", // context menu | 5
  "ctx.branch": "分支名", // copied-what label | 3
  "ctx.copySha": "复制 SHA", // context menu | 6
  "ctx.preview": "预览", // context menu | 2
  "ctx.preview3d": "3D 预览", // context menu | 5
  "ctx.copyAssetId": "复制资源 ID", // context menu | 7
  "ctx.assetId": "资源 ID", // copied-what label | 5
  "ctx.theirTasks": "查看其需求", // context menu | 5
  "ctx.copyGithub": "复制 GitHub 账号", // context menu | 12
  "ctx.refresh": "刷新", // context menu | 2

  "status.pull": "拉取", // status bar / dashboard pull button | 2
  "status.pullTip": "本地仓库落后 GitHub {n} 个提交，拉取后才能看到最新代码和材质", // pull button tooltip | 28
  "status.abTip2": "领先 {ahead} · 落后 {behind}（相对 GitHub）", // ahead/behind tooltip | 12
  "dashboard.local.ok": "本地仓库：已是最新", // dashboard repo line | 9
  "dashboard.local.behind": "本地仓库：落后 {n} 个提交", // dashboard repo line | 10

  "tf.untyped": "未分类（点击设置）", // placeholder type slot tooltip | 9
  "tf.noPrio": "未设紧急度（点击设置）", // placeholder priority slot tooltip | 10
  "ctx.setType": "设置分类", // context menu (opens type submenu) | 4
  "ctx.setPrio": "设置紧急度", // context menu (opens priority submenu) | 5
  "explorer.me": "我", // tree marker on tasks I claimed | 1
  "explorer.claimedBy": "已认领", // suffix in claimer avatar tooltip on tree rows | 3
  "ctx.open": "打开", // context menu: open the task drawer | 2
  "ctx.dblClick": "双击", // shortcut hint beside 打开模块 in the context menu | 2
  "ctx.expand": "展开", // context menu on a collapsed module | 2
  "ctx.collapse": "折叠", // context menu on an expanded module | 2
  "tf.guard.pick": "需要令牌 · 去设置", // type/priority picker item when the task needs a token | 10
  "tf.ex.submitPr": "已有 PR，可提交审核", // explanation under 提交审核 when a PR is linked | 11
  "tf.my.pick": "挑一个", // button: open the most urgent unclaimed task | 3
  "tf.my.noneOpen": "没有待认领的需求", // toast when 挑一个 finds nothing | 8
  "tf.dlg.pickModule": "选择模块", // new-task dialog: placeholder when no module is in context | 4
  "tf.toast.prioSet": "已设为 {p}", // toast after setting a priority | 6
  "tf.toast.typeSet": "已设为「{type}」", // toast after setting a type | 9
  "tf.toast.edited": "已更新需求", // toast after 编辑需求 | 5
  "tf.toast.declined": "已驳回需求", // toast after 驳回需求 | 5
  "tf.toast.restored": "已恢复需求", // toast after 恢复需求 | 5
  "tf.toast.deleted": "已删除需求", // toast after 删除需求 | 5
  "explorer.toggleTip": "展开/折叠（双击行也可）", // tooltip on the tree chevron | 12
  "tf.hdr.edit": "编辑", // drawer header button (opens 编辑需求) | 2
  "tf.hdr.delete": "删除", // drawer header button (opens 删除需求) | 2
  "rv.title": "审核", // drawer section title (what the task changed) | 2
  "rv.loading": "读取改动…", // review section while loading | 5
  "rv.failed": "读取改动失败：{error}", // review section load error | 16
  "rv.noBranch": "还没有可审核的改动", // review section when the backend gives no reason | 9
  "rv.noBranchHint": "让认领人先推送分支 / 开 PR", // hint under the no-branch reason | 14
  "rv.noFiles": "分支上没有文件改动", // review section with an empty diff | 9
  "rv.changed": "改了 {n} 个文件", // review summary start | 8
  "rv.pr": "在 GitHub 查看 PR #{n}", // review link | 16
  "rv.commits": "查看提交（{n}）", // review link: toggles the commit list | 8
  "rv.branchTip": "审核的分支", // tooltip on the branch name | 5
  "rv.tabDesc": "审核", // review diff tab description | 2
  "rv.kind.code": "代码", // changed-file kind | 2
  "rv.kind.texture": "材质", // changed-file kind | 2
  "rv.kind.model": "模型", // changed-file kind | 2
  "rv.kind.data": "数据", // changed-file kind | 2
  "rv.kind.lang": "语言", // changed-file kind | 2
  "rv.kind.other": "其他", // changed-file kind | 2
  "rv.st.A": "新增", // file status tooltip | 2
  "rv.st.M": "修改", // file status tooltip | 2
  "rv.st.D": "删除", // file status tooltip | 2
  "rv.st.R": "重命名", // file status tooltip | 3
  "diff.img.review-base": "改动前", // image compare label (base of the task branch) | 3
  "diff.img.review-head": "改动后", // image compare label (head of the task branch) | 3
  "tf.undo.btn": "撤销", // button on success toasts of undoable task operations | 2
  "tf.undo.done": "已撤销：{what}", // toast after an undo succeeds | 20
  "tf.undo.op": "撤销：{what}", // op title (GIT 操作 panel) for an undo | 20
  "tf.undo.cannot": "该操作不能撤销", // toast when Ctrl+Z hits submit / approve / reject | 7
  "tf.undo.empty": "没有可撤销的操作", // toast when Ctrl+Z has nothing to undo | 8
  "tf.undo.reason": "撤销恢复", // decline reason used when undoing a restore without a stored reason | 4
  "st.act.newGroup": "新建工程", // button / menu / dialog title | 4
  "st.act.editGroup": "编辑工程", // menu / dialog title | 4
  "st.act.deleteGroup": "删除工程", // menu / dialog title / confirm | 4
  "st.act.newModule": "新建模块", // menu / dialog title | 4
  "st.act.editModule": "编辑模块", // menu / dialog title / module tab button tooltip | 4
  "st.act.deleteModule": "删除模块", // menu / dialog title / confirm | 4
  "st.f.name": "名称", // dialog field | 2
  "st.f.desc": "说明", // dialog field | 2
  "st.f.group": "所属工程", // module dialog field | 4
  "st.f.paths": "对应文件", // module dialog field: one glob per line | 4
  "st.f.pathsHint": "每行一条路径规则，例：region-meme/**/faction/**", // hint under 对应文件 | 30
  "st.f.groupPh": "如：RegionMeme", // group name placeholder | 12
  "st.f.modulePh": "如：阵营选择", // module name placeholder | 8
  "st.f.descPh": "一两句话说明做什么", // description placeholder | 10
  "st.f.match": "匹配 {n} 个文件", // live preview of 对应文件 | 9
  "st.f.matchNone": "没有匹配的文件", // live preview when nothing matches | 7
  "st.f.matchEmpty": "填写后预览匹配的文件", // live preview with no globs | 10
  "st.f.matching": "匹配中…", // live preview while loading | 4
  "st.f.matchErr": "无法预览：{error}", // live preview error | 16
  "st.groupNotEmpty": "请先移走或删除其中的模块", // toast when deleting a non-empty group | 12
  "st.groupNotEmptyN": "还有 {n} 个模块", // toast detail | 8
  "st.dlg.deleteGroup": "删除工程「{name}」？", // delete group confirm body | 20
  "st.dlg.deleteModule": "删除模块「{name}」？它的 {n} 个未完成需求会移到「未归类」。", // delete module confirm body | 40
  "st.op.newGroup": "新建工程：{name}", // op title | 20
  "st.op.editGroup": "编辑工程：{name}", // op title | 20
  "st.op.deleteGroup": "删除工程：{name}", // op title | 20
  "st.op.newModule": "新建模块：{name}", // op title | 20
  "st.op.editModule": "编辑模块：{name}", // op title | 20
  "st.op.deleteModule": "删除模块：{name}", // op title | 20
  "st.toast.groupCreated": "已新建工程「{name}」", // toast | 16
  "st.toast.groupEdited": "已更新工程", // toast | 5
  "st.toast.groupDeleted": "已删除工程", // toast | 5
  "st.toast.moduleCreated": "已新建模块「{name}」", // toast | 16
  "st.toast.moduleEdited": "已更新模块", // toast | 5
  "st.toast.moduleDeleted": "已删除模块，需求移到「未归类」", // toast | 15
  "explorer.unsorted": "未归类", // tree node for requirements whose module was deleted | 3
  "explorer.unsortedTip": "所属模块已删除的需求", // tooltip on the 未归类 node | 10
  "explorer.more": "更多操作", // tree header ··· menu tooltip | 4
  "st.toast.moduleDeletedEmpty": "已删除模块", // toast (module had no requirements) | 5
  "st.f.matchUnavailable": "后端暂不支持预览，保存后按规则匹配", // live preview when /api/paths/match is missing | 17
  "lw.badge.ai": "AI", // badge on agent-reported rows | 2
  "lw.badge.user": "你交代的", // badge on rows the user asked for | 4
  "lw.badge.aiTip": "agent 上报的工作", // badge tooltip | 8
  "lw.badge.userTip": "你交代给 agent 的工作", // badge tooltip | 10
  "lw.st.todo": "待认领", // AI item status | 3
  "lw.st.doing": "进行中", // AI item status | 3
  "lw.st.review": "待人工确认", // AI item status | 5
  "lw.st.done": "已完成", // AI item status | 3
  "lw.st.failed": "失败", // AI item status (red) | 2
  "lw.aiModule": "AI 工作", // virtual module at the end of the tree | 5
  "lw.aiModuleTip": "还没归到模块的 AI 工作", // tooltip on the AI 工作 node | 11
  "lw.panel": "AI 工作详情", // aria label of the AI drawer | 6
  "lw.gone": "该项已不在列表中", // drawer when the item disappeared | 8
  "lw.noAgent": "未指定 agent", // drawer meta | 7
  "lw.owner": "负责人", // drawer meta label | 3
  "lw.lane": "分工", // drawer meta label | 2
  "lw.branch": "分支", // drawer fact label | 2
  "lw.worktree": "工作目录", // drawer fact label | 4
  "lw.copyTip": "点击复制", // tooltip on a copyable path | 4
  "lw.copied": "已复制", // toast after copying a path | 3
  "lw.previews": "预览", // drawer section | 2
  "lw.enlarge": "点击放大", // thumbnail tooltip | 4
  "lw.links": "链接", // drawer section | 2
  "lw.history": "历史", // drawer section | 2
  "lw.children": "子项（{n}）", // drawer section | 6
  "lw.ex.approve": "确认后标记为已完成", // explanation under 确认完成 | 9
  "lw.act.publish": "发布到 GitHub", // button: create an Issue requirement from this item | 9
  "lw.ex.publish": "建成模块里的需求，所有人可见", // explanation under 发布到 GitHub | 14
  "lw.published": "已发布为需求 #{n}", // drawer when the item has an issue | 10
  "lw.dlg.module": "放到哪个模块", // publish dialog field | 6
  "lw.dlg.publishNote": "会在所选模块新建一条需求（GitHub Issue），摘要写进说明。", // publish dialog note | 30
  "lw.op.approve": "确认 AI 工作：{title}", // op title | 20
  "lw.op.reject": "退回 AI 工作：{title}", // op title | 20
  "lw.op.publish": "发布 AI 工作：{title}", // op title | 20
  "lw.toast.approved": "已确认完成", // toast | 5
  "lw.toast.rejected": "已退回修改", // toast | 5
  "lw.toast.published": "已发布为需求", // toast | 6
  "lw.dash.decide": "待你决定", // dashboard card title | 4
  "lw.dash.decideSub": "agent 在等你拍板", // dashboard card subtitle | 8
  "lw.dash.recommended": "推荐", // marker on the recommended option | 2
  "lw.dash.link": "详情", // link on a decision | 2
  "lw.dash.doing": "AI 正在做", // dashboard card title | 5
  "lw.dash.doingN": "{n} 项进行中 · {r} 项待确认", // dashboard card subtitle | 14
  "lw.dash.none": "暂无进行中的 AI 工作", // dashboard card empty | 10
  "lw.dash.failures": "最近失败", // dashboard card section | 4
  "up.title": "控制台有新版本（{n} 个更新）", // update prompt title | 14
  "up.unknown": "版本未知", // update prompt when the installed version is unknown | 4
  "up.more": "还有 {n} 条", // update change list overflow | 6
  "up.apply": "立即升级", // update button | 4
  "up.later": "稍后", // update button | 2
  "up.skip": "跳过此版本", // update button | 5
  "up.blocked": "无法自动升级", // update prompt when blocked | 6
  "up.restarting": "正在重启…", // restart overlay | 5
  "up.restartHint": "重启完成后会自动刷新", // restart overlay hint | 10
  "up.op.apply": "升级控制台", // op title | 5
  "up.op.skip": "跳过此版本", // op title | 5
  "members.noOwnerTitle": "无主 agent", // team/dashboard group: agents with no owner | 6
  "members.idleTitle": "空闲 agent", // team/dashboard group: agents with an owner but no current requirement | 6
  "members.idleHint": "有负责人，当前没有需求", // hint under 空闲 agent | 11
};

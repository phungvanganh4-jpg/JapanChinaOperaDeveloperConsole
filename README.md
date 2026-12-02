# RegionMemes 开发控制台

这是一个 VS Code 风格的本地控制台。在里面可以看各模块的进度和谁在开发，可以暂存、提交、推送到 GitHub，也能预览材质和模型。界面里的状态每 10 秒和 GitHub 对齐一次。

## 启动

需要 Python 3.10 及以上和 git。没有其他依赖，不用 pip，也不用 node。

```powershell
# 双击 start.cmd，或者：
python server.py            # 默认打开 http://127.0.0.1:8765/
python server.py --port 9000 --repo D:\path\to\RegionMemes --no-browser
```

关闭浏览器页面约 45 秒后控制台会自动退出（重新载入页面不受影响）；加 `--stay` 可保持运行。

把控制台克隆到你的项目仓库旁边，仓库路径在 `config.json` 的 `repoPath` 里设置（默认 `../RegionMemes`，也可在 `local.json` 或用 `--repo` 覆盖）。项目的团队名单、地区和 agent 归属放在项目仓库根目录的 `.devconsole.json` 里（`people`、`regions`、`agentOwners`），合并顺序为 `config.json` < `.devconsole.json` < `local.json`；改动后控制台自动重新载入。仓库不存在时，可在 `local.json` 写 `repoUrl`，启动时会询问是否克隆。服务只监听本机 127.0.0.1。

## 登录 GitHub

在控制台选择一个已有仓库权限的 GitHub 账号，或通过 Git Credential Manager 打开浏览器登录新账号。选择后，控制台会检查读取和推送权限。检查使用 Git 的模拟推送，远端分支不会改变。所选账号保存在本机的 `local.json`，也可在此文件覆盖 `repoPath` 和 `port`。

如需查看 PR 和 Issue，可在控制台设置仅授权此仓库的 fine-grained 令牌。读取需要 Contents、Issues 和 Pull requests 读权限，推送还需要 Contents 写权限。验证成功后，令牌保存在 `.secrets/github_token`，立即用于 Git 和 API。移除后，Git 恢复使用所选账号。启动时也支持环境变量 `REGIONMEMES_GITHUB_TOKEN` 或 `GITHUB_TOKEN`；要永久移除环境变量提供的令牌，请同时清除该变量。

提交署名可在控制台单独设置，姓名和邮箱只写入当前仓库的 Git 配置。

## 和 GitHub 保持一致的方式

- 后台每 10 秒运行一次 `git ls-remote`，看 GitHub 上的分支有没有变化，有变化才执行 `git fetch`。界面通过 SSE 实时更新。
- 推送前一定会先显示推送预览（列出要推送的提交），点确认才推送。推送前会再查一次 GitHub：远端有新提交、本地落后或两边分叉时一律拒绝，**从不强制推送**。
- 模块和任务的状态记录在仓库根目录的 `roadmap.json` 里。控制台以 GitHub 上 `origin/main` 的版本为准。在任务卡上改状态会修改本地的 `roadmap.json`，提交并推送后队友才能看到。仓库里还没有这个文件时，显示的是 `roadmap.default.json` 草稿。

## 多人加 agent 的约定

| 约定 | 写法 | 控制台怎么用 |
| --- | --- | --- |
| 分支命名 | `<谁>/<模块id>/<主题>`，例如 `alice-dev/windmill/sails` | 自动识别分支属于哪个人和哪个模块，并显示在「谁在做什么」里 |
| 提交尾注 | `Agent: astra`（提交框里选 agent 会自动加上） | 提交显示为「人 · via agent」 |
| 任务状态 | 在 `roadmap.json` 里把任务的 `status` 设为 `todo/doing/review/done/blocked`，并填 `owner`、`agent` | 计入进度条，也决定模块状态 |
| Issue | 打上 `module:<模块id>` 标签，可选 `status:review`、`agent:neon` | 有令牌时会作为任务并入对应模块 |

人员和 agent 的别名在 `.devconsole.json` 的 `people` 里配置（内置 agent 在 `config.json`）：邮箱、名字、GitHub 账号都对应到同一个人。

## 材质预览

- 「材质」视图列出仓库里所有的材质、模型、物品定义和方块状态。
- 材质支持像素放大、网格、透明棋盘格和动画帧。模型用 3D 渲染。实体贴图可以套在人形模型上看。
- 修改过的 PNG 在 diff 里会并排对比新旧两版。
- 原版贴图（比如 `minecraft:block/spruce_planks`）需要 Minecraft 客户端 jar。本机没装游戏时，可以在界面里点「下载原版资源」，从 Mojang 官方下载对应版本，存到 `devconsole/.cache/`。

## 文件

| 文件 | 内容 |
| --- | --- |
| `server.py` | HTTP、SSE 和静态文件服务 |
| `engine.py` | 同步引擎、状态模型和 git 操作 |
| `gitio.py` | git 调用封装和输出解析 |
| `people.py` | 识别提交者，区分人和 agent |
| `ghapi.py` | GitHub API 客户端（带 ETag 缓存） |
| `assets.py` | 材质和模型的索引与解析 |
| `CONTRACT.md` | 前后端接口契约 |
| `static/` | 前端界面 |

### 网络代理

`proxy` 默认为 `"auto"`，Git 和 GitHub API 优先使用 HTTPS_PROXY / HTTP_PROXY，其次使用 Windows 系统代理。
在 `local.json` 中设置 `"proxy": "http://127.0.0.1:7890"` 可指定代理。
设置 `"proxy": "none"` 可强制直连。

### 控制台更新与配置重载

已有安装需要先手动执行一次 `git pull`（或重新下载控制台）才能获得更新器。

控制台启动约 20 秒后检查更新，之后默认每 6 小时检查一次。可在界面查看提交说明、立即升级或跳过该版本。Git 安装只能快进升级，请先提交已跟踪文件的改动。压缩包升级会保留本地设置、凭据、状态、缓存和测试目录。

升级完成后控制台自动重启。修改 `local.json` 或 `config.json` 中生效的 `repoPath`、`port`、`statusDir`、`proxy`、`apiBase` 或 `vanillaJar` 时，控制台会在约 5 秒内检测到变化并重启。

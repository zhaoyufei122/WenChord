# 问弦 WenChord：给维护它的 AI 看

新开一个会话，先读这一页：产品是什么、怎么运转、改东西要守的规矩。在这个目录里开会话，Claude Code 会自动读到它（`CLAUDE.md` 引用了它），Codex 也会读。给人看的说明在 `README.md`；页面和回答为什么是现在这样，在 `docs/design.md`。

**本机如果有 `local/` 文件夹**（不进 git），里面是维护者自己的笔记，先读 `local/NOTES.md`，它补充、也优先于这一页。

学习者用中文，回复也用中文，用大白话，少用缩写和行话。

## 一分钟了解

问弦是本机运行的交互式学习软件。学习者提问，用图表和推导理解原理，选中没懂的内容继续问。算式和过程图逐步展开。地图按来源连接主线、追问和复述，能搜索整个项目。复述时，学习者用自己的话向新手解释，导师指出需要补充的地方。再换一个条件，练习独立预测和解释。学习档案只根据已有的问答记录证据。

```
浏览器里的页面  ⇄  src/runtime/server.mjs（本机服务，127.0.0.1:4186）  ⇄  Claude Code、Codex、本机脚本或 Chat Completions 接口
                         │
                  ~/.wenchord/<项目>/：topic.json、data/qa/<id>.json、files/
```

- **离线预览** 用 `npm run preview` 生成示例。跨平台入口是 `node .`。
- **桌面快捷方式** 在当前版本源码目录运行 `bash scripts/install.sh`，脚本把程序复制到 `~/.claude/skills/wenchord/`，按需下载 Node，再运行 `scripts/shortcuts.mjs` 创建应用和快捷方式。新版本从新源码目录安装。
- **打开**：点「问弦 WenChord」图标，或者 `node .`，两者一样：服务没开就在后台开起来，再在浏览器里打开首页 `http://127.0.0.1:4186/`。服务一直开到关机。在 Claude Code 里打 `/wenchord` 也行（照 `scripts/claude/SKILL.md` 打开图标）。
- **开新项目**：首页写一句话 → `POST /api/new` 建好 `<项目>/topic.json`（带 `preparing`）→ 页面跳到 `/<项目>/?ask=<原话>`，自己开始回答这句话。同时服务在后台（`prepareTopic`）照 `src/ai/prompts/plan.md` 让 AI 起标题、写底稿、找资料、想几个接着问的问题，写回 `topic.json`；页面发现它变了，不刷新就换上新标题。
- **提问**：`src/ui/lesson.html` 里的 `buildPrompt()` 把材料拼成一条消息：学习者是谁、项目、资料在哪、底稿、`src/ai/prompts/lesson.md` 全文、这一页是怎么一路长出来的、这一页最近 5 个问答、是不是在备注卡片里问的、问题本身。发到 `api/ask`，服务用 `runAgent()` 调当前模型。新安装先选择 AI。每次发送独立记录引用、时间、连接和取消信号，切换模型不会改变正在运行的任务。回答是一行一个 JSON（文字块、图块），服务边收边转给页面，页面边收边画，写完存成 `data/qa/<id>.json`。
- **学习档案**：回答下面能评「懂了 / 半懂 / 没懂」。开启自动整理后，每存下一个问答，服务等他停下来几分钟，后台照 `src/ai/prompts/review.md` 让 AI（Claude Code 默认用 Sonnet）把新问答整理进 `progress.json`：学过哪些知识点、各到什么程度、还缺什么。每次提问，`ask()` 把「关于我」和有关的知识点放在提示词最前面，导师照着调深浅。档案页 `/_me/` 上能写「关于我」、改程度、看该回头看看的和学习足迹，「考考我」跳回那个项目、把题放进输入框（`?draft=`）。
- **Claude Code 模式** 能上网查；默认只读得到这个项目的文件夹和 `sources` 里写的路径（数据目录的 `settings.json` 里 `readAnywhere: true` 时整台电脑都读得到）；只能往项目的 `files/` 里写；不能运行命令。见 `src/runtime/server.mjs` 的 `CLAUDE_TOOLS`。
- **兼容接口模式** 只发消息和附图，默认关闭自动整理，页面隐藏本地文件夹入口。
- **页面自己更新**：开着的页面每两秒问一次 `api/rev`。`src/ui/lesson.html`、`src/ui/library.html`、`src/ai/prompts/lesson.md` 改了就刷新；`topic.json` 变了就重新取项目信息。

## 换成别的 AI（Codex 等）

Codex 和本机脚本由 `src/ai/providers.mjs` 以独立进程执行。支持 Chat Completions 的模型按 `README.md` 配置即可。`src/runtime/server.mjs` 的 `startAgent()` 根据配置分派到 `startClaude()` 或 `src/ai/chat-completions.mjs` 的 `startCompatible()`。输入是一段文字（提示词），输出要边写边交出文字（`onDelta`），查资料时报个状态（`onStatus`），最后给出全文。换成别的命令行 AI，改这一个函数，再照 `CLAUDE_TOOLS` 的意思给它同样的权限（能上网、只读项目文件夹、只写 `files/`、不能运行命令）。画图的质量要实际问几个问题看看，回答格式在 `src/ai/prompts/lesson.md`。

## 文件

| 文件 | 用途 |
|---|---|
| `src/wenchord.mjs` | 命令行入口。用 `node .` 打开，`node . run` 前台运行，`node . stop` 退出，`node . --version` 打印版本 |
| `src/runtime/resources.mjs` | 从安装位置解析页面、模型提示词与资源，不依赖终端当前目录 |
| `src/runtime/window.mjs`、`src/desktop/` | 独立窗口、Electron 桌面窗口与浏览器回退 |
| `src/learning/library.mjs` | 项目列表、主线续学、插问位置、收藏和项目校验 |
| `scripts/build-site.mjs` | 生成宣传片和静态示例课的网页发布目录 |
| `scripts/claude/SKILL.md` | Claude Code 的 skill：安装后复制到技能目录根部，供 Claude Code 发现 |
| `scripts/install.sh` | 安装和更新（Mac、Linux）：从本地复制到 `~/.claude/skills/wenchord/`、找或下载 Node、运行 `scripts/shortcuts.mjs` |
| `src/runtime/environment.mjs` | 应用名称、启动标识、默认端口和数据目录。若新目录不存在且旧目录 `~/.vibe-learning/` 已存在，在原处沿用记录 |
| `scripts/shortcuts.mjs` | 装好以后做的事：做图标、桌面快捷方式、打开首页，最后打印给用户的几句用法 |
| `src/runtime/server.mjs` | 本机 HTTP 服务。由命令行入口调用。`node .` 打开首页，`node . <项目>` 打开某个项目，`stop` 关掉，`run` 前台运行。首页、开新项目（后台开题）、学习页、存取问答、提问都在这里 |
| `src/ui/shell.mjs`、`src/ui/theme.css` | 三页共用的导航、图标、配色、模型名称和可用能力 |
| `src/ai/providers.mjs`、`src/ui/model-picker.html` | 账号客户端、脚本、API 选择与测试，连接密钥只在内存保留 |
| `packaging/` | 本机打包和检查 Windows x64 单文件与 Linux amd64 deb，见 `docs/releases.md` |
| `src/ai/chat-completions.mjs` | 模型服务配置，Chat Completions 请求、图片、流式输出与中断 |
| `src/learning/examples.mjs` | 使用相同模板生成离线样例到 `local/preview/` |
| `src/ui/pages.mjs` | 把 `topic.json` 和回答格式填进 `src/ui/lesson.html` |
| `src/ui/lesson.html` | 学习页，所有项目共用，不为某个项目改它。AI 画的 SVG 在这里清理（去掉脚本和外部资源、给 id 加前缀）后放进页面 |
| `src/ui/library.html` | 首页：开新项目、学过的项目、收进来的思维模型、学习档案的入口 |
| `src/ui/profile.html` | 学习档案页（`/_me/`）：关于我、AI 眼里的你、该回头看看的、学过的知识点和程度（能改）、学习足迹 |
| `src/learning/mastery.mjs` | 学习档案：读写 `profile.json`、`progress.json`，挑出没整理的问答、把 AI 整理的结果并进去，每次提问前拼好「学习档案」那一段 |
| `src/learning/knowledge-tree.mjs`、`src/ai/prompts/organize.md` | 根据目录和名称向模型请求知识树建议，在本机预览、校验、应用和撤销路径变化 |
| `src/ai/prompts/review.md` | 整理学习档案：后台的 AI 照它把新的问答整理成知识点、程度、还缺什么 |
| `src/ai/prompts/lesson.md` | 回答格式：页面上的 AI 每次都照它答 |
| `src/ai/prompts/plan.md` | 开题：新项目建好后，后台的 AI 照它起标题、写底稿、想接着问的问题 |
| `src/ai/prompts/materials.md` | 看资料：学习者加进来一个自己的文件夹（项目、代码、笔记），后台的 AI 照它只读地看一遍，写一句话和一份项目地图 |
| `docs/data-format.md` | 数据目录、`topic.json`、`data/qa/` 的格式 |
| `scripts/check-project.mjs` | `node scripts/check-project.mjs <项目目录>`：查数据格式，再用无头 Chrome 打开学习页，在六种屏幕尺寸下，把各项交互都点一遍 |
| `scripts/live-session.mjs` | `node scripts/live-session.mjs <服务地址> <一句话> <截图目录>`：用 Chrome 调试协议按真实时间走一遍「首页写一句话 → 跳进新项目 → 等回答写完」，会真的花一次回答的额度 |
| `scripts/launchers/macos.mjs` | `node scripts/launchers/macos.mjs [文件夹]`：做「问弦 WenChord.app」，点它等于运行 `node .`。应用里记着 node、这个文件夹的位置和做的时候的 PATH；每次打开从登录 shell 里取代理设置交给 claude。名字不要改：改了，用户桌面上的快捷方式会失效 |
| `scripts/launchers/linux.mjs` | Linux 版的 `scripts/launchers/macos.mjs`：`node scripts/launchers/linux.mjs [文件夹]`，在 `~/.local/share/applications/` 放 `wenchord.desktop`，在 `~/.local/share/wenchord/` 放启动脚本 `launcher.sh` 和图标。启动脚本记着 node、这个文件夹的位置和做的时候的 PATH；每次打开先从登录 shell 取代理，取不到再用 GNOME 系统设置里的手动代理。`.desktop` 里有一行 `X-WenChord-Id`，同名的别的启动项不动 |
| `src/assets/mark.svg`、`src/assets/icon.icns` | 应用的图标。改了 `mark.svg`，用无头 Chrome 截成 1024 的透明 PNG，`sips` 缩成各个尺寸，`iconutil` 生成 `icon.icns`。图里不要自带阴影，系统会加 |
| `vendor/` | 页面用的开源库（marked、DOMPurify、KaTeX），服务从 `/_vendor/` 发给页面，不从 CDN 取 |
| `docs/design.md` | 设计记录 |
| `docs/learning-science.md` | 设计背后的研究证据 |
| `docs/images/` | 历史截图 |

服务默认在 `127.0.0.1:4186`（`WENCHORD_PORT` 可改），数据目录 `~/.wenchord/`（`WENCHORD_HOME` 可改），见 `docs/data-format.md`。`src/runtime/server.mjs`、`src/ui/pages.mjs` 改过以后再运行 `node .`，会自动重启服务；`src/ui/lesson.html`、`src/ui/library.html`、`src/ai/prompts/lesson.md` 改了不用重启，开着的页面两秒内自己刷新。

## 改东西

- 对页面有意见，改 `src/ui/lesson.html`；要改回答格式，改 `src/ai/prompts/lesson.md`；改了数据结构，同时改 `docs/data-format.md`。改完对每个项目跑 `scripts/check-project.mjs`，有新交互就在 `scripts/check-project.mjs` 里加一项检查，并确认改之前的版本过不了这项检查。
- 想要的是少。加功能前先问学习者；页面上不放操作说明类的文字。`docs/design.md` 里记着试过、去掉了的东西。
- 回答格式和发给 AI 的材料里，不写要不要读文件、要不要上网查，让它自己安排。
- 改了服务或页面生成模块，服务又正开着（`curl --noproxy '*' 127.0.0.1:4186/__vl` 有回应、`code` 和现在的文件对不上），改完重启一次：打开「问弦 WenChord」（Mac：`open -a "问弦 WenChord"`；Linux：`gtk-launch wenchord`），它发现代码变了会自己重启。页面会自己刷新，服务不会。
- 只在本地提交 git，推送前问学习者。提交说明、代码注释、文档会公开，不写学习者个人的事和他的原话。
- 定下来的设计决定，写进 `docs/design.md`，写清原因。

## 数据

- 学习者的问答和资料，不改不删，除非他要求。改数据前先看清 `data/qa/` 里有哪些文件、各是什么时候写的，他可能刚在页面上问过。
- 他对回答不满意（看不懂、太简略、太白话）：先找 `src/ai/prompts/lesson.md` 里是哪一条让回答变成这样，改它。要重画已有的回答时，先把项目的 `data/` 和 `topic.json` 复制到数据目录下的 `_backup/<日期时间>-<项目>/`，再按新格式改写 `blocks`，问题和时间不动。
- 重画被备注引用过的回答：别的问答的 `anchor.text` 是在这个回答里选中的原文，页面靠它找位置。重画后要在新回答里挑对应的那一段，改掉 `anchor` 的 `text`、`start`、`end`，再用 `scripts/check-project.mjs` 确认备注还对得上。

## 测试

- `npm test` 在内存和临时目录运行，不需要启动浏览器或模型。`VL_CHECK_DATA=<数据目录> node test/pages.test.mjs` 可以额外只读重放已有问答。页面布局、消毒和选区仍需用 Chrome 验证。

- 截图只看得到静态画面，滚动、溢出、图有没有画出来靠 `scripts/check-project.mjs`。看效果用无头 Chrome 截图：`"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --screenshot=<文件> --window-size=1500,1000 --virtual-time-budget=6000 <地址>`（Linux 上把 Chrome 换成 `google-chrome`）。
- 要测真实的提问、开题，另起一个服务，用临时的数据目录和端口（`WENCHORD_HOME=<临时目录> WENCHORD_PORT=4188 node . run`），测完删掉，别动学习者真实的数据。关这个测试服务用 `WENCHORD_PORT=4188 node . stop`，不要用 `pkill -f "wenchord.mjs run"`：学习者自己的服务也可能是这条命令，会被一起关掉。
- 测安装：`WENCHORD_SOURCE=<本地文件夹> WENCHORD_DIR=<临时目录>/skill WENCHORD_HOME=<临时目录>/data WENCHORD_APP_DIR=<临时目录>/apps WENCHORD_DESKTOP=<临时目录>/desktop WENCHORD_NO_OPEN=1 bash scripts/install.sh`，不碰真的「应用程序」、桌面和 skill。Linux 上再加 `WENCHORD_LAUNCHER_DIR=<临时目录>/launcher`，不碰 `~/.local/share/wenchord/`。
- 在 Claude Code 的 Bash 里测服务时，`curl` 加 `--noproxy '*'`，不然本机请求可能被转给代理。

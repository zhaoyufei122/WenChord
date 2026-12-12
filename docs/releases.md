# 问弦的本地版本与内测包

| 版本 | 可以从这里继续做什么 |
| --- | --- |
| `v0.2.0` | 浅蓝界面、分步推导、学习地图、复述与迁移练习 |
| `v0.3.0` | Windows 和 Linux 分发、首次连接 AI、并行提问与动态切换 |
| `v0.4.0` | 主线和追问分开续学、分层知识树与 AI 调整、独立窗口和返回动效 |
| `v0.4.1` | Linux 圆角窗口试用，支持回到原浏览器窗口 |
| `v0.4.2` | Linux 单层无框顶栏、异常回到浏览器、项目配图 |
| `v0.4.3` | 上次学习领域的装饰插画、分组资料和 Linux 桌面启动修复 |
| `v0.4.4` | 可调整的三栏布局、按学习主题生成线稿、Linux 应用菜单与窗口图标 |
| `v0.4.5` | 阅读与追问分开，只有主动点选才带入步骤或图表读数 |
| `v0.4.6` | 统一源码入口、按功能组织程序、独立放映页和在线示例课 |
| `v0.4.7` | 修复桌面启动时 Claude Code 未读取系统手动代理的问题 |

## v0.4.7 预览版

[本版说明与已知限制](releases/v0.4.7.md) · [上一版](releases/v0.4.6.md) · [下载与校验文件](https://github.com/zhaoyufei122/WenChord/releases)

v0.2 到 v0.4.4 是本地迭代记录。公开仓库从 v0.4.5 起提供源码和演示。预览版的安装包单独放在 Releases 里。

[预览版工作流](../.github/workflows/preview.yml)在主仓库的 `main` 分支收到本版发布说明时运行，也可在 Actions 手动触发。工作流测试当前提交、打包、验证本机服务和六种尺寸的页面，在 Windows 上预置已校验的 Node.js，启动同一份 EXE 并连接模拟 Claude 客户端。通过后创建预览版，再重新下载三个附件核对。已有发布不会被覆盖。

## 试用时重点看什么

目前先验证 v0.4 系列的首次使用流程。先让一位 Windows 用户和一位 Linux 用户各自试装，记录第一次需要帮助的地方。建议用下面三项判断是否适合扩大试用。

- **能独立开始**　普通账户拿到一个文件即可启动。无需模型账号就能完成示例课里的分步推导和图表操作，下载失败后能找到恢复办法。
- **能学自己的问题**　用自己的 AI 完成一次真实提问、一次带引用的追问和一次复述。等待出题时发出另一问，两条回答各自回到原处。
- **能放心回来**　从菜单退出后，界面填写的密钥不再可用。次日重开能分别找回主线和追问，项目、复述和知识树仍然在。

若需要修复安装、提问或保存问题，保留现有标签，修复后递增补丁版本并重新打包复测。准备公开时核对提交历史中的个人信息、依赖许可、安装说明和校验文件。选择与安装包对应的标签，创建 GitHub Pre-release，附上两个平台的包和 `SHA256SUMS`，列出已验证的系统和已知限制。

### v0.5 候选方向

先验证长资料分课与并列主题。学习者说明基础后预览课程，按需跳过已会的内容。每节课独立保存主线、追问和续学位置，跨课只引用确认过的要点。普通提问保留原来的直接入口。

用试用反馈决定后续顺序，候选项还有连接失败时的提示、备份与恢复、折叠树和思维导图的对照试用。macOS 安装包留到 Windows、Linux 试用之后。

## 从旧版本重新开始一条开发分支

在仓库根目录运行。命令创建另一个工作目录，保留当前目录和当前分支。先用 `git tag` 确认需要的版本在当前仓库里。

```sh
git worktree add -b explore-0.4.6 ../WenChord-from-0.4.6 v0.4.6
cd ../WenChord-from-0.4.6
WENCHORD_HOME="$PWD/local/test-data" WENCHORD_PORT=4190 node .
```

应用数据独立于 Git。旧版本试验请使用独立的数据目录和端口，避免两个服务同时写同一批学习记录。

## 构建与验证

在 x86_64 Linux 上使用 Python 3.10+、GNU GCC、GNU binutils（支持 i386pep）、libLLVM 15 至 21、dpkg-deb 和 desktop-file-utils。准备官方 [Node.js v22.23.2](https://nodejs.org/en/blog/release/v22.23.2) 的 `node-v22.23.2-linux-x64.tar.xz`。构建脚本默认从 nvm 缓存读取，也可以用 `--runtime /绝对路径/文件名.tar.xz` 指定。构建时校验摘要，全程本地执行。

```sh
npm test
python3 packaging/release.py
python3 packaging/verify.py
```

版本来自 `package.json`。包和校验表在 `local/releases/v<版本号>/share/`。每次只给试用者发对应平台的一个文件。不要发送个人数据、`server.log`、开发用的 Git bundle 或整份工作目录。

- Windows 启动器用 Microsoft x64 调用约定编译，通过 LLVM 生成 COFF 对象和资源，链接系统 DLL 的导入库。程序带有问弦图标和清单，按当前用户权限运行。首次需联网向 nodejs.org 获取 Windows x64 版运行环境，SHA-256 校验通过后方可启动。应用与运行环境保存在 `%LOCALAPPDATA%\WenChord`。
- Linux deb 自带运行环境，安装到 `/opt/wenchord`，菜单和 `wenchord` 命令都可以启动。`wenchord stop` 可以关闭服务。
- 检查脚本从 Windows 文件表还原资源，核对包内文件清单、内容、摘要和桌面入口，再用 Linux 运行环境启动两份应用的内存测试。这个过程不能代替 Windows 真机上双击、下载和浏览器的验证。

### Linux 窗口检查

Linux 包带有 `desktop/` 下的窗口代码，Electron 运行环境单独安装。优先使用 `WENCHORD_ELECTRON` 指向的绝对路径，默认检查 `/usr/bin/electron`。开发机使用 Electron 44.4.5。缺少组件、系统不支持运行时沙箱或首屏加载失败时自动使用浏览器。Windows 的启动方式保留。

- 在源码目录运行 `node test/window.test.mjs` 检查启动通知、失败回退、窗控、页面隔离和渲染进程异常恢复。窗口事件由测试模拟。
- 桌面试用时双击标题栏最大化和还原，测试拖动、缩放、返回、打开外链和在回答未结束时关闭。
- 用 `WENCHORD_WINDOW=chrome wenchord` 对照原先的浏览器窗口。直接用默认浏览器仍可设置 `WENCHORD_BROWSER=1`。

## 真机验收

1. Windows 10/11 x64 的普通账户双击程序，确认下载。第二次启动复用缓存，重开服务后仍能看到项目。断网时若缺少运行环境，应显示下载失败。内测版尚未签名。
2. 在 Ubuntu 或 Debian x64 安装 deb，从应用菜单打开。检查独立窗口与默认浏览器这两个入口。
3. 先看示例课，再用本机已登录的客户端或自己的 API 测试连接。填入密钥后，确认服务退出后需要重新输入。
4. 发送「考考我」，换一个连接，选中算式追问。在输入框写第三条草稿，停止其中一问，确认另一问能完成。点学习地图回到原问题，刷新后查看已完成记录。
5. 从首页分别续学主线和追问，检查顶栏原题入口。打开知识树，固定一个目录，使用 AI 预览分组，部分应用后撤销，核对程度和原始记录。
6. 记录版本、系统、操作与现象。分享截图前遮住密钥、个人资料和私人提问。

## 本地版本备份

标签创建后按版本保存源码和 Git 历史。可以在新目录从 bundle 恢复仓库。源码 ZIP 不含历史，适合只查看当时的文件。

```sh
version=v0.4.7
dir="local/releases/$version"
mkdir -p "$dir"
git archive --format=zip --prefix="WenChord-$version/" -o "$dir/WenChord-$version-Source.zip" "$version"
git bundle create "$dir/WenChord-$version.bundle" "refs/tags/$version"
git bundle verify "$dir/WenChord-$version.bundle"
git clone -b "$version" "$dir/WenChord-$version.bundle" ../WenChord-restored
```

本地打包与备份脚本不执行推送。Git 历史可能包含个人信息，备份留在本机。

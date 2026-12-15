# 运行和数据管理

## 启动

从[发布页](https://github.com/zhaoyufei122/WenChord/releases/tag/v0.5.0-alpha.1)下载对应安装包。Windows 双击 EXE，Linux 双击 DEB 安装后从应用菜单打开「问弦」。启动器优先打开桌面窗口，也能在浏览器打开。默认地址为 [127.0.0.1 端口 4196](http://127.0.0.1:4196/)。

关闭窗口后服务仍可在后台运行。要完全退出，请在顶部 AI 菜单点「退出问弦」，再点「确认退出」。有任务在进行时请先完成或取消。

使用源码时，在含 `package.json` 的目录执行 `node .`。只运行服务用 `node . serve`。停止服务用 `node . stop`。

执行 `node . demo` 会生成四个练习项目。打开 `local/demo/index.html` 试用，离线页面只在当前会话中保留练习状态。

Windows 预览包首次打开需要下载匹配的 Node.js 运行环境，程序会先核对校验值。Linux 的 amd64 包自带 Node.js。已有安装的电脑建议先用独立目录测试，安装同名系统包可能替换系统安装的程序。

## 模型

在顶部选择连接。命令行客户端需要预先在系统中安装并登录，API 连接需要基础地址、模型名称和可选的密钥。连接测试会发送一个短请求，可能计费。

- 使用 `WENCHORD_PROVIDER=compatible`、`WENCHORD_MODEL`、`WENCHORD_BASE_URL` 和 `WENCHORD_API_KEY` 可以指定默认 API。远程接口使用 HTTPS，本机地址允许 HTTP。基础地址不用附加聊天接口路径。
- 从界面输入的密钥只在本次服务进程中保留。连接名称、地址等非密钥信息保存在 `connections-v2.json`。
- 要接入脚本，在数据目录内创建 `settings.json`。下例中的程序路径需要替换为自己信任的可执行文件。问题通过标准输入交给程序，标准输出是回答。脚本在临时目录中执行，具有当前账户的系统权限。

```json
{"scripts":[{"id":"local-notes","name":"本机助教","program":"/absolute/path/to/assistant","args":[]}]}
```

- 学习资料采用明确选择的方式加入。文件夹中只列出可用的文本类文件，勾选后每份最多保存 12,000 个字符。发送问题时，新选资料或勾选带入的资料最多发送 12 份，每份开头 3,200 个字符。图片通过支持图片的连接发送。长篇 PDF 可先导出需要讲解的文字。
- 主线按最近四个主问题构造上下文。引用追问截取通往该问题的最近四层。档案整理只发送项目标题与已有分类，确认前不写入分类结果。

## 保护记录

数据目录由 `WENCHORD_HOME` 指定，默认是用户主目录下的 `.wenchord`。修改 `WENCHORD_PORT` 可以为另一个数据目录选取独立端口。请避免同时对同一目录启动多份写入服务。

退出程序后复制整个数据目录即可备份。资料、问答和图片可包含个人信息，不要提交到公开仓库。归档只改变显示位置，可以在档案中恢复。

### 导入旧项目

先退出两版问弦，备份原目录。首次打开新版时项目列表可能为空。导入需要指定原目录，程序不会自动扫描个人文件夹。

已安装 Linux 包的用户可以直接执行 `wenchord import "/path/to/records"`。请将示例路径替换成旧项目目录。如果使用 Windows 或想在导入前检查数据，请下载并解压[同版本源码](https://github.com/zhaoyufei122/WenChord/archive/refs/tags/v0.5.0-alpha.1.zip)，安装 Node.js 20 或更新版本，在源码目录中执行以下命令。

```sh
node scripts/check-project.mjs "/path/to/records"
node . import "/path/to/records"
```

第一条在临时目录检查，第二条才创建新版副本。支持包含 `topic.json` 和 `data/qa/` 的单个项目，或包含多份此类项目的父目录。压缩备份需要先解压。相同项目重复导入时跳过，不自动合并两份记录。

保留问题、图解、复述关系、追问关系和可读取的本地附图。可导入的图片类型为 PNG、JPEG 和 WebP，每张不超过 5 MB。原有划线以收藏标记保留，资料只保留引用或摘要。独立的旧版复习日程、精确文字标记、全局档案和连接凭据不会自动迁移。请保留原文件。

## 开发检查

```sh
npm test
npm run check
npm run preview
```

Linux x86-64 构建使用 `python3 packaging/release.py --runtime /path/to/node-v22.23.2-linux-x64.tar.xz`，需要 GCC、LLVM、binutils 和 dpkg-deb。构建程序校验 Node.js 压缩包，并从明确的文件清单生成两个平台的文件和 SHA256SUMS。

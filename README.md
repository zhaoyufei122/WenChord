<p align="center">
  <a href="docs/media/wenchord.mp4"><img width="100%" src="docs/media/watch.svg" alt="问弦 WenChord，播放《第三行》"></a>
</p>

# 问弦 WenChord

**AI 已经讲到最后一行，你还在想第三行为什么变号。**

问弦把一个问题拆成几个能自己验证的小步骤。可以停在某行继续问，也可以关上讲解，用自己的话重新讲一遍。它把费曼学习法和大语言模型放进同一个本地学习空间。

[**下载 Windows 版**](https://github.com/zhaoyufei122/WenChord/releases/download/v0.5.0-alpha.1/WenChord-0.5.0-alpha.1-Windows-x64.exe)　·　[**下载 Linux 版**](https://github.com/zhaoyufei122/WenChord/releases/download/v0.5.0-alpha.1/WenChord-0.5.0-alpha.1-Linux-amd64.deb)　·　[版本说明](https://github.com/zhaoyufei122/WenChord/releases/tag/v0.5.0-alpha.1)　·　[运行指南](docs/guide.md)

## 安装预览版

**v0.5.0-alpha.1**　[SHA256 校验文件](https://github.com/zhaoyufei122/WenChord/releases/download/v0.5.0-alpha.1/SHA256SUMS) · [回到 v0.4.7](https://github.com/zhaoyufei122/WenChord/releases/tag/v0.4.7)

| 系统 | 第一次打开 |
| --- | --- |
| Windows 10 / 11 x64 | 双击 EXE。首次需要联网，从 nodejs.org 下载并校验 Node.js，之后会复用。预览包尚未签名。 |
| Ubuntu / Debian x64 | 双击 DEB 安装，在应用菜单搜索「问弦」。包内带有 Node.js，未安装 Electron 时可用浏览器窗口。 |

**从 0.4.x 升级**　请先退出旧版并备份学习目录。新版使用独立的数据目录，第一次打开需要[手动导入旧项目](docs/guide.md#导入旧项目)。Linux 安装同名软件包会替换原程序。

## 用一节课试试

1. 打开顶部的 AI 菜单，点「先试一节示例课」。示例使用预设内容，无需账号。
2. 进入「梯度下降与学习率」，翻到第三行，拖动学习率。试着预测哪一次更新会越过最低点。
3. 想问自己的问题时，回到首页，连接 Claude Code、Codex、兼容 Chat Completions 的 API 或本机脚本。[接入自己的 AI](docs/guide.md#模型)

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/poster.png">
    <img src="docs/media/lesson.gif" width="96%" alt="梯度下降分步练习示意">
  </picture>
</p>

[观看 45 秒短片《第三行》](docs/media/wenchord.mp4) · [设计记录](docs/design.md)

## 学习空间

| 想做什么 | 在问弦里怎么做 |
| --- | --- |
| 从基础读论文 | 用「学习起点」说明已有基础，附上整理过的文字，先生成小课路线 |
| 对某一步有疑问 | 点这一步的问号，或在正文中选一段文字追问 |
| 等出题时还想继续学 | 发起练习，切换模型继续追问，分别打开完成的回答 |
| 找回发散出去的问题 | 在项目内搜索，或在路线图里沿着主线和分支返回 |
| 梳理学习记录 | 在「学习档案」检查掌握情况，预览并选择 AI 给出的分类建议 |

## 从源码运行

安装 Node.js 20 或以上版本，推荐 Node.js 22。在源码目录执行 `node .` 启动问弦。只想离线体验时，执行 `node . demo`，双击生成的 `local/demo/index.html`。

## 数据与许可

新版项目保存在 `~/.wenchord/notebooks/`。导入已有学习项目时读取原文件，并写入独立副本。请参阅[数据与连接说明](docs/guide.md)。使用外部模型时，问题和本轮需要的上下文会发送给你选择的服务商。

本分支的程序使用 [MIT 许可](LICENSE)。配套数学排版、Markdown 和内容过滤组件各自保留[第三方许可](vendor/README.md)。

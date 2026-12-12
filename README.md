<p align="center">
  <a href="https://zhaoyufei122.github.io/WenChord/#play">
    <img src="docs/media/watch.svg" width="100%" alt="问弦 WenChord · 一步步看懂，再用自己的话讲出来。点击播放 45 秒短片《第三行》。">
  </a>
</p>

<p align="center">
  <a href="https://zhaoyufei122.github.io/WenChord/#play"><b>▶ 看宣传片</b></a>　·　<a href="https://zhaoyufei122.github.io/WenChord/demo/gradient.html"><b>在线试一课</b></a>　·　<a href="#安装">下载问弦</a>　·　<a href="#接入自己的-ai">接入 AI</a>　·　<a href="docs/guide.md">使用指南</a>
</p>

你问 ChatGPT，梯度下降是怎么回事。AI 写完了整页推导，你还停在第三行。

**「这里明明做的是减法，为什么结果反而变大了？」**

问弦是一款基于费曼学习法和大语言模型的交互式学习软件。点「下一步」，一次看一行。哪里没懂，就点那一行的问号。临时想到别的问题，选中一句话在右侧追问，原来的推导留在眼前。

<p align="center">
  <a href="https://zhaoyufei122.github.io/WenChord/#play">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/poster.png">
      <img src="docs/media/lesson.gif" width="100%" alt="分步展开梯度下降的推导，点第三行的问号，再选中「向右走」在右侧追问。点击动图可看完整演示。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://zhaoyufei122.github.io/WenChord/#play">观看《第三行》</a>　·　45 秒 · 1080p · 配乐动画　·　<a href="docs/media/wenchord.mp4?raw=1">下载 MP4</a>
</p>

**如果一步跨过最低点，损失就一定变大吗？** 短片后半段，拖一拖学习率，再试着把原因讲给同学听。[打开示例课，自己算一次](https://zhaoyufei122.github.io/WenChord/demo/gradient.html)

## 安装

[**v0.4.7 预览版**](https://github.com/zhaoyufei122/WenChord/releases/tag/v0.4.7) · [SHA256 校验文件](https://github.com/zhaoyufei122/WenChord/releases/download/v0.4.7/SHA256SUMS) · [从源码运行](#从源码运行)

| 系统 | 安装包 | 第一次打开 |
| --- | --- | --- |
| Windows 10 / 11 x64 | [下载 Windows 版 · EXE](https://github.com/zhaoyufei122/WenChord/releases/download/v0.4.7/WenChord-0.4.7-Windows-x64.exe) | 双击运行，首次联网下载并校验 Node.js，以后复用缓存。 |
| Ubuntu / Debian x64 | [下载 Linux 版 · DEB](https://github.com/zhaoyufei122/WenChord/releases/download/v0.4.7/WenChord-0.4.7-Linux-amd64.deb) | 双击安装，从应用菜单打开问弦。包内已带 Node.js。 |

从 [v0.4.6](https://github.com/zhaoyufei122/WenChord/releases/tag/v0.4.6) 升级时，先在 AI 菜单点「退出问弦」，再运行新版。原来的学习记录会保留。v0.4.7 修复了从桌面启动时 Claude Code 可能连不上网的问题。[查看连接排查方法](docs/guide.md#选择模型)

首次打开可以点 **先试一节示例课**，不用注册账号，也不用配置密钥。安装包尚未签名，Windows 首次下载运行环境和真实账号登录仍需试用反馈。Linux 的无边框窗口使用可选的 Electron，未安装或启动失败时会回到浏览器。[启动与退出说明](docs/guide.md#安装与退出)

### 从源码运行

下载并解压源码。在含 `package.json` 的目录打开终端，运行 `npm start` 或下面的命令。需要 Node.js 18 或更新版本，依赖已随项目提供。

```sh
node .
```

启动后会打开[本机首页](http://127.0.0.1:4186/)。用 `node . stop` 停止服务。只想离线体验时，运行 `npm run preview`，再打开 `local/preview/index.html`，可以选梯度下降、向量、自注意力或声音波形。

## 先试一节课

**无需账号。** [直接在浏览器体验](https://zhaoyufei122.github.io/WenChord/demo/gradient.html)，或在问弦首次启动时点「先试一节示例课」。短片和示例课采用预设问答。在线示例可以翻步、拖动参数，发送新问题需在本机接入自己的 AI。

1. **算一步。** 在第一问点两次「下一步」。第三行算出 `0 − 0.3 × (−4) = 1.2`。点行旁的问号，看看提问框自动带上了什么。
2. **拖一下。** 保持起点为 0，把学习率从 0.3 调到 0.5，再调到 1。看看箭头落在哪里，损失怎么变。
3. **换你讲。** 试着给刚入门的同学解释方向和步长。把学习率改成 **0.75**，先猜一猜，跨过最低点后损失还会下降吗？

<details>
<summary><b>想好再展开，核对你的解释</b></summary>

会。参数从 0 走到 3，越过了最低点 2。原来离最低点有两格，现在只差一格，所以这条抛物线上的损失从 5 降到了 2。

当学习率是 1 时，参数走到 4，离最低点还是两格，损失又回到了 5。两次都跨过了最低点，结果却不同。

</details>

## 接入自己的 AI

示例课可以预览提问草稿。想发出新问题、让 AI 听你复述，或点「换个条件考我」，回到首页选择一种连接。

- **已有客户端**　在本机安装并登录 Claude Code 或 Codex CLI，重启问弦后选择对应客户端。
- **自己的 API**　点「添加 API」，填入兼容 Chat Completions 的基础地址、模型 ID 和密钥，点「测试连接」，再点「添加并使用」。
- **本机脚本**　按[脚本配置说明](docs/data-format.md#本机脚本)接入自己的程序。

学习记录保存在本机。提问时，问题和相关上下文会发给所选服务，测试连接和提问可能产生费用。界面填写的密钥只保存在服务内存里。关闭窗口后服务仍在运行，结束时请在右上角的 AI 菜单点「退出问弦」。[了解数据与隐私](docs/guide.md#记录与隐私)

## 下次从哪里继续

- **让目录、正文和插问各有位置。** 目录在左，讲解居中，选中内容的追问放在右侧。点右上角「设置」可调两边宽度。[调整学习页布局](docs/guide.md#学习页布局)
- **等出题时，继续问。** 可以并行追问，也可以切换 AI。已经发出的任务继续由原来的模型回答。[并行提问](docs/guide.md#出题时继续问)
- **岔开聊了几句，也能找回原题。** 首页分开保留主线和追问入口，学习地图能带你回到追问的那一句。[找回学习位置](docs/guide.md#找回学习位置)
- **让资料随手可查。** 本地文件和网页分组显示。展开一条资料就能看到来源和说明。[管理资料](docs/guide.md#管理资料)
- **把学过的内容收进知识树。** 比如「机器人 → VLA → 模型结构」。色条显示掌握程度，AI 整理的目录可以先预览再应用。[整理学习档案](docs/guide.md#用知识树整理学习档案)

## 参与试用

如果问弦帮你弄懂了一步，欢迎点个 **Star**。也欢迎到 [Issues](https://github.com/zhaoyufei122/WenChord/issues) 留下你第一次卡住的地方，写明系统、版本、做了什么和实际看到的结果。请遮住密钥、私人对话和个人资料。

[源码目录](src/) · [学习方法](docs/learning-science.md) · [设计记录](docs/design.md) · [版本计划与打包](docs/releases.md) · [开发与测试](docs/guide.md#开发) · [MIT 许可](LICENSE) · [第三方许可](vendor/README.md)

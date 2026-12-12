# 文件格式

新安装使用 `~/.wenchord/`。若该目录尚不存在而 `~/.vibe-learning/` 已存在，则在旧目录中继续读写。可用 `WENCHORD_HOME` 显式指定数据目录，`WENCHORD_PORT` 指定端口（默认 4186）。兼容旧的 `VIBE_LEARNING_*` 配置，新变量优先。

| 文件 | 谁写 | 内容 |
|---|---|---|
| `profile.json` | 学习者（档案页的「关于我」） | `{"learner": "学习者是谁、喜欢怎么学", "updatedAt": "…"}`，每次回答都带上这段；没有就用默认的 |
| `progress.json` | 服务（后台整理），学习者在档案页上能改 | 学习档案：学过哪些知识点、各到什么程度、还缺什么，格式见下面 |
| `connections.json` | 本机服务 | 界面所选连接的 `active` 编号和 `profiles` 列表。每个 API 只存 `id`、`baseUrl`、`model`、`label`、`needsKey`，不存密钥 |
| `settings.json` | 学习者（可选） | 模型、文件访问和自动整理选项，见下文 |
| `server.log` | 服务 | 日志 |
| `<slug>/topic.json` | 首页开项目时服务写，后台开题再补全 | 项目名、学习者、资料在哪、底稿、起步问题 |
| `<slug>/data/qa/<id>.json` | 页面写 | 一次问答 |
| `<slug>/files/` | 页面上的 AI 写 | 学习者让它存下的资料（Markdown） |
| `<slug>/media/`、`<slug>/source/` | 做课程的工具 | 只有课程项目有：笔记里的截图；老师的原话，一块一份 |
| `_course/…` | 做课程的工具 | 只有课程项目有。下划线开头，不算项目 |
| `_deleted/<日期时间>-<slug>/` | 服务 | 首页上删掉的项目，整个挪到这里，首页不再列。挪回数据目录、去掉前面的日期时间就找回来了。下划线开头，不算项目 |
| `_deleted/<slug>-备注/qa/<id>.json` | 服务 | 学习页上删掉的备注（连同挂在它下面的备注），每个问答挪到这里。挪回 `<slug>/data/qa/` 就找回来了 |

学习页不再生成 `index.html`：服务每次打开都用 `src/ui/lesson.html` 现场生成。以前留下的 `index.html`、`meta.json` 没用了，留着不影响。

学习者的问答和资料，不改不删，除非学习者要求。改数据前先看清每个文件是谁写的，学习者可能刚在页面上问过。

## settings.json

已有设置可以继续用。手动修改文件后重启服务，界面内切换立即生效。

| 字段 | 含义 |
|---|---|
| `provider` | 显式设为 `"claude"` 使用 Claude Code，`"codex"` 使用 Codex CLI，`"compatible"` 使用 Chat Completions。新安装从界面选择 |
| `model` | 兼容接口必填，服务端识别的模型名 |
| `baseUrl` | 兼容接口的前缀，默认 `http://127.0.0.1:11434/v1`，程序会拼上 `/chat/completions` |
| `readAnywhere` | 仅 Claude Code 生效。设为 `true` 会放开整台电脑的读取权限，默认只读项目和已加入的资料目录 |
| `autoDigest` | 是否自动整理历史问答。界面配置的连接默认关闭，只通过旧配置使用 Claude Code 时沿用原默认值。可以在档案页手动整理 |

`WENCHORD_PROVIDER`、`WENCHORD_MODEL`、`WENCHORD_BASE_URL` 优先于文件里的对应字段。环境变量 `WENCHORD_API_KEY` 仅用于文件或环境配置的兼容接口。通过界面添加的 API 密钥只保留到服务退出。

### 本机脚本

可在 `settings.json` 中增加 `scripts`。程序必须是你信任的可执行文件，使用绝对路径，下例的路径需替换为你自己的文件。

```json
{
  "scripts": [
    { "id": "tutor", "name": "个人导师", "program": "/usr/bin/python3", "args": ["/opt/my-tutor/main.py"] }
  ]
}
```

Windows 可将 `program` 填为本机解释器的绝对路径，如 `C:\\Tools\\Python\\python.exe`。每次请求单独启动一个进程，工作目录为临时目录。脚本读完标准输入的 UTF-8 提示词，将模型的原始回答写到标准输出，日志写到标准错误，完成后退出。开题、讲解与整理的输出约定随本次提示词传入。不要把账号或密钥放在 `args` 里。脚本按当前用户权限执行，页面不能登记或修改执行命令。

## progress.json：学习档案

知识树目录从上到下共一至四层，每层 1 到 32 个字。`manualPath` 优先于 `categoryPath`。未设置路径的旧记录沿用 `area` 和本机分类线索，打开档案无需迁移。`GET /api/me` 返回用于显示的 `path`，其中 `manualPath` 是是否固定的布尔值。`POST /api/me/concept` 接受 `{id, path}` 或 `{id, resetPath:true}`。

「AI 整理目录」通过 `POST /api/me/tree` 指定连接和可选要求，返回临时凭据及每个知识点的原路径和建议路径。`POST /api/me/tree-apply` 接受凭据和勾选的知识点 ID。只能写入预览过的目录，任何选中项已被移动或固定时都取消这批写入。撤销使用同一接口和返回的撤销凭据。每份建议和撤销记录仅存于本机服务内存，最长 30 分钟，最多保留 12 份。重启会清除未用的凭据。

启用自动整理后，每存下一个问答，服务等学习者停下来 3 分钟，让所选 AI 照 `src/ai/prompts/review.md` 把还没整理过的问答整理进来，一批最多 30 个。档案页（`/_me/`）上能写「关于我」、看和改程度、点「现在整理」。每次提问，服务把档案里和这个项目、这个问题有关的知识点放在提示词最前面（`src/learning/mastery.mjs` 的 `learnerBlock`）。

```jsonc
{
  "schema": 1,
  "summary": "AI 写的：他在学什么、到了哪一步、哪几块牢、常卡在哪",
  "style": "AI 从问法里看出来的：他喜欢怎么被讲",
  "concepts": [
    {
      "id": "cmx5…",                    // 服务起的
      "name": "优势函数",                // 知识点的通用名字
      "area": "强化学习",                // 原始领域或自动分类的首层
      "categoryPath": ["强化学习", "策略与价值"], // 可选，自动目录
      "manualPath": ["数学", "策略梯度"],       // 可选，学习者手动固定的目录，优先显示
      "level": 2,                        // 1 见过、2 懂大意、3 讲得出、4 会用
      "by": "ai",                        // ai：AI 定的；me：他在档案页上自己定的，AI 不再改，只把它的看法记在 ai 里
      "ai": 2,                           // AI 最近一次给的程度
      "note": "一句话：他懂到哪",
      "gaps": ["还没懂、想错的地方，一条一句"],
      "topics": ["<项目>"],              // 在哪些项目里学过
      "evidence": [{ "qa": "<问答 id>", "slug": "<项目>", "thread": "<哪一页>", "at": "…", "what": "从这个问答看出了什么" }],  // 最近 8 条
      "first": "…", "last": "…",         // 第一次、最近一次碰到（他点「记得」也算）
      "review": "2026-12-05"             // 哪天该回头看一眼：最近一次往后 1、3、7、21 天（按程度）
    }
  ],
  "removed": ["他从档案里删掉的知识点名字，AI 不再加回来"],
  "seen": { "<问答 id>": "整理时这个问答的样子：时间|自评|标黄几处；变了就重新整理" },
  "updatedAt": "…"
}
```

## topic.json

```jsonc
{
  "schema": 2,
  "slug": "mvs1j7ovsvz",             // 小写字母、数字、连字符；和目录名一样
  "title": "VS Code 怎么用",          // 主题名，短
  "scope": "这次想弄懂什么，一句话",
  "learner": "学习者是谁、会什么、为什么学、喜欢怎么学",
  "sources": [                        // 页面上的 AI 需要事实时去读、去查的地方；路径写绝对路径
    { "path": "/Users/me/Projects/my-site", "note": "他自己的代码，主要逻辑在哪个文件" },
    { "url": "https://code.visualstudio.com/docs", "note": "官方文档" }
  ],
  "brief": "底稿：整理好的事实、数字、学习者自己的情况。页面上的 AI 每次都会读到",
  "starters": ["可以从这里问起的问题，2 到 4 个"],
  "illustration": { "lines": [["ink","M 86 106 Q 180 189 274 106"],["gold",180,70,23]] },  // 可选的首页线稿
  "learnerFrom": "profile",           // learner 是照「关于我」（或默认那句）写的：打开学习页时换成现在的「关于我」
  "createdAt": "2026-10-27T00:00:00.000Z",
  "preparing": true,                  // 只在刚开的项目上：后台还在起标题、写底稿；写好了就去掉
  "course": {                         // 只有课程项目有（做课程的工具写，公开版不带这个工具）：一门视频课的一集
    "id": "python",                   // 课的 id：同一门课的几集写一样的，首页按它收成一张卡片，这门课的页在 /_course/<id>/
    "name": "某门课", "no": 1, "total": 9, "teacher": "谁讲的",
    "duration": "2:02:28",            // 视频多长
    "video": "/Users/me/Movies/…/01.mp4"  // 视频文件；页面从 <slug>/video 播放，能拖进度条
  }
}
```

`illustration.lines` 在 360 × 220 画布上定义 2 到 24 笔。第一项是 `ink`、`sky`、`gold`、`soft` 之一。路径笔画的第二项只接受绝对指令 `M L H V Q C Z` 和画布内的坐标。单条规范化路径最多 512 个字符，全部路径最多 3400 个字符。圆和椭圆采用 `[颜色, 中心 x, 中心 y, 半径]` 或 `[颜色, 中心 x, 中心 y, 水平半径, 垂直半径]`。不接受外部资源、原始 SVG 或自定义样式。旧版 `reward`、`robotics`、`doa`、`study` 继续作为本机线稿的名称。

项目没有有效线稿时，普通主线提问可以在讲解之后附加一条 `{"t":"illustration","lines":[…]}`。通过校验的几何数据只保存在新问答的 `illustration` 字段中，未生成有效线稿时记为 `null`，避免反复提示模型。中断、插问、复述和课程不触发补画。读取顺序为项目线稿、完整主线回答的线稿、本机备用图。

当前浏览器的 `localStorage` 使用 `wc-study-project` 记最近打开的项目，用 `wc-reading-layout` 记各页共用的可选宽度 `{"left":200,"right":270}`。目录可设 124–300，插问可设 196–380，单位为缩放前的 CSS 像素。恢复自动会移除宽度记录。

`sources` 里有敏感文件（密钥、密码）时，在 `note` 里写明「只看结构，不写出来」。

学习者自己给的文件夹（学习页顶栏「资料」里加的、首页选的、问题里写到的路径）带 `"mine": true`。加进来时先是 `"scanning": true`，服务让 AI 照 `src/ai/prompts/materials.md` 看一遍，写好 `note`（一句话）和 `map`（项目地图）后去掉 `scanning`。开题的 AI 找的资料接在后面，不会挤掉他给的。最多 8 项。

```jsonc
{ "path": "/home/me/Desktop/my-robot", "note": "一句话：这是什么项目", "mine": true, "map": "项目地图：目录、入口、关键模块……" }
```

## data/qa/<id>.json：一次问答

```jsonc
{
  "id": "q1a17c555744",               // 和文件名一样
  "at": "2026-10-27T00:00:00.000Z",
  "q": "学习者的问题",
  "illustration": null,                 // 仅普通主线问答的补画尝试会写入，见上文
  "model": "个人导师",                 // 可选，发送时界面所选连接的显示名
  "replyTo": { "qa": "<问答 id>", "text": "推导的第几步或图中参数和读数" }, // 可选，追问当时引用的内容，不改变所在页
  "thread": "mvqp1x2abc",              // 可选：在哪条备注那一页里；没有就是开头那一页
  "anchor": { "qa": "<问答 id>", "start": 30, "end": 38, "text": "选中的那段" },  // 只有一条备注的第一个问答有：从哪个问答的回答里、哪一段长出来
  "retell": { "qa": "<问答 id>" },      // 只有一页复述的第一个问答有：复述的是哪个回答。复述页也用 thread 记一页，但不挂在原文下面
  "lesson": { "part": "learn", "no": 2, "from": 1260, "to": 3900, "raw": "/…/source/块2 ….md" },
                                       // 只有课程项目的笔记有（做课程的工具写）：part 是 pre（预习）、learn（学）、review（复习）；
                                       // 学的那几块还有第几块、视频里从几秒到几秒、这一块老师原话的文件。笔记不算学习者问的问题
  "near": "<笔记的问答 id>",            // 只在课程项目开头那一页上学习者问的问题上：问的时候正在看笔记的哪一块，回答就接在那一块后面
  "color": "red",                      // 可选，只在带 anchor 或 retell 的那个问答上：学习者给这一页（这条备注）标的颜色，red、pink、coral、orange、brown、sand、lime、green、mint、teal、cyan、sky、indigo、violet、purple、magenta、gray、slate 之一
  "blocks": [                          // 回答本身：text、view、saved，格式见 src/ai/prompts/lesson.md。课程的笔记里还有 img、fold 和一步一张图的 steps，见下面
    { "t": "text", "md": "……" },
    { "t": "view", "kind": "flow", "…": "…" }
  ],
  "interrupted": true,                 // 可选：回答中途断了，存下的是收到的部分
  "got": "half",                       // 可选：他看完回答自己评的懂没懂：yes（懂了）、half（半懂）、no（没懂）。整理学习档案、之后的回答都会看
  "images": ["media/up-mx3a1b2c.png"], // 可选：问的时候贴的图（最多 4 张），存在项目的 media/ 里，名字以 up- 开头；问的时候服务把图交给 AI
  "marks": [                           // 可选：学习者在这个回答里标黄的地方
    { "start": 12, "end": 40, "text": "标记的原文" }  // 在回答文字（textContent）里的位置；对不上时按原文找
  ],
  "qmarks": [                          // 可选：学习者在自己的问题里标黄的地方，位置算在问题文字 q 里
    { "start": 0, "end": 4, "text": "标记的原文" }
  ]
}
```

页面自己画的两种图（格式和例子见 `src/ai/prompts/lesson.md`）：

- `{"t":"view","kind":"calc","title":"……","alt":"……","given":[{"sym":"w","value":"0","means":"……"}],"lines":[{"tex":"LaTeX 算式","say":"这一行在做什么","key":true}]}`：多行推导。从第一行开始，点「下一步」继续。进度条能直接跳到任一行，当前位置只在页面内存中保存。
- `{"t":"view","kind":"plot","title":"……","alt":"……","x":{"label":"……","min":-1,"max":5},"y":{"label":"……"},"params":[{"name":"w0","label":"……","min":-1,"max":5,"step":0.1,"value":0}],"curves":[{"f":"(x-2)^2+1","label":"……"}],"points":[{"x":"w0","label":"……"}],"tangents":[{"at":"w0","label":"……"}],"arrows":[],"areas":[],"vlines":[],"hlines":[],"readouts":[{"label":"……","f":"……"}],"note":"……"}`：函数图，算式由页面解析，`params` 是能拖的量。

`blocks` 里复述页上 AI 画的图（`kind: "draw"`），学习者点了「收进思维模型」，会多一个 `"kept": "<收进来的时间>"`，首页的「思维模型」一栏就列这些图；再点一下取消，字段删掉。

过程图（`kind: "steps"`，点「下一步」逐步展开，拖动进度轴跳转）有两种写法。每一页的话有两种放法：`say` 是已经画在图里的那句话的纯文字，页面上不另显示，只给目录、搜索和后面的回答读（边讲边画）；`md` 是旧写法，显示在图上面。

- 页面上的 AI 回答用的：只有一张完整的图，`{"t":"view","kind":"steps","title":"……","alt":"……","steps":[{"say":"第 1 页图里那句话"},{"say":"……"}],"svg":"<svg…>"}`。图里的东西标 `data-step="2"`（第 2 页起出来）或 `data-step="2-3"`（只在第 2 到 3 页），翻到哪页亮到哪；不标的一直在。图里的话包在 `data-say="3"` 里：第 3 页出来，翻过去以后变淡。
- 课程笔记用的（做课程的工具写）：一页一张图，`steps` 里每页带自己的 `svg`：`{"t":"view","kind":"steps","title":"……","alt":"……","steps":[{"svg":"<svg…>","say":"这一页图里那句话"}]}`。前面几页的话变淡，画图时就画好。

课程笔记里另外两种块（只有做课程的工具写，页面上的 AI 不用）：

- `{"t":"img","items":[{"src":"media/文件名.jpg","caption":"说明"}]}`：一排截图，点了看大图。
- `{"t":"fold","kind":"raw"|"quiz","title":"……","md":"……"}`：折起来的一段。raw 是老师原话，quiz 是自测题（标题是题目，点开是答案）。

文字里的时间（`0:41`、`0:41:12`，时:分 或 时:分:秒；`0:21–1:05` 算一个）在课程项目里会变成能点的链接，点了视频跳过去。

一页复述也是 `thread` 相同的一串问答，第一个带 `retell`。它在复述合集下面，不在原文那一页的侧栏里。

一条备注就是 `thread` 相同的一串问答；它挂在 `anchor.qa` 那个问答的回答上，那个问答在哪一页，备注就在哪一页的侧栏里。备注里还能再长备注，一层层下去。

旧版本留下的字段（`topic.json` 的 `root`、`base`；问答里的 `tier`、`focus`、`angles`、`ctx`、`pano`、`extra`；`data/meta/map.json`）页面不再用，留着不影响。问答里的 `extra` 还会接在原回答后面显示。

# AV 影片管理器 — 项目规划

> 代号：**Vaultra**（暂定）
> 定位：**轻量级 Windows 桌面应用**（Tauri 2 单 exe，仅本机运行）。核心功能 = **可视化影片管理 + 元数据刮削**。视频文件 **100% 只读**，所有元数据独立存储，仅在软件内与视频文件做路径链接。

---

## 1. 项目定位

| 维度 | 说明 |
|---|---|
| 产品形态 | **Windows 桌面应用**（Tauri 2 单 exe）。无 Web 服务、无端口监听、无浏览器访问、无局域网/多端功能 |
| 核心价值 | 把硬盘里散乱的影片 → 自动识别番号 → 整理成可视化海报墙媒体库，随时找到想看的 |
| 核心功能 | ① 可视化影片管理（主）② 元数据刮削（辅, M2 实现） |
| 播放方式 | 不内置播放器。点「播放」→ 直接唤起本机系统播放器（可配置 PotPlayer/VLC/MPV 或系统默认） |
| **数据原则** | **视频文件 100% 只读，绝不修改/移动/重命名**。软件内显示的名称、演员、标签等全部信息存独立数据（SQLite + 图片缓存），仅通过文件路径与视频链接 |
| 边界 | 仅 Windows 本机、单用户、无内置播放器/转码/账号/下载/字幕 |

**一句话**：番号进，海报墙出；视频文件一个字节都不动，管理数据全部另存。

**容量基线（2026-09-20 修正）**：按实际使用场景，常规规模为 **200-1,000 部**，正式验收上限为 **2,000 部**。2,000 部是性能与复杂度的设计预算，不代表承诺支持 10,000-20,000 部；只有真实库存超过该规模并出现可复现问题，才重新评估分页、FTS5 等额外机制。封面墙仍保留虚拟滚动，避免 1,000 部以上把全部封面节点同时挂到 DOM。

## 2. 竞品分析与差异化

| 项目 | 类型 | 特点 | 我们的差异点 |
|---|---|---|---|
| [Stash](https://github.com/stashapp/stash) | Go 开源自托管（Web） | 功能全、刮削欧美源为主 | 桌面应用即装即用（无需开浏览器/端口）、中文优先、javdb 数据源 |
| [Javinizer](https://github.com/javinizer/javinizer) | Jellyfin/Emby 插件 | 依赖 Jellyfin | 独立轻量应用，无需装 Jellyfin |
| [Movie_Data_Capture (MDC)](https://github.com/kh-Chen/Movie_Data_Capture_Clean) | Python 刮削器 | 面向 Emby 整理、无自带界面 | 自带可视化界面，刮削只是辅助 |
| [AVDC](https://github.com/moyy996/AVDC) | 刮削工具 | 命令行/配置式 | 图形化管理、手动匹配 UI |
| [JavSP](https://github.com/Yuukiy/JavSP) | 整理工具 | 重命名/整理为主 | 以媒体库浏览体验为核心 |

**结论**：不做刮削器，做「媒体库管理器」。竞争壁垒在三点 —— ① 中文友好 + 亚洲源数据质量；② 现代化桌面管理体验；③ 手动编辑与未识别影片的兜底体验（现有工具普遍做不好，也是本项目立身之本）。

## 3. 技术选型

| 层 | 选型 | 理由 |
|---|---|---|
| 桌面框架 | **Tauri 2**（Rust + 系统 WebView2） | 单 exe ~5-10MB；原生窗口、无端口、无浏览器形态；Windows 10/11 已自带 WebView2 |
| 后端 | **Rust**（Tauri command 内进程调用） | 扫描/番号解析/刮削/播放器唤起全部在 Rust 侧；纯函数便于单测 |
| 数据库 | **SQLite**（WAL，Rust 侧用 **rusqlite**） | 零运维、单文件备份；目标规模内查询简单可靠，不提前引入 FTS5 |
| 前端 | **React 19 + TypeScript + Vite** | Tauri 官方 React-TS 模板；脚手架实际安装 React 19 |
| UI | **Tailwind CSS v4 + shadcn/ui**（Radix） | 现代化质感、暗色主题易定制；组件代码落在仓库里，可随产品演进（UI 美观性是本项目重点） |
| 数据层 | Tauri `invoke` + 轻量 hooks + TanStack Virtual | 直接调用 Rust command，不额外引入查询库；2,000 部以内封面墙和列表保持顺滑 |
| 媒体探测 | ffprobe 以 **Tauri sidecar** 外部二进制随包分发 | 只用于探测分辨率/时长/编码。封面链路（缩略图、上传、刮削）全部是纯 Rust `image`，不再使用 ffmpeg，也**不做转码** |
| 播放唤起 | Rust `std::process::Command` 直接启动本机播放器 | < 1s 弹出 |
| 发布 | Tauri bundler **NSIS 安装包** + 便携版 exe | 双击即用；安装包 ≤15MB |

**为什么 SQLite 而非 MySQL？** 单机单用户场景，MySQL 纯属负担。SQLite WAL 在 2,000 部目标规模内完全够用，备份 = 拷一个文件；Rust 侧 rusqlite 同步 API 直调 Tauri command，代码量最小。当前搜索使用 SQLite `LIKE` + 前端防抖，不把 FTS5 列为实现前置。

## 4. 功能清单

### 4.1 影片扫描与番号识别（Scanner）— 核心能力

- **多库目录**：本地盘 / 移动硬盘 / NAS 挂载，各自独立扫描策略
- **触发方式**：启动自动增量、手动全量/增量、可选文件系统 watch
- **番号解析规则**（正则 + 前缀白名单 + 特例表）：
  - 标准：`ABC-123`、`ABC123`、`abc-00123`
  - 特殊：`FC2-PPV-1234567`、`HEYZO-1234`、`1PONDO-xxx`、`Carib-xxx`、`xxx-av-xxx`
  - 中文命名：`[ABC-123] 标题.mp4`、`标题 ABC-123.mp4`
  - 分集合并：`ABC-123-CD1/CD2` → 同一影片多文件
- **置信度机制**：识别结果带置信度，低置信度进「待处理」队列
- **兜底方案**：手动匹配（输入番号 / 按标题搜索 / 从文件名里选）；AI 识图（进阶，用 VLM 识别封面）

### 4.2 元数据刮削（Scraper，M2 — 已实现 v1）

- **数据源**：**JavBus**（已实测可用）与 **JavLibrary**（站点启用了 Cloudflare 托管挑战，脚本请求一律 `403 + cf-mitigated: challenge`；应用内提供「验证」窗口，用真实 WebView 通过一次后保存 `cf_clearance` 再刮削，见 `MEMORY.md`）；两个来源可在界面切换，只使用选中的那一个，失败直接报错、不自动回退
- **实现方式**：Rust 侧 `reqwest`（rustls + gzip/brotli/socks/系统代理）+ `scraper` 解析 HTML；每个来源一个文件（`scraper/javbus.rs`、`scraper/javlibrary.rs`），纯解析函数用合成夹具单测，抓取层单独一层
- **字段**：标题 / 发行日期 / 时长 / 导演 / 制作商（`movies.maker`）/ 发行商（studios）/ 系列 / 类别（tags）/ 演员（actors）/ 竖版与横版封面；预览图已解析但暂不入库
- **封面来源**：JavBus 的竖版取 `pics/thumb/<hash>.jpg`（147×200 正封面缩略图），横版取 `pics/cover/<hash>_b.jpg`；JavLibrary 的封面在 DMM CDN（`…xxxps.jpg` 竖版 147×200、`…xxxpl.jpg` 横版 800×535，2026-09 实测尺寸），页面只给其中一个，另一个按同前缀推出；两条链路都不做任何裁切
- **搜索策略**：JavBus 默认只显示有磁链的作品，抓取时必须带 `existmag=all` cookie（等同于页面上的「顯示全部影片」）；同一番号命中多部作品时不自动选择，而是把候选列表交给界面由用户挑选
- **人机验证（JavLibrary）**：请求头伪装无法绕过 Cloudflare（实测 6 种组合 + HTTP/1.1/2 全部 403），因此由应用开一个真实 WebView 窗口让用户通过一次检查，后台读取 `cf_clearance` 存进 `settings`，再用一次真实请求确认后才报「已验证」；凭证被站点拒绝时自动清除并要求重新验证。刮削失败且需要验证时，界面用可点击的提示把用户引到验证窗口
- **写入策略**：**默认只填空字段**，不覆盖手动编辑过的内容；批量「全部重新刮削」时按 force 覆盖。番号永不自动改写（它是库的身份）
- **失败处理**：失败写入 `movies.scrape_error` 并在详情面板显示，可随时重试；封面下载单独容错（失败只记 warning，不影响元数据）
- **缓存**：`scrape_cache` 表按（番号, 来源）缓存解析结果，默认 7 天，可在设置里调整或关闭
- **限流**：请求间隔默认 1200ms，可配置；超时默认 20s，可配置
- **界面**：工具栏「刮削」菜单（刮削缺失 / 全部重刮）+ 详情面板单部「刮削元数据」+ 进度条走 `scrape-progress` 事件
- **来源设置（全局设置弹窗）**：JavBus 与 JavLibrary 各自是独立模块（单选启用 + 自己的域名 + 说明，便于后续分别扩展），无自动选项、无失败回退；JavLibrary 模块另有状态感知的浏览器验证入口（未验证时显示「验证」，已验证时显示「重置并验证」）与凭证状态（未验证 / 已验证 + 时间）；已验证状态点击后先执行 `reset_scrape_state`，再打开 `open_scrape_verification` 窗口。刮削失败且需要验证时的 toast 也按凭证状态分支：未验证直接进入验证，已验证先重置再验证；另有代理、缓存天数、请求间隔、超时、日志目录入口
- **验证窗口的缓存**：验证 URL 带 `?vaultra_verify=<时间戳>`，避免 WebView2 直接把缓存的页面渲染出来（那样不会发请求、也就不会出现挑战）；「重置刮削状态」用 `clear_all_browsing_data` 同时清掉 cookie 与网页缓存，是"越测越乱"时的一键自救入口

### 4.3 本地信息与封面（不依赖刮削的兜底）

- **ffprobe 探帧**：分辨率、码率、编码、时长、文件大小入库 —— **不刮削也有完整本地信息**
- **封面策略（双槽位）**：`cover_landscape`（横版 800×535）与 `cover_portrait`（竖版 147×200）都只来自「刮削下载」或「手动上传」；源站没有对应比例时保持空槽位并显示统一占位块，**不做裁切、不从视频抽帧**
- **缩略图**：`covers/thumbs/<封面文件名>.jpg`，竖版按 180px 宽、横版按 480px 宽生成（纯 Rust `image`）；缺失时前端按「缩略图 → 原图 → 内联数据 URL」逐级回退
- **悬停预览**（可选进阶）：时间轴抽帧 → sprite 图 + VTT，海报悬停即预览

### 4.4 播放：唤起系统播放器

- 详情页点「播放」→ Rust `std::process::Command` 启动配置的播放器（默认系统关联程序，可自定义 PotPlayer/VLC/MPV 路径），本机播放器弹出 **<1s**
- 多分片（CD1/CD2）按顺序传参
- 播放器路径异常 → 弹窗提示错误并显示文件路径（用户可手动打开）

### 4.5 界面（核心重点，投入最大）

**设计语言**：暗色为主、冷调中性底 + 单一冰青蓝强调色（`#5fc0dd`），自定义应用标题栏 + 完全不透明的表面分层（侧栏、标题栏、工具栏各自是实心表面台阶，浮层是实心卡片），内容面保持实心。不使用系统级窗口背景（Mica / Acrylic），也不使用任何 `backdrop-filter` 模糊。详见 `AGENTS.md` 的 UI 指南。

**设计与交付流程（2026-09-13 起，2026-10-04 更新）**：UI 工作固定使用两个通用 skill —— `design-taste-frontend`（先定方向、改版前先审计现状）与 `impeccable`（操作性界面的工艺底线：层级、间距节奏、状态齐备、对比度、动效预算）；使用或设计 shadcn/ui 相关内容时，还必须先阅读并遵循 [$shadcn](<C:\Users\Jiawei Lee\.codex\skills\shadcn\SKILL.md>)。`windows-liquid-glass-ui` 已退役。**项目已彻底移除 Mica 与玻璃效果**：窗口不再透明、没有 `enable_window_backdrop` 命令、CSS 里没有 `backdrop-filter`，外壳（侧栏 / 标题栏 / 工具栏）与浮层全部是不透明表面。每轮开发完成后产出便携版到 `dist-portable\Vaultra.exe` 供实机测试：**只放 exe**，不再生成 zip 与 `使用说明.txt`。

**已确认的 UI 结构（2026-09 封面墙重构后）**：
- 应用默认且始终保持横向高清比例：默认窗口 1440×900，最小 960×540。窗口不透明（`transparent` 关闭 + 不透明 `backgroundColor`），自绘标题栏。窗口尺寸（宽/高）会记住上一次关闭时的值并在下次启动时恢复；**窗口位置固定为显示器居中，坐标不落库**（隐藏创建再显示的窗口会被 Windows 随机级联摆放，所以显式居中）。窗口先以隐藏状态创建、应用尺寸并居中，等前端读完设置、影片库、首个影片列表与数据库状态后由 `show_main_window` 显示，避免启动闪屏与位置漂移；前端异常时 Rust 5 秒后兜底显示。
- 不提供收藏、评分、已看状态：播放不改变任何数据，封面也不再出现「已看」标签。
- 右键菜单只属于影片（封面卡与列表行），窗口内其它区域的右键菜单被屏蔽，批量选择模式下影片也不再弹出右键菜单。
- 左侧边栏只承担“新建和切换不同影片库”的职责，不放置传统功能导航；条目显示库名、路径与影片数。
- 影片库排序使用 pointer capture，不使用 HTML `draggable`：内部 HTML 拖拽会与 Tauri 的原生文件拖放共用通道，错误触发“添加视频”全屏投放层；键盘用 `Alt + ↑/↓` 调整顺序。拖动卡片保持 12px 圆角与不透明表面，用内侧冰蓝细边区分层级，不缩放、不添加黑色外阴影。
- 影片库拖拽松开后，先保持预览顺序并把被抬起条目从指针位置落到最终预览槽位，再提交真实顺序；提交帧临时关闭条目的 transform transition，避免 DOM 重排与 transform 清零叠加成二次跳动。
- 进入影片库后，右侧顶部使用更沉浸的大标题、搜索框与入库入口，而非紧凑工具栏。
- 设置 Dialog 使用固定可用高度和全宽分区：刮削来源在上方横向并列，网络与抓取节奏并排，重置与日志并排；来源卡内部按“标题 / 域名与说明 / 状态”形成稳定纵向节奏，说明文字到状态分割线固定为 12px，两个来源卡的提示文字、分割线、状态图标和状态标题保持同一基线。
- 主区即**封面墙**：竖版(147×200) 与横版(800×535) 两种封面比例可切换，按每行列数调节并由容器宽度反推卡片宽度；竖版与横版的列数偏好各自记忆并持久化，实际可用范围随窗口宽度收敛。滑块拖动时只更新本地预览，松手后才持久化；列数或计算出的行高变化都必须触发虚拟列表重新测量。
- 列表视图的行高随当前比例/列数下的缩略图高度变化，放大封面时增加行距而不是让相邻影片标签重叠。
- 每部影片可同时保存竖版与横版封面，两槽位都只写入来源或用户提供的真实图片；界面从不借用另一种比例渲染。
- 影片库切换会真正过滤影片（影片与其文件所属库绑定）。
- 影片列表数据带影片库归属标记：切库时立即进入新库加载态，不先沿用旧库影片；标题、封面卡和列表行取消入场淡入，避免切换时闪动。
- 切库前在侧栏悬停/聚焦时预取目标库并缓存；若点击时数据尚未准备好，右侧继续显示当前库，只在目标侧栏条目上显示小 spinner，数据完成后再一次性切换 `selectedId`，不让右侧陈列区进入整页加载态。
- 不做：首页货架、热门/继续观看、社区评分徽章、电视剧、磁盘容量条。

| 界面 | 内容 |
|---|---|
| **影片库（主视图）** | 工具栏（库名/路径/搜索/入库 · 比例/列数/视图/排序/全部·系列·制作商·发行商·演员筛选）+ 虚拟滚动封面墙或列表 + 骨架屏与空状态 |
| **影片详情（右侧 Sheet）** | 按「番号、标题、演员、导演、制作商、发行商、系列、类别、发行日期、时长」展示，空值不显示、全部可编辑；竖版/横版封面槽位（上传/替换/移除，移除同时删除 data 内图片）；播放、文件列表（路径/分辨率/大小） |
| **设置（Dialog，侧栏底部入口）** | JavBus / JavLibrary 两个独立模块（各自域名与启用状态；JavLibrary 另有「验证 / 重置并验证」按钮与凭证状态）、代理、缓存天数/请求间隔/超时、「重置刮削状态」（凭证 + 元数据缓存 + 浏览器 cookie/网页缓存，带确认框）、打开日志目录；来源、网络与节奏、重置与日志按全宽分区排版 |
| **刮削候选（Dialog）** | 同一番号命中多部作品时列出候选（番号 / 发行日期 / 标题），由用户选择后再抓取 |
| **右键菜单** | 播放、刮削信息、修改信息、打开位置、查看封面（竖版 / 横版子菜单，缺图禁用）、删除（红色入口 + 二次确认）；封面墙与列表视图共用 |
| **批量选择** | 工具栏「批量选择」切换后卡片点击改为勾选；选择条提供已选数量、全选当前结果、清空选择、刮削信息、删除，Esc 退出 |
| **删除语义** | 只删除库内记录、刮削到的元数据（tags/演员/files 行）与 `data/covers` 中的封面图片；**视频文件永不删除**，删除前必须确认 |
| **入库入口** | 「扫描文件夹」主按钮、「添加视频」菜单（选择文件 / 手动输入路径）、拖入窗口时的全屏拖拽浮层 |
| **M2+ 规划** | 演员页、片商/系列页、刮削任务面板、悬停预览 sprite、导入导出 |

### 4.6 数据与存储（只读原则落地）

- **视频文件**：只读索引。不移动、不重命名、不改内容、不写入任何附属文件（无 `.nfo` 落盘到影片目录）
- **应用数据**：默认程序 exe 同目录下的 `data\`（`vaultra.db` + `covers/` 图片缓存 + `settings` 表偏好），也支持 `VAULTRA_DATA_DIR` 环境变量覆盖。
- **封面文件命名**：`covers/<番号>_portrait.<ext>`、`covers/<番号>_landscape.<ext>`（上传的图片原样复制、不重编码；缩略图由纯 Rust `image` 生成，移除封面时同步删除封面与缩略图文件）
- **换盘迁移**：库路径重映射（视频挪了位置，改一下路径指向即可，数据不丢）
- **孤儿标记**：文件被删/移动 → 影片标记「文件丢失」，仅提示不清理文件
- **重复检测**：同番号多文件/多分辨率 → 提示择优（不改文件）
- **备份**：SQLite 单文件 + 图片目录整体拷贝；导出全量 JSON / NFO（导出位置可选）

## 5. 架构设计

```
┌──────────────────────────────────────────────┐
│         Vaultra 桌面应用（Tauri 单 exe）         │
│  ┌────────────────────────────────────────┐  │
│  │  WebView2 渲染 React UI（进程内）        │  │
│  │  海报墙 · 详情 · 筛选 · 设置             │  │
│  └──────────────────┬─────────────────────┘  │
│                     │ Tauri Commands（serde 进程内调用）+ emit 事件推送 │
│  ┌──────────────────▼─────────────────────┐  │
│  │  Rust 后端（同进程）                     │  │
│  │  scanner / scraper / media / player /   │  │
│  │  store / config / jobs                  │  │
│  └───────┬──────────────────┬──────────────┘  │
│          │                  │                 │
│  SQLite + covers/       sidecar: ffprobe      │
│  (exe 同目录 data\)     ffprobe（sidecar）     │
└───────────────┬───────────────────────────────┘
                │ 只读索引（绝不修改）
            影片库目录
```

### 5.1 模块结构（Rust + React）

```
vaultra/
├─ src-tauri/
│  ├─ Cargo.toml            # reqwest / scraper / rusqlite / tauri / regex
│  ├─ tauri.conf.json       # bundler / sidecar / CSP 配置
│  ├─ binaries/             # ffprobe.exe sidecar
│  └─ src/
│     ├─ main.rs            # Tauri 入口、command 注册、事件发射
│     ├─ config.rs          # 配置：库目录、播放器路径、代理
│     ├─ store.rs           # SQLite 数据层（rusqlite）+ migrations
│     ├─ scanner.rs         # 目录遍历 + 番号解析（纯函数，重点单测）
│     ├─ scraper/
│     │  ├─ provider/       # javdb / javlibrary / fanza 实现
│     │  └─ pipeline.rs     # 编排、限流、缓存、重试
│     ├─ media.rs           # ffprobe 探测 + 纯 Rust 封面缩略图（image crate）
│     ├─ player.rs          # 唤起系统播放器（不写任何状态）
│     └─ jobs.rs            # 任务队列、进度上报（Tauri emit）
├─ src/                     # React 前端（Vite + Tailwind v4 + shadcn/ui）
│  ├─ components/ui/        # shadcn 生成组件（button/dialog/sheet/slider/...）
│  ├─ components/app/       # 侧栏 / 库工具栏 / 封面墙 / 封面卡 / 列表 / 详情 Sheet / 设置 / 候选选择 / 空状态
│  ├─ hooks/                # libraries / movies / uiSettings / dragDrop / scanProgress / elementHeight
│  ├─ lib/                  # Tauri command 封装、封面路径规则、格式化、dev 演示数据
│  └─ styles/globals.css    # 设计 token（冷调暗色 + 冰青蓝 + 不透明表面台阶）
├─ design/vaultra-icon/      # 图标交付目录（app-icon-gen 产出：SVG/PNG 源 + layers/ + tmp/ 报告）
└─ public/
```

### 5.2 数据模型（核心表）

```sql
libraries      (id, name, path, enabled)
movies         (id, code UNIQUE, title, orig_title, release_date, duration,
                rating, rating_count, series_id, studio_id, director,
                description, cover_portrait, cover_landscape, thumb_sprite, source, scraped_at,
                maker, locked_fields, created_at)
actors         (id, name, aliases, avatar, birthday, height, cup, source_url)
movie_actors   (movie_id, actor_id, role)
tags           (id, name, category)
movie_tags     (movie_id, tag_id)
studios        (id, name)
series         (id, name)
files          (id, movie_id, library_id, path, size, mtime, codec, width, height,
                bitrate, duration, is_primary)
images         (id, movie_id, kind, path, remote_url)
scrape_cache   (code, source, payload_json, fetched_at)
tasks          (id, type, status, total, done, error, payload, created_at)
settings       (key PRIMARY KEY, value)      # UI 偏好：封面比例/列数、视图、排序
```

> `movies.cover` 在 schema v2 拆分为 `cover_portrait` / `cover_landscape`；`files.library_id` 让影片库切换真正过滤影片。

> 单用户，无账号体系：没有任何账号或评分字段，`movies` 只保存影片元数据与双封面路径，不设 `users` 表。

### 5.3 关键流程

**扫描流程**：
1. 遍历库目录 → 收集视频文件（扩展名白名单 mp4/mkv/avi/wmv/ts…）
2. 番号解析（Rust 纯函数 + 正则 + 前缀白名单 + 特例表）→ 命中则 upsert `movies`/`files`（写入所属 `library_id`），同时 ffprobe 探帧入库
3. 未命中 → 进「待处理」队列，界面提示
4. 新影片无封面 → 显示统一占位块，等待刮削或手动上传（不从视频抽帧）

**刮削流程**（M2 启用）：
1. 出队 → 按源优先级 `provider.search(code)`
2. 命中 → 解析详情写库 → 异步下载封面/预览图（限流、失败重试）
3. 全源失败 → 标记失败，界面提供手动操作入口
4. 进度经 Tauri `emit` 事件实时推送前端

**播放流程**：
1. 详情页点「播放」→ 前端调 Tauri command `open_movie(id)`
2. Rust 校验文件存在 → `std::process::Command` 启动配置的播放器（多分片按顺序传参）
3. 播放只调用系统播放器，不写库、不改动任何状态

### 5.4 前后端通信

- **Command**：前端通过 `@tauri-apps/api` 调用 Rust command（serde 序列化，进程内无 HTTP/端口），如 `get_movies(filter)`、`scan_library(id)`、`open_movie(id)`
- **事件**：扫描/刮削进度用 Tauri `emit` 到前端 `listen`，替代 WebSocket
- **原生能力**：文件存在性校验、打开播放器、文件对话框等均为 Rust 本地调用
- **CSP**：`tauri.conf.json` 显式收紧 CSP（刮削 Provider 若需远程资源走 Rust 侧代理）

## 6. 用户侧文件命名约定

| 形式 | 示例 |
|---|---|
| 平铺 | `ABC-123.mp4` |
| 每片一文件夹（推荐） | `ABC-123/ABC-123.mp4` |
| 带标题 | `[ABC-123] 标题.mp4` |
| 分集 | `ABC-123-CD1.mp4` + `ABC-123-CD2.mp4` |
| 无番号 | 手动匹配 / AI 识图兜底 |

## 7. 性能目标

| 指标 | 目标 |
|---|---|
| 应用体积 | 便携 exe ~5-10MB；NSIS 安装包 ≤15MB |
| 启动 | 冷启动 <1.5s 出窗口 |
| 容量基线 | 常规 200-1,000 部；正式验收上限 2,000 部 |
| 1000 部 | 全量扫描 <30s；海报墙滚动 60fps |
| 2000 部 | 列表首屏 <1s（虚拟滚动+缩略图缓存）；搜索 <200ms（SQLite `LIKE`） |
| 播放唤起 | 点「播放」→ 播放器窗口出现 <1s |
| 磁盘 | 封面缩略图 360px 档，每片约 100KB |

## 8. 里程碑路线图

| 里程碑 | 内容 | 周期 | 验收标准 |
|---|---|---|---|
| **M0 技术验证** | Tauri 2 脚手架（React-TS 模板）、Rust 侧 rusqlite 读写打通、单 exe 可启动 | 1 周 | 窗口可打开，数据读写正常 |
| **M1 可视化管理 MVP** | 扫描+番号识别、ffprobe 本地信息、海报墙/列表/详情、筛选搜索、手动编辑元数据、**系统播放器唤起**、刮削/上传封面 | 3-4 周 | 100 部目录识别率 ≥95%；不刮削也能完整浏览管理；点播放 → 本机播放器弹出 |
| **M2 刮削自动化** | javdb 等多源 Rust Provider、演员页、评分/标签、代理配置、刮削任务面板 | 2-3 周 | 刮削成功率 ≥90%，失败可手动兜底 |
| **M3 管理闭环** | 手动匹配完善、多库、悬停预览 sprite、统计、NFO/JSON 导入导出、重复检测 | 2-3 周 | 未识别影片 100% 可手动兜底，数据可完整迁移 |
| **M4 发布** | NSIS 安装包 + 便携版、图标与品牌、性能优化、自动更新（`tauri-plugin-updater`，可选） | 2 周 | 一键安装，双击即用 |

**总计约 10-13 周**（单开发者业余时间约 3-4 个月）。

**优先级原则**：M1 即可用（本地信息 + 手动编辑已构成完整管理闭环），M2/M3 是体验增强。任何时候刮削源失效，产品核心价值不受影响。

## 9. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| 刮削源反爬/失效（javdb 等） | 元数据自动化不可用 | 本地信息+手动编辑兜底；多源冗余 + 导出备份；Provider trait 插件化可快速替换 |
| 番号识别歧义/误判 | 错误匹配 | 前缀白名单 + 置信度 + 手动匹配 UI + 字段锁定 |
| 容量超出目标（>2,000 部） | 卡顿 | 虚拟滚动、缩略图缓存、增量扫描已覆盖目标规模；只有真实超限且复现后，再评估 FTS5 或分页 |
| 数据丢失 | 前功尽弃 | SQLite 单文件备份 + 一键导出 JSON/NFO |
| WebView2 运行时缺失（老版 Win10） | 窗口无法渲染 | 安装包捆绑/引导安装（Win10/11 新版已自带） |
| Rust 侧重写成本（相对原 Go 思路） | 前期进度投入 | scanner/scraper 均为纯函数 + trait 抽象，先骨架后补 Provider；Tauri command 脚手架量小 |
| sidecar ffmpeg 分发体积 | 包体变大 | 只随包 win-x64 静态 build，按需裁剪；安装包目标 ≤15MB |
| 播放器路径/关联异常 | 点播放无反应 | 可配置播放器路径；失败弹窗提示并给出文件路径 |
| 合规风险 | 法律问题 | **视频文件只读、零修改**；不内置下载/分享/转码发布功能；面向个人已合法持有的内容 |

## 10. 建议的第一步（本周可开工）

1. `npm create tauri-app@latest`（React-TS 模板）+ `git init`；Rust 侧加入 `rusqlite`、`regex`、`walkdir` 依赖
2. **番号解析器**：Rust 纯函数 + `cargo test` 单元测试，用真实文件名样本集验证识别率（整个产品的地基）
3. 前端骨架：React Router + 侧边栏布局 + 海报墙 mock 数据（管理体验是本项目重点，先把界面立起来）
4. ffprobe sidecar 探测（不依赖联网的本地闭环；封面已由纯 Rust 处理）
5. 打通最小闭环：扫描 1 个目录 → 识别番号 → 海报墙 → 点播放唤起本机播放器
6. （M2 再启动）javdb Provider Rust 原型（`ScraperProvider` trait + reqwest + scraper）

---

*参考项目：stashapp/stash、javinizer/javinizer、kh-Chen/Movie_Data_Capture_Clean、moyy996/AVDC、Yuukiy/JavSP*

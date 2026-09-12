# Vaultra 长期项目上下文

## 当前状态

当前阶段：M0 已完成，M1 本地 MVP 已具备完整界面；2026-09 完成封面墙 UI 重构。

已完成：

- Tauri 2 + React + TypeScript + Vite 脚手架。
- 番号解析、目录扫描。
- SQLite 资料库、影片、文件、未识别文件数据层。
- 扫描导入、影片列表、播放、收藏、已看、基础元数据更新命令。
- 技术验证前端页面。
- 16 个 Rust 单元测试通过，Debug exe 可构建。
- 产品型 UI 壳层：侧边导航、影片库、资料库设置、影片详情面板；`AppShell.tsx` 已接入 `main.tsx`，前端构建和 Debug exe 均通过。
- 封面提取命令与 UI 按钮：`extract_movie_cover` 调用 `ffmpeg` 生成 360px 封面，并更新 `movies.cover`。
- 影片详情手动编辑：标题、简介、评分已接入 `update_movie`，并增加编辑/保存/取消流程。
- 影片库基础筛选：全部、已收藏、已看，可结合搜索使用。
- UI 重构：横向高清比例、左侧边栏仅保留影片库管理、沉浸式标题搜索、扫描文件夹/拖拽/添加视频文件入口；新入口为 `AppShellV2.tsx`。
- Skill 驱动的 UI 收口：保留 Windows 原生标题栏，DOM glass 仅用于侧边栏、浮层和瞬时控件，影片卡片改为实心内容面；Tauri 玻璃审计为 0 warnings。
- 原生文件选择：接入 `@tauri-apps/plugin-dialog` + `tauri-plugin-dialog`，创建影片库时可选择文件夹，添加视频时可多选视频文件；Capability 仅授予 `dialog:allow-open`。
- 封面访问：启用 Tauri `assetProtocol`，scope 限定为 `$EXE/data/covers/**`，封面可通过 `convertFileSrc` 显示。
- 批量封面补齐：`generate_missing_covers` 会找出未设置封面的影片，用主文件调用 ffmpeg 生成封面并写回 `movies.cover`；前端影片库增加“补齐封面”。
- 虚拟滚动海报墙：接入 `@tanstack/react-virtual`，按列数计算行数并只渲染可视行；列数通过 ResizeObserver 随窗口宽度调整。
- 缩略图缓存：封面下方生成 `covers/thumbs/<番号>.jpg` 的 180px 墙用缩略图；前端优先加载缩略图，失败时回退原封面。
- 扫描进度：`scan_library` 通过 Tauri 事件发送 `scan-progress`（scanning/importing/done），前端用进度条展示当前进度。
- 海报墙/列表双视图：两种视图都使用虚拟滚动；列表行显示缩略图、番号、标题、时长、文件数、收藏/已看状态和操作按钮。
- 统计面板：`get_library_stats` 聚合影片总数、文件数、收藏/已看、封面覆盖率和总时长；前端以统计卡片和占比条展示。
- UI 打磨第一轮：影片库标题改为库名本身，路径作为副标题；操作区分为主操作和次级工具；卡片改为“标题优先、番号次之”；详情面板增加遮罩和封面区；通知自动消失。
- **封面墙 UI 重构（2026-09）**：整壳层迁移到 Tailwind CSS v4 + shadcn/ui，侧栏只做影片库切换，主区为虚拟滚动封面墙；竖版(147×200)/横版(800×535) 双封面比例切换 + 每档 4 级尺寸预设并持久化；详情改为右侧 Sheet，统计改为 Dialog，入库入口改为「扫描文件夹 + 添加视频菜单 + 全屏拖拽浮层」；旧壳层 `App.tsx`/`AppShell.tsx`/`AppShellV2.tsx` 及其 CSS 与 `assets/react.svg` 已删除。
- 双封面数据模型：`movies.cover_portrait` / `movies.cover_landscape`（v1 的 `cover` 已迁移到横版槽位并删除该列），缩略图 `covers/thumbs/<封面文件名>.jpg`（竖版 180px、横版 480px）。
- 影片库作用域：`files.library_id` 让切换影片库真正过滤封面墙与统计，库列表显示每个库的影片数。
- UI 偏好持久化：新增 `settings` 表，保存 `cover_mode`、`cover_size_portrait`、`cover_size_landscape`、`view_mode`、`sort_key`。
- Windows 11 Mica：窗口 `transparent: true` + 原生标题栏；Rust 命令 `enable_window_backdrop()` 在运行时申请 Mica，前端在确认 Win11 且命令成功后才打开底层透明度，否则保持纯色可读底。
- 开发期演示数据：`VITE_VAULTRA_DEMO=1`（配合 `.env.demo` 与 `npm run dev -- --mode demo`）可在纯浏览器里检查封面墙，生产构建不生效。
- Rust 测试 23 项全部通过；`npm run build` 与 `npm run tauri build -- --debug --no-bundle` 均通过。
- **应用图标（2026-09）**：用 `app-icon-gen` skill 直接语义授权出图标 —— 深色舞台 + 两张横版封面卡（后卡 slate、前卡冰青蓝）+ 前卡上的深色播放三角。交付目录 `design/vaultra-icon/`（`vaultra-icon.preview.svg/png` 圆角预览、`vaultra-icon.svg/png` 未圆角源、`layers/01-stage|02-back-cover|03-front-cover|04-play-glyph.svg`、`tmp/reports/style-report.json`）。平台图标由 Tauri 生成：`npx tauri icon design/vaultra-icon/vaultra-icon.png` → `src-tauri/icons/`（含 `icon.ico`、`icon.png`、`Square*Logo.png`），生成时删除多余的 `android/`、`ios/` 目录（本项目仅 Windows）。窗口 favicon 指向 `public/vaultra-icon.svg`。

尚未完成：

- ffprobe/ffmpeg sidecar 未内置。
- 封面提取已实现，但仍依赖系统 `ffmpeg` 或 `VAULTRA_FFMPEG`；sidecar 尚未内置。
- 上传封面后的缩略图同样依赖系统 `ffmpeg`：缺失时只影响缩略图，界面会回退到原图。
- Mica 与真实 Windows 窗口行为尚未在应用内实机截图验证（本机浏览器仅验证了 DOM 层）。
- 审计脚本 `audit-tauri-windows-glass.mjs` 报 TWG203，属静态文本误报（见踩坑记录）。
- M1 体验项已基本齐备；后续重点是继续打磨 App 本体，再补 ffmpeg/ffprobe sidecar。
- 用户已要求暂停 release/安装包工作；在 App 完善前不要继续 release 打包测试。
- 首次 Git 提交已完成（`1c39ba9`，108 个文件），并推送到 GitHub 私有仓库 `Slaineee/vaultra`（`origin`，分支 `main`）。

## 架构决策

### 采用 Tauri 2 + Rust 后端

选择原因：安装体积小、原生桌面窗口、无端口服务，扫描、播放、SQLite 都可在 Rust 同进程完成。

### 采用 SQLite + rusqlite

选择原因：本地单机应用不需要 MySQL；数据库就是一个文件，配合 WAL 和后续 FTS5 能满足规模需求。

### 应用数据位置

- 默认：程序 exe 所在目录下的 `data/`
- 数据库：`vaultra.db`
- 封面/缓存计划放在 `covers/`
- 支持 `VAULTRA_DATA_DIR` 环境变量覆盖，便于开发和便携场景。
- 注意：使用 `VAULTRA_DATA_DIR` 覆盖数据目录时，封面位于 `$EXE/data/covers` 之外，需要同步扩展 asset protocol scope，否则封面不会显示。

### 视频文件只读原则

视频文件只允许读取，不允许写入、移动、删除、转码。所有派生数据都放在应用数据目录。

### 番号解析先做纯 Rust

`scanner.rs` 是产品的地基。解析规则集中在后端，便于单元测试和后续调优。

### UI 壳层已切换为产品型布局

`main.tsx` 加载新的 `App.tsx`（2026-09 重构版）。壳层包含影片库侧边栏、沉浸式库工具栏（标题/搜索/入库/视图控制）、虚拟滚动封面墙与列表、右侧详情 Sheet、统计 Dialog。旧壳层文件已删除。

窗口保持 Windows 原生标题栏与 decorations；当前不启用 Mica/Acrylic，也未设置 `transparent: true`。玻璃效果是 solid-first 的 DOM 方案，仅在 `@supports` 和 `prefers-reduced-transparency: no-preference` 下增强，并提供 forced-colors 回退。

> 上述窗口描述已被本次重构取代：现在启用 `transparent: true` 并在运行时申请 Mica（见“架构决策”）。

### 采用 Tailwind v4 + shadcn/ui

选择原因：设计 token、暗色主题与交互原语（Dialog/Sheet/Dropdown/Slider/ToggleGroup）一次性对齐，组件代码落在仓库里便于后续改造；shadcn 组件统一从 `cn` 包导入合并函数（`@/lib/utils` 也 re-export 同一个 `cn`）。图标统一 `lucide-react`。

### 封面比例与尺寸交给用户

AV 封面存在竖版(147×200)与横版(800×535)两种形态，单张封面无法兼顾。因此每部影片保存两个槽位，陈列区由用户切换比例，并用 4 级预设控制尺寸（比例独立记忆）。缺图统一走占位块，不做跨比例回退，避免误导。

### 影片库必须真正过滤影片

`files.library_id` 在导入时写入，v1 数据按“库路径前缀匹配”回填；封面墙与统计都按选定库过滤，否则侧栏切换只是装饰。

## 重要差异与待办

- React 版本已对齐：实际使用 React 19，`PLAN.md` 也已改为 19。
- Tailwind v4 + shadcn/ui 已正式引入（2026-09 重构），不再有手写 CSS 壳层；设计 token 与玻璃工具类集中在 `src/styles/globals.css`。
- `tauri.conf.json` 的 identifier 已改为 `com.vaultra.desktop`，避免 macOS bundle 后缀警告。
- 未实现 sidecar。当前 `media.rs` 依赖系统 PATH 中的 `ffprobe`，或环境变量 `VAULTRA_FFPROBE`。

## 踩坑记录

### Rust regex crate 不支持 look-around

番号解析最初尝试 lookahead，`cargo test` 失败。最终改为用消费可选分隔符/分集后缀的方式匹配。

### `create-tauri-app` 拒绝非空目录

在仓库根目录执行 `.` 会因已有 `PLAN.md` 和 `.git` 被取消。解决方法是先在 `_scaffold` 临时目录生成，再移动到根目录。

### Tauri identifier 不要以 `.app` 结尾

以 `.app` 结尾的旧 identifier 会触发 bundle identifier 警告。改为 `com.vaultra.desktop`。

### Cargo 测试需要写入 target

只读沙箱下 `cargo test` 会报 `target/.cargo-build-lock` 拒绝访问。执行构建/测试需要提权到可写环境。

### 运行中的 vaultra.exe 会阻止 tauri build

如果 `vaultra.exe` 正在运行，`npm run tauri build` 会在替换 exe 时失败并提示拒绝访问；先关闭进程再构建。

### PowerShell 中文输出可能乱码

读取 `PLAN.md` 时终端可能显示乱码；必要时用其他方式读取或依赖已知上下文，不要因此误判文件损坏。

### 挂载晚于首次渲染的 DOM 不能配 `useRef` + `useLayoutEffect([])`

封面墙与工具栏高度都用 ref 测量。首次渲染时这些元素还不存在（骨架屏/未选库），`useLayoutEffect` 只跑一次 → ref 为 null → 观测器永不挂载，表现为“封面墙永远 1 列、内容被顶栏压住”。改为 **callback ref**（元素挂载时建立 ResizeObserver）后修复。后续同类测量一律用 callback ref。

### TypeScript 6 弃用 `baseUrl`

`tsconfig.json` 里配 `baseUrl` 会直接编译失败（TS5101）。只写 `"paths": { "@/*": ["./src/*"] }` 即可，路径相对 tsconfig 解析。

### shadcn 生成组件从 `cn` 包导入合并函数

当前 shadcn CLI 生成的组件写 `import { cn } from "cn"`，并自动加入依赖 `cn`（官方 shadcn-ui/cn，等价 `twMerge(clsx(...))`）。`src/lib/utils.ts` 已 re-export 同一个 `cn`，两种写法都可用；不要手改成 `clsx + tailwind-merge` 以免出现两套实现。

### 玻璃审计的 TWG203 是静态文本误报

`audit-tauri-windows-glass.mjs` 用正则扫描所有源码里的 `set_effects(`。本项目的调用发生在 Rust 命令内部（`lib.rs` 的 `enable_window_backdrop`），而 ACL 只约束前端 IPC，因此**不需要** `core:window:allow-set-effects`。保持不加权限，忽略该条报错即可；其余检查（透明窗口、装饰、CSP、scope）为 0 警告。

### `@tailwindcss/vite` 与 Vite 8 可以共存

实际安装 `tailwindcss@4.3.3` + `@tailwindcss/vite@4.3.3` 与 `vite@8.3.0` 构建正常，无需退回 PostCSS 方案。

### app-icon-gen 的 `author-icon` 在 Windows 上必然失败

`scripts/author_icon.mjs` 的输出目录深度保护写的是 `canonical.split("/")`，而 Node 在 Windows 上 `realpath()` 返回反斜杠路径，任何 Windows 绝对路径拆分后长度都是 1 → 恒报 `refusing to replace shallow output directory`。已把该行改为 `canonical.split(/[\\/]/)`（其余 `split("/")` 都作用于脚本自身的相对路径，不能改）。若将来重新安装/同步该 skill，需要重新打这个补丁。

## 用户纠正

- Debug 构建不是最终交付软件。最终交付应该是 release 构建和 NSIS 安装包。
- 当前 App 仍然偏粗糙；必须先继续完善 UI 和体验，最后才进入打包测试。用户已明确暂停 release/安装包工作。
- UI 必须默认且始终保持横向高清比例；左侧边栏只负责新建/切换影片库；进入影片库后右侧需要沉浸式标题搜索，并提供扫描文件夹、拖拽、添加视频文件三个入口。
- 当前 `AppShellV2.tsx` 是产品型 UI 壳层，但还不是最终交付 UI；后续仍需补齐正式封面海报墙和统计页。
- 项目当前范围最多推进到 M1，不要擅自进入 M2 自动化抓取。

## 外部资源

- 产品规划：`F:\AVLIBRARY\PLAN.md`
- GitHub 仓库（私有）：https://github.com/Slaineee/vaultra （`origin` = `https://github.com/Slaineee/vaultra.git`）
- 竞品/参考：
  - Stash
  - Javinizer
  - Movie_Data_Capture
  - AVDC
  - JavSP

## 非机密运维备注

- `node_modules/`、`dist/`、`src-tauri/target/` 均已通过 gitignore 排除。
- 开发期间可优先使用 `npm run tauri dev`。
- 验证后端改动：`cd src-tauri && cargo test`。
- 验证前端改动：`npm run build`。
- 验证桌面集成：`npm run tauri build -- --debug --no-bundle`。
- 浏览器里审查封面墙（无需 Tauri 运行时）：`npm run dev -- --mode demo`。
- 玻璃配置审计（只读；TWG203 为已知误报）：`node "<skills>\\windows-liquid-glass-ui\\scripts\\audit-tauri-windows-glass.mjs" F:\\AVLIBRARY`。

# Vaultra 长期项目上下文

## 当前状态

当前阶段：M0 已完成，M1 本地 MVP 已具备完整界面并完成封面墙重构；**M2 刮削已实现 v1（JavBus 实测通过 / JavLibrary 待可用网络）**。

已完成：

- Tauri 2 + React + TypeScript + Vite 脚手架。
- 番号解析、目录扫描。
- SQLite 资料库、影片、文件、未识别文件数据层。
- 扫描导入、影片列表、播放、基础元数据更新命令（收藏/已看在 v0.6.0 已删除）。
- 技术验证前端页面。
- 16 个 Rust 单元测试通过，Debug exe 可构建。
- 产品型 UI 壳层：侧边导航、影片库、资料库设置、影片详情面板；`AppShell.tsx` 已接入 `main.tsx`，前端构建和 Debug exe 均通过。
- 封面提取命令与 UI 按钮：`extract_movie_cover` 调用 `ffmpeg` 生成 360px 封面，并更新 `movies.cover`。
- 影片详情手动编辑：标题、简介、评分已接入 `update_movie`，并增加编辑/保存/取消流程。
- 影片库筛选：全部 / 系列 / 制作商 / 发行商 / 演员，可结合搜索使用（原本的已收藏/已看筛选在 v0.6.0 随功能移除）。
- UI 重构：横向高清比例、左侧边栏仅保留影片库管理、沉浸式标题搜索、扫描文件夹/拖拽/添加视频文件入口；新入口为 `AppShellV2.tsx`。
- UI 收口：影片卡片使用实心内容面，外壳统一为不透明表面。
- 原生文件选择：接入 `@tauri-apps/plugin-dialog` + `tauri-plugin-dialog`，创建影片库时可选择文件夹，添加视频时可多选视频文件；Capability 仅授予 `dialog:allow-open`。
- 封面访问：启用 Tauri `assetProtocol`，scope 限定为 `$EXE/data/covers/**`，封面可通过 `convertFileSrc` 显示。
- 批量封面补齐：`generate_missing_covers` 会找出未设置封面的影片，用主文件调用 ffmpeg 生成封面并写回 `movies.cover`；前端影片库增加“补齐封面”。
- 虚拟滚动海报墙：接入 `@tanstack/react-virtual`，按列数计算行数并只渲染可视行；列数通过 ResizeObserver 随窗口宽度调整。
- 封面加载：本地不再生成或加载 `covers/thumbs/`；asset protocol 原图失败时回退到 `read_cover_data_url` 内联 data URL。
- 扫描进度：`scan_library` 通过 Tauri 事件发送 `scan-progress`（scanning/importing/done），前端用进度条展示当前进度。
- 海报墙/列表双视图：两种视图都使用虚拟滚动；列表行显示缩略图、番号、标题、时长、文件数与操作按钮。
- 统计面板（v0.3.0 已按用户要求从界面移除）：`get_library_stats` 现在只聚合影片总数、文件数、封面覆盖率和总时长（v0.6.0 删除了收藏/已看计数），暂无前端入口。
- UI 打磨第一轮：影片库标题改为库名本身，路径作为副标题；操作区分为主操作和次级工具；卡片改为“标题优先、番号次之”；详情面板增加遮罩和封面区；通知自动消失。
- **封面墙 UI 重构（2026-09）**：整壳层迁移到 Tailwind CSS v4 + shadcn/ui，侧栏只做影片库切换（v0.3.0 起底部加「设置」），主区为虚拟滚动封面墙；竖版(147×200)/横版(800×535) 双封面比例切换 + 每行列数偏好并持久化；详情改为右侧 Sheet，入库入口改为「扫描文件夹 + 添加视频菜单 + 全屏拖拽浮层」；旧壳层 `App.tsx`/`AppShell.tsx`/`AppShellV2.tsx` 及其 CSS 与 `assets/react.svg` 已删除。
- 双封面数据模型：`movies.cover_portrait` / `movies.cover_landscape`（v1 的 `cover` 已迁移到横版槽位并删除该列），封面只保留单一原图文件。
- 影片库作用域：`files.library_id` 让切换影片库真正过滤封面墙与统计，库列表显示每个库的影片数。
- UI 偏好持久化：新增 `settings` 表，保存 `cover_mode`、`cover_columns_portrait`、`cover_columns_landscape`、`view_mode`、`sort_key`。
- **应用内动效设置（2026-10-08）**：新增持久化设置 `motion_mode`，三档为 `system`（默认，跟随 Windows 的 `prefers-reduced-motion`）、`full`（始终播放完整过渡）和 `reduced`（始终主动减少过渡）。`UiSettings`、设置弹框、demo 模式与根节点 `data-motion` 已贯通；`始终开启` 是有意覆盖系统动画偏好的用户选择，默认档仍保持无障碍预期。
- **封面墙列数模型（2026-09-21，v0.6.6）**：封面墙的尺寸控件从四档像素预设改为“每行几列”。卡片宽度由滚动容器扣除两侧 24px gutter 后反推：`floor((contentWidth - (n-1)*16) / n)`，网格模板使用固定像素并填满整行；竖版列数目标范围 2-10、横版同样持久化 2-10，实际范围由 `MIN_CARD` / `MAX_CARD` 随窗口宽度收敛。滑块拖动只改本地预览，`onValueCommit` 才写设置，滑块读数只显示列数。旧键 `cover_size_portrait` / `cover_size_landscape` 读取时映射为新列数，保留不删以便回滚；新键为 `cover_columns_portrait` / `cover_columns_landscape`。
- **虚拟行高必须随卡片宽度重测**：窗口宽高变化但列数不变时，`cardWidth` 和 `rowHeight` 仍会变化。`virtualizer.measure()` 的依赖必须同时包含 `effectiveColumns` 和 `rowHeight`；只依赖列数会让旧行偏移继续生效，卡片在 resize 后重叠，直到再次拖动列数滑块才恢复。
- **窗口不透明（2026-10-04 起）**：早期曾用 `transparent: true` + `enable_window_backdrop()` 申请 Windows 11 Mica，该方案已彻底删除（见「第二十轮」）。现在窗口关闭 `transparent` 并保留不透明 `backgroundColor`，自绘标题栏，外壳全部是不透明表面。
- 开发期演示数据：`VITE_VAULTRA_DEMO=1`（配合 `.env.demo` 与 `npm run dev -- --mode demo`）可在纯浏览器里检查封面墙，生产构建不生效。
- Rust 测试 23 项全部通过；`npm run build` 与 `npm run tauri build -- --debug --no-bundle` 均通过。
- **应用图标（2026-09）**：用 `app-icon-gen` skill 直接语义授权出图标 —— 深色舞台 + 两张横版封面卡（后卡 slate、前卡冰青蓝）+ 前卡上的深色播放三角。交付目录 `design/vaultra-icon/`（`vaultra-icon.preview.svg/png` 圆角预览、`vaultra-icon.svg/png` 未圆角源、`layers/01-stage|02-back-cover|03-front-cover|04-play-glyph.svg`、`tmp/reports/style-report.json`）。平台图标由 Tauri 生成：`npx tauri icon design/vaultra-icon/vaultra-icon.png` → `src-tauri/icons/`（含 `icon.ico`、`icon.png`、`Square*Logo.png`），生成时删除多余的 `android/`、`ios/` 目录（本项目仅 Windows）。窗口 favicon 指向 `public/vaultra-icon.svg`。
- **M2 刮削 v1（2026-09）**：新增 `src-tauri/src/scraper/`（`mod.rs` 类型与工具、`http.rs` 客户端、`javbus.rs`、`javlibrary.rs`、`pipeline.rs` 编排）。JavBus 走 `{base}/{番号}`，字段来自 `p > span.header` 七个标签，标题 `h3`、封面 `a.bigImage img`、预览 `a.sample-box`、演员 `#avatar-waterfall a.avatar-box`；JavLibrary 走 `vl_searchbyid.php`（带 `over18=1` cookie），按 `#video_*` id 选择器解析。写入策略：默认只填空字段，`force` 才覆盖；番号永不改写；失败写 `movies.scrape_error`。缓存 `scrape_cache`（番号+来源，默认 7 天）。设置项：`scrape_source`(javbus/javlibrary/auto)、`scrape_fallback`、`scrape_base_javbus`、`scrape_base_javlibrary`、`scrape_proxy`、`scrape_cache_days`、`scrape_delay_ms`、`scrape_timeout_secs`。界面：工具栏「刮削」菜单（缺失/全部重刮/设置）+ 详情面板单部刮削 + `scrape-progress` 进度条。
- 刮削相关命令：`scrape_movie(movie_id, force)`、`scrape_library(library_id, only_missing, force)`；迁移 v3 增加 `movies.scrape_error`。
- 测试 37 项通过（新增 14 项：解析、URL/日期/时长工具、来源顺序、缓存 TTL、设置校验、迁移 v3）；另有 3 个 `#[ignore]` 真实网络测试，其中 `live_scrape_end_to_end` 已实测通过（真实站点 → 9 个字段 + 11 类别 + 1 演员 + 封面落盘 + 入库）。
- **日志系统（2026-09，为实机测试加）**：`src-tauri/src/logger.rs` 写 `<数据目录>\logs\vaultra.log`（本地时间戳；超过 4MB 轮转为 `vaultra.log.1`）。记录启动上下文（版本/exe/数据目录/刮削设置/代理/schema 版本）、扫描与入库统计、每部刮削（来源/缓存/URL/填充与跳过字段/封面/错误）、封面下载与上传、panic；前端 `error`/`unhandledrejection` 通过 `log_frontend` 命令回传。界面入口：侧栏「设置」→ 打开日志文件夹（`open_log_folder`）。日志只记录路径、状态与错误，不记录刮削到的标题/演员。
- **便携版（免安装）**：`npm run tauri build -- --no-bundle` 产出 `src-tauri/target/release/vaultra.exe`，连同 `使用说明.txt` 打包为 `dist-portable/Vaultra-0.4.0-portable.zip`（`dist-portable/` 已加入 .gitignore）。数据默认落在 exe 同级 `data\`，整包可拷贝/U 盘运行。当前版本号 0.4.0（package.json / Cargo.toml / tauri.conf.json 三处保持一致）。
- 实机冒烟结果（release 便携版）：启动日志写入正常、`db self test: sqlite ok, schema_version=3`。

### 第二十轮：彻底移除 Mica 与玻璃效果（2026-10-04，v0.6.6）

用户决定：这个项目完全不再使用 Mica 和任何玻璃相关效果。此前 `windows-liquid-glass-ui` skill 只是退役，Mica 与 DOM 玻璃仍作为「既有实现」保留在代码和文档里；本轮把实现本身删掉。

**移除内容**：

1. **窗口不再透明**：`tauri.conf.json` 删除 `"transparent": true`，保留不透明 `backgroundColor: [12, 15, 20, 255]`。原生窗口在 webview 挂载前就画上应用底色，首帧不会闪白。`decorations: false` 的自绘标题栏保持不变。
2. **删除 Mica 命令**：`lib.rs` 删除 `use tauri::window::{Effect, EffectsBuilder}`、`enable_window_backdrop` 的两个 cfg 分支以及命令注册；前端 `App.tsx` 删除 `useWindowBackdrop()` 与 `backdropReady` 引导条件，`api.ts` 删除 `enableWindowBackdrop`，`mock.ts` 删除对应演示分支。
3. **CSS 去掉全部玻璃**：删除 `--glass-*` 与 `--surface-glass-*` token、`.glass-navigation` / `.glass-toolbar` / `.glass-transient` 类、`@supports (backdrop-filter: blur(...))` 增强块、`:root[data-system-backdrop="active"]` 规则，以及整段 `prefers-reduced-transparency` 兜底；`body` 底色从 `transparent` 改为 `var(--background)`。
4. **换成不透明表面台阶**：新增 `--surface-nav`（侧栏与标题栏）和 `--surface-toolbar`（工具栏），类名改为 `.shell-nav` / `.shell-toolbar`；两处各自是一档实心表面加 hairline 边框，不再互相叠加透明度。
5. **浮层去掉 backdrop blur**：`dialog.tsx`、`sheet.tsx`、`select.tsx` 的 `backdrop-blur-*` 与半透明面板底改为实心 `bg-popover`（遮罩仍保留纯色变暗）；`drop-overlay.tsx`、`library-dialog.tsx`、`settings-dialog.tsx`、`movie-list.tsx`、`cover-slot.tsx`、`scrape-candidate-dialog.tsx` 的半透明面板底统一改为实心。

**结果**：`src/` 与 `src-tauri/` 中不再出现 `glass`、`mica`、`backdrop-blur`、`backdrop-filter`、窗口 `transparent` 标志或 `set_effects`。`prefers-reduced-motion` 与 `forced-colors` 兜底保留，`prefers-reduced-transparency` 已无对象可降级。

**验证**：`cargo test` 71 passed / 0 failed / 7 ignored；`npm run build` 通过。**实机确认（2026-10-04）**：启动首帧没有闪白，并且去掉 `transparent: true` 之后窗口仍保留 Windows 系统圆角，没有变成直角 —— 所以不需要为了圆角把透明窗口加回来。

### 第十九轮：外壳底色统一（2026-10-02，v0.6.6）

用户实机反馈：侧栏、工具栏、标题栏的底色像三个各自独立的渐变色块，渐变角度互不一致。

**根因**：三块外壳各自带一套渐变。

1. `.app-foundation` 同时用两个方向相反的角向径向渐变（左上冰青 11% + 右下 slate 42%）加一条顶部高光，等于两个光源。
2. 逐面板复用的顶部高光让侧栏和工具栏各自从自己的顶边重新开始，接缝处相位断裂。
3. 标题栏 `background-color: transparent`，直接透出 foundation 的斜向渐变。
4. 侧栏有 `inset 0 1px 0` 顶部白边而工具栏没有，`y=40` 处那条线只画了侧栏一段。

**修复**：改成「一整块窗面 + 三种密度」。

1. `.app-foundation` 只留一个光源：左上锚定冰青径向（`120% 80% at 0% 0%`，9%，58% 收尾）+ 一条 180deg 顶部高光；删掉右下反向径向。
2. 停靠外壳一律平涂、不再自带渐变，去掉逐面板复用的顶部高光背景图；浮动浮层当时仍保留顶部高光。
3. `.app-titlebar` 从透明改为与侧栏同色的平涂（现在定为 `--surface-nav`），带一条全宽底部 hairline；侧栏不再单独画顶部白边，`y=40` 的接缝线横贯整窗。
4. 工具栏改用单独的表面台阶（现在定为 `--surface-toolbar`），滚动封面不会透出来读成压住控件。
5. 删除被组件 Tailwind `shadow-[...]` 覆盖、实际从未渲染的 `box-shadow`。

**验证**：

- 计算样式核对：`.app-foundation` 的 `background-image` 只剩 2 层且无右下径向；`.shell-nav` / `.shell-toolbar` 的 `background-image` 与 `backdrop-filter` 均为 `none`；`.app-titlebar` 与 `.shell-nav` 使用同一个实心底色。
- 浏览器 demo 在 1440×900 与最小 960×540 下逐块比对：标题栏与侧栏连成一整块框架，工具栏是更密的单一横带，接缝处不再出现角度突变。
- 滚动封面墙复查：封面从工具栏下方滑过时没有透出，遮挡关系仍成立。
- `npm run build` 通过；`impeccable detect --json src` 回到改动前基线（8 条字号 + 1 条滚动条圆角误报，无新增）。
- `npm run tauri build -- --no-bundle` 通过；便携版刷新为 `dist-portable\Vaultra.exe`，大小 12,225,024 bytes，SHA-256 `75D5CF9B6FB6483DC41D38072DF9FEF7E9BD69F49DDA32D1356B3F3DBD5F5A67`。

### 第十三轮：拖动层级与来源卡基线精修（2026-09-17，v0.6.6）

用户实机反馈：拖动影片库条目时圆角会变化，并出现明显的黑色外阴影；设置页两个刮削源的状态分割线与状态区视觉重心不够一致，地址框下方说明文字到分割线的间距偏大。

**修复**：

1. **拖动卡片几何稳定**：移除拖动和吸附阶段的 `scale`，圆角全程固定为 12px。删除 `rgb(0 0 0 / ...)` 外阴影，仅保留 1px 内侧白色高光与冰蓝色强调边。
2. **拖动卡片不透明**：卡片抬起时不再叠加普通态或激活态的 `bg-primary/12`，改用完全不透明的 `bg-popover`（计算值 `rgb(21, 28, 38)`），确保卡片与其它标签之间有明确层级且文字保持可读。
3. **来源卡状态区同构**：JavBus 状态改为与 JavLibrary 相同的两行结构（“浏览器验证 / 无需验证，可直接请求”），两边状态容器统一为 58px；说明文字容器从 40px 收紧到 24px，底部分割线前的 padding 从 16px 收紧到 12px。
4. **规范固化**：`AGENTS.md` 与 `PLAN.md` 记录拖动卡片不得缩放或添加黑色外阴影、来源卡底部基线固定等约束。

**验证**：

- 拖动中的计算样式：`border-radius: 12px`，背景 `rgb(21, 28, 38)`，仅存在内侧 `rgba(255,255,255,.07)` 高光与 `rgba(95,192,221,.22)` 冰蓝边，无任何外阴影。
- 设置卡实测坐标左右一致：说明文字底部 `341px`，分割线顶部 `353px`，状态容器顶部 `354px`，状态图标顶部 `372.8px`，状态标题顶部 `370.8px`；文字到分割线视觉间距为 12px。
- `npm run build` 与 `npm run tauri build -- --no-bundle` 通过；便携版刷新为 `dist-portable\Vaultra.exe`，大小 12,215,296 bytes，SHA-256 `E7237F97D69D7EC2B482598AF4312F15DE441E812FFE861F6DBE87DD4B6B3786`。

### 第十四轮：库排序落点与列表行高修复（2026-09-17，v0.6.6）

用户实机反馈：影片库条目拖拽排序时，尤其是高位条目向下移动会出现闪动；列表视图放大封面后，不同影片标签会互相重叠。

**根因与修复**：

1. **拖拽落点闪动**：第一次修复只在松开后提交顺序并给拖动行做 FLIP，实际仍有闪动。根因是提交帧同时发生两件事：DOM 重排让行瞬间改变布局位置，清除 `translateY` 又触发 CSS transform transition，两者叠加成反向二次移动。现在松开后先保留预览顺序，把拖动行从指针位置动画到最终预览槽位；动画结束后才提交真实顺序，并在提交帧临时对所有库条目关闭 `transition`，下一帧恢复。顺序未变化时不调用后端；Web Animations 不可用或系统启用 reduced motion 时也走同一套“关闭 transition 后提交”路径。
2. **列表行高固定**：列表虚拟化一直使用固定 `92px` 行高，但竖版/横版缩略图会随尺寸档放大到约 148/152px，超过行高后便覆盖下一行。现在行高由实际缩略图高度、垂直内边距和条目间距共同计算，并在尺寸变化后重新测量虚拟列表。
3. **规范固化**：`AGENTS.md` 与 `PLAN.md` 记录落点 FLIP 与列表动态行高约束。

**验证**：

- 浏览器 demo 中把第一项向下拖动，顺序从 `[1, 2]` 变为 `[2, 1]`，无控制台错误。
- 继续从底部条目向上拖回，顺序恢复为 `[1, 2]`；控制台仍无错误。
- 列表视图最大档实测：竖版缩略图高 `148px`，横版缩略图高 `152px`；相邻条目仍保留 `8px` 可见间距，不再重叠。
- `npm run build` 通过。
- `npm run tauri build -- --no-bundle` 通过；便携版刷新为 `dist-portable\Vaultra.exe`，大小 12,215,296 bytes，SHA-256 `FACF11F822937C3AB712EEF5FFFBAF29EDB34286A67FDE840F0C4777D93169ED`。

### 第十五轮：启动与切库首帧稳定（2026-09-17，v0.6.6）

用户实机反馈：切换影片库和打开软件时仍有画面闪动。

**根因与修复**：

1. **启动时序**：窗口仍在 Rust `setup` 中直接显示，但前端此时可能还停留在默认设置、空数据库状态或首个影片列表未完成的状态；保存为列表视图/横版/大尺寸的库会先按默认网格绘制再切换。现在 Rust 只应用尺寸并居中，保持隐藏；前端等待设置、影片库、首个完整影片列表与数据库状态全部确定后调用 `show_main_window`。Rust 保留 5 秒兜底显示，避免前端异常时窗口永久不可见。
2. **切库脏数据**：`useMovies` 的完整影片列表此前没有库归属标记，切库首帧可能仍渲染旧库封面，再被新库列表替换。现在完整列表与搜索命中都带 `libraryId`，库不匹配时立即返回空列表并进入 loading，封面墙直接显示对应布局的骨架；统计文字显示“正在读取影片…”，不再短暂显示 0。
3. **入场动画**：移除库标题、封面卡和列表行的 `animate-in / fade-in`。这些动画在首次启动和切库时会把正常数据替换放大成整屏闪动；工具栏批量选择条等由用户主动触发的状态动画保留。
4. **切库加载层（第十六轮已替换）**：仅依靠骨架屏仍会在本地查询极快时只显示一两帧，因此本版尝试在右侧陈列区覆盖近实心加载层。实机反馈整页加载态本身仍像闪屏，后续改为预取并原子切库。
5. **规范固化**：`AGENTS.md` 与 `PLAN.md` 记录前端 ready 后再显示窗口、带库归属的数据加载、禁止内容入场淡入与切库加载层的最短可见时间。

**验证**：

- 浏览器 demo 逐帧检查切库：标题、选中库与首部影片从旧库切到新库时没有出现“新标题 + 旧封面”的中间帧。
- 浏览器 demo 录得切库时加载层从不透明到透明完整经过，且新库内容在加载层下面已完成替换。
- `npm run build`、`cargo clippy --all-targets`、`cargo test` 均通过；Rust 测试 66 passed / 0 failed / 7 ignored。
- release 启动冒烟日志依次出现 `main window prepared hidden until frontend ready`、`db self test`、`main window shown after frontend ready`，确认窗口没有被过早显示。
- `npm run tauri build -- --no-bundle` 通过；便携版刷新为 `dist-portable\Vaultra.exe`，大小 12,221,440 bytes，SHA-256 `E3BC9531DABB64884EDFD34CBF3B0F0A15D2F1598E624F5B534B8A99659DA461`。

### 第十六轮：预取并原子切换影片库（2026-09-17，v0.6.6）

用户反馈：启动闪屏已经可接受，但切库时右侧陈列区进入“正在切换影片库…”加载页，本身仍然像闪屏。

**根因与修复**：

1. **整页加载态本身就是闪屏**：上一版在 `selectedId` 已经改变后才加载新库，所以右侧必须临时替换成加载层。现在改为在侧栏条目的 hover / focus 阶段预取目标库完整影片列表，并在内存中按 `libraryId` 缓存。
2. **点击时原子切换**：如果目标库已预取，直接切换 `selectedId`，第一帧就是完整新库内容；如果尚未预取，保持当前库的标题和陈列区不动，仅在目标侧栏条目右侧显示 `LoaderCircle`，等列表到达后再一次性切换。右侧不再进入加载页面。
3. **并发与竞态**：预取 Promise 按库 ID 去重；连续点击多个库时只有最后一次请求可以切换选中库。完整列表和搜索命中继续按 `libraryId` 隔离，扫描、封面编辑和删除后的显式刷新仍会覆盖对应缓存。
4. **规范固化**：`AGENTS.md` 与 `PLAN.md` 改为要求侧栏预取 + 原子切库，禁止用整块右侧加载页冒充过渡。

**验证**：

- 浏览器 demo 逐帧采样切库：没有出现右侧 `role=status` 加载页，标题与首部影片从 `本机影片库 / ABP-901` 切到 `移动硬盘库 / IPX-778-2` 时同帧完成。
- 侧栏目标条目具备 `aria-busy` 状态；本地数据已缓存时不显示 spinner，未缓存时才在侧栏条目上显示。
- `npm run build` 通过。
- `npm run tauri build -- --no-bundle` 通过；便携版刷新为 `dist-portable\Vaultra.exe`，大小 12,221,440 bytes，SHA-256 `9DD888B301F7CBFDEAEC285E46E7BC75A3BB7A9492707BCC6A2184234E46C2F1`。

### 第十八轮：验证入口按凭证状态重置（2026-09-17，v0.6.6）

用户要求：JavLibrary 已保存凭证时，设置里的验证按钮改为「重置并验证」，点击后先执行“重置刮削状态”，再进入验证流程；刮削失败 toast 的「去验证」也要按当前凭证状态选择直接验证，或先重置再验证。

**实现**：

1. 前端抽出可复用的 `resetScrapeState`，保留原有确认入口的汇报内容，并让“重置并验证”复用同一条重置链路。
2. `startVerification` 增加 `resetFirst` 选项：只有重置成功才打开验证窗口；设置卡在 `verified` 时直接走该组合路径。
3. 未验证的刮削 toast 统一改用 `verifyJavLibrary`：未保存凭证时直接打开验证窗口，已保存凭证时先重置并重新读取设置，再打开验证窗口。
4. 设置卡按钮文案随状态切换为「验证 / 重置并验证」，重置与验证进行中禁用相关入口，避免重复触发。

**验证**：

- 浏览器 demo 实测未验证状态显示「验证」，临时注入凭证后显示「重置并验证」；点击后先清除凭证与浏览器数据，设置状态随即回到「未验证 / 验证」，再进入验证窗口流程。
- `npm run build`、`cargo fmt --all -- --check`、`cargo test`（70 passed / 0 failed / 7 ignored）与 `git diff --check` 均通过。
- `npm run tauri build -- --no-bundle` 通过；便携版刷新为 `dist-portable\Vaultra.exe`，大小 12,222,976 bytes，SHA-256 `A15330020D26279C2E2F88A35A1DB43DA4874CCAD21AF100A2C492FC9546E5A9`。

### 第十七轮：刮削并发、路径唯一性、日志与验证复原（2026-09-17，v0.6.6）

本轮修复 review 发现的 5 个问题：

1. **同路径封面刷新**：前端增加会话级 `coverRevision`，上传、移除或刮削产出封面后追加到本地 asset URL 查询参数，避免文件路径不变时 WebView 继续显示旧图。
2. **刮削直接互斥**：后端新增 `ScrapeRunGuard`，单部、库级和批量选择刮削共用一个原子守卫；重叠请求直接返回“已有刮削任务正在运行”。取消标志因此只对应唯一运行中的批次。
3. **影片库路径唯一性**：新增库和拖入校验统一 canonicalize，并去掉 Windows `\\?\` 前缀；大小写、`.`/`..` 和尾斜杠不会再创建指向同一目录的重复库。
4. **日志运行中轮转**：`logger::write` 每次写入前检查 4MB 上限，不再只在程序启动时轮转。
5. **删除影片库集合化**：移除逐影片 COUNT / 详情 / 删除循环，改为集合查询、级联删除独占影片和统一清理该库文件行。
JavLibrary 验证代码按用户要求保持最新 commit 版本，不包含本轮验证流程改动。

**验证**：`cargo test` 通过 70 passed / 0 failed / 7 ignored；新增路径规范化与 Windows 大小写变体、重叠刮削拒绝和日志即时轮转测试。`cargo clippy --all-targets`、`cargo fmt --all -- --check`、`npm run build`、`npm run tauri build -- --no-bundle` 均通过。便携版刷新为 `dist-portable\Vaultra.exe`，大小 12,222,976 bytes，SHA-256 `6EF1F0BD7712093FC30440B47DB90B2F93A87896E7256766896D5374EE4EAC18`。

### 第十二轮：库排序拖拽隔离与设置页排版（2026-09-17，v0.6.6）

用户反馈多影片库时拖拽排序条目不生效，拖动过程中反而触发“拖动影片进入影片库”；设置页两个刮削源下方仍留下大片空白，来源卡内部也没有形成稳定的视觉中心。

**根因**：`AppSidebar` 的库条目使用 HTML `draggable`。在 WebView2 中，页面内 HTML 拖拽会进入 Tauri 的原生 drag/drop 事件通道，与 `useDragDrop` 的全窗口视频投放监听冲突，所以应用把库排序识别成文件拖入。单纯在 `onDragOver` 上补 `preventDefault` 不能可靠隔离两个拖放体系。

**修复**：

1. **库排序改为 pointer capture**：删除库条目的 `draggable` 与 `DataTransfer` 逻辑，改为在 `app-sidebar.tsx` 内用 pointerdown / pointermove / pointerup 和 `elementFromPoint` 计算目标条目。超过 5px 才进入排序态，拖动结束后抑制随后的 click；同时增加 `Alt + ArrowUp/ArrowDown` 键盘排序，避免破坏可访问性。原生视频文件投放通道不再被页面内排序触发。
2. **设置页改为全宽分区**：`settings-dialog.tsx` 使用固定可用高度；刮削来源占满上方两列，网络与抓取节奏并排，重置状态与日志并排。来源卡改为 flex 纵向节奏，域名和说明在中部占满并居中，状态区固定在底部；JavBus 增加“无需浏览器验证”的事实状态，使两张来源卡高度与视觉重心一致。
3. **规范固化**：`AGENTS.md` 增加侧栏排序实现约束，`PLAN.md` 更新侧栏排序与设置 Dialog 的已确认结构，避免后续重新引入 HTML `draggable`。

**验证**：

- `npm run build` 通过。
- 浏览器 demo 实际拖动库条目，顺序从 `[1, 2]` 正确变为 `[2, 1]`，再拖回；全过程没有出现“松开以添加视频文件”的全屏投放层。
- 设置页在 `1440x900` 下完整呈现所有分区；在最小 `960x540` 下保持纵向滚动，无横向溢出。
- `npm run tauri build -- --no-bundle` 通过，便携版刷新为 `dist-portable\Vaultra.exe`，大小 12,215,296 bytes，SHA-256 `50508310C231F8802750C3C68EC6078DEF13BD7FCA7180819729BBE202E40B27`。

### 第十一轮：UI/UX 视觉重构（2026-09-16，v0.6.6）

用户基于 `1440x900` 实机截图指出：新建影片库弹窗向下错位、背景被过度影响；设置里的 JavLibrary 未验证状态被截断；侧栏拖拽手柄尺寸和位置失衡；标题栏与主体背景割裂；大量组件缺少 hover/press/focus 反馈，可读性和动效不足。

本轮按 `design-taste-frontend`、`impeccable`、`redesign-existing-projects` 与 `shadcn` 技能做保留信息架构的整体视觉重构：

1. **Dialog 稳定居中**：不再依赖 `top-50%/translate-y--50%`，改为独立 fixed positioner + grid 居中；弹窗在 1440x900 下稳定居中，浮层只承担焦点隔离，不再因为定位 transform 把内容推到窗口下半部。
2. **设置重排**：保留横向双栏，来源卡改为紧凑响应式卡片；JavLibrary 状态独立成完整状态区，展示“Cloudflare 验证 / 验证说明 / 验证按钮”，不再使用会截断的 `truncate`。
3. **标题栏**：自定义标题栏使用与侧栏同一档的表面色（现为 `--surface-nav`），只保留一条底部 hairline，不再单独做一块色带；窗口按钮补齐 hover/press/focus。
4. **侧栏行重做**：库图标进入 32px 方形容器，影片数使用 Badge，拖拽手柄移到右侧独立 28px 命中区并始终可见，选中态使用冰蓝柔和底和细微阴影。
5. **动效与状态统一**：Button / Input / Textarea / Toggle / Radio / Select / Menu item 增加 150-220ms hover、press、focus、disabled 状态；封面卡 hover 上浮、封面轻微放大、边框和阴影出现；列表行增加悬浮层级；弹窗、Sheet、库标题与批量选择条使用进入/退出动效。
6. **对比度和层级**：提高正文与次要文字对比度，统一冷色表面 token、阴影、圆角和表面台阶；内容面保持实心，不牺牲可读性。
7. **工具栏 1440x900 适配**：首行操作组改为可收缩、可换行布局，解决搜索、扫描、添加视频、刮削在 1440px 宽度下被右侧裁切；封面墙与工具栏要求的最少 12px 间距显式补齐。

验证：`npm run build` 通过；浏览器 demo 在 1440x900 视口检查主页、设置、新建影片库、侧栏与工具栏。未新增业务依赖。

### 第十轮：标题栏、库管理与刮削失败策略（2026-09-16，v0.6.6）

本轮按用户实机反馈集中处理六组问题：

1. **JavLibrary 批量刮削不再空跑**：未保存 `cf_clearance` 时，`scrape_library` / `scrape_movies` 在第一次请求前返回 `needs_verification`，界面 toast 直接提供「去验证」；已保存凭证但首次请求失败时，批量在**第一部失败后立即中止**，不再把整个库试一遍。`ScrapeBatchStats` 增加 `aborted`，与用户主动停止的 `stopped` 分开。
2. **设置弹窗横排**：对话框加宽为两列，JavBus / JavLibrary 两个来源并排；点击来源卡片除域名输入框外的任意区域都会切换来源，JavLibrary 的「验证」按钮仍可用。
3. **自定义应用标题栏**：`tauri.conf.json` 改为 `decorations: false`，新增 `AppTitleBar`，把 `Vaultra` 与版本号从侧栏移到标题栏左侧，右侧提供最小化、最大化/还原、关闭；标题栏支持拖拽和双击最大化，Tauri 的无边框窗口运行时继续负责边缘缩放。
4. **影片库管理**：侧栏库条目可拖拽排序，并有「重命名 / 删除」右键菜单。删除有破坏性确认，只删库记录、对应入库信息与封面；只属于该库的影片记录会删除，视频文件永不触碰。schema v6 增加 `libraries.position`，新增 rename/reorder/delete 命令。
5. **新建影片库支持拖入文件夹**：新建库对话框监听原生 drag/drop，单文件夹会先经 Rust `validate_library_folder` 校验后填入路径，并自动补默认名称；对话框打开时全局“拖入视频”暂停，避免同一路径被当成视频导入。
6. **输入框与播放态修正**：全局 Input / Textarea 关闭 autocomplete、拼写检查和常见密码管理器提示；封面卡播放遮罩不再依赖 `group-hover` / `focus-within`，点击播放先主动失焦并在窗口失焦时清除，关闭外部播放器后不会残留播放按钮和渐变。

验证：`npm run build`、`cargo clippy --all-targets` 通过；`cargo test` 66 passed / 0 failed / 7 ignored。新增库排序/删除、JavLibrary 预检与首败中止的回归测试。`npm run tauri build -- --no-bundle` 已产出并刷新 `dist-portable\Vaultra.exe`（12,211,200 bytes），release 启动冒烟确认可写 `vaultra.log` 且进程保持运行。

### 第九轮：UI 规范收窄与交付习惯（2026-09-13，文档轮，v0.6.4）

用户指示，无代码改动：

1. **退役 `windows-liquid-glass-ui` skill**。`AGENTS.md` 的「Required design skills」从三个减到两个：`design-taste-frontend`（定方向）与 `impeccable`（操作性界面工艺底线）。同时删掉该 skill 引入的条款：glass token 清单、"玻璃只能用于导航/工具栏/浮层"的规定、fallback ladder，以及整节「Window backdrop (Mica)」。
   - 当时只删规范、不删实现，把 Mica 与 DOM 玻璃留作「产品事实」。**2026-10-04 起这个保留决定被推翻**：实现本身也全部删除，见「第二十轮」。
   - 一直有效的可读性底线：不得为了透明感牺牲可读性，内容面保持实心，文字在封面/照片之上也要满足 WCAG AA。
2. **交付习惯写进 `AGENTS.md`**：每轮开发完成后，`npm run tauri build -- --no-bundle` 并把 `src-tauri/target/release/vaultra.exe` 复制到 `dist-portable\Vaultra.exe` 供实机测试；**只放 exe**，不再生成 zip、不再写 `使用说明.txt`（用户 2026-09-13 明确要求）。`dist-portable/` 依旧 gitignore，数据仍在 exe 同级 `data\`。
   - 目录里既有的 `Vaultra-0.6.4-portable.zip` 与 `使用说明.txt` 是历史产物，没有删除；以后不再刷新它们。

### 第八轮：缓存挡路与「重置刮削状态」（2026-09-13，v0.6.4）

**现象一：清掉凭证后"不验证也能刮削"。** 用户反馈删掉凭证后打开软件直接刮削成功。日志证据：清凭证之后的所有记录都是 `scrape fetched … cache=true`，且 20:35 之后再没有 `scrape verification window opened` —— 说明**请求根本没发出去**。原因：`scrape_cache` 按（番号, 来源）缓存 7 天，**删除影片 / 重新扫描都不会清缓存**（新影片 id 变了，缓存键还是 `STARS-197` + `javlibrary`），命中缓存时 `fetch_metadata` 直接返回，Cloudflare 与凭证都不会被触及。封面仍然显示是因为缓存里存的是封面 URL，图片从 `pics.dmm.co.jp` 重新下载（该 CDN 没有挑战）。

**现象二：验证窗口显示"上一次验证通过的页面"。** 手工把 `…\Network\Cookies` 移走后，验证窗口仍然渲染出正常页面、一个 cookie 都抓不到（日志两条 `scrape verification window closed without capturing a cookie`），只有手动点站内 logo 重新加载才出现挑战。原因是 **WebView2 的 HTML 缓存**（`…\Default\Cache`、`Code Cache`）：同一 URL 直接命中缓存 → 不发请求 → 没有挑战、没有 cookie。教训：清"验证状态"必须同时考虑 cookie 与网页缓存两层。

**做法（v0.6.4）**：

1. 验证窗口 URL 改为 `verification_url(base, stamp)` = `…/cn/?vaultra_verify=<epoch>`，每次打开都是新 URL，永远走网络（实测站点忽略该参数、正常返回首页）。凭证有效就静默通过，无效就一定弹挑战。
2. 新增命令 `reset_scrape_state()`：清凭证（`clear_scrape_cookie`）+ 清全部 `scrape_cache` 行（`clear_scrape_cache`）+ `WebviewWindow::clear_all_browsing_data()`（Tauri 2.11 暴露的 WebView2 `ClearBrowsingDataAll`，**运行时**就能清 cookie 与网页缓存，不需要重启、也不需要删 `EBWebView` 目录）+ 关掉进行中的验证窗口，返回 `ScrapeResetSummary{credential_cleared, cache_rows, browsing_data_cleared}` 供界面如实汇报。
3. 界面：设置 → 「重置刮削状态」区块（说明 + 当前是否有凭证 + 「重置」按钮）→ `reset-scrape-dialog.tsx` 确认框（列清会清什么、并说明影片/封面/元数据不受影响）。清完自动 `reload` 设置，凭证行回到"未验证"。
4. 顺带纠正：`ClearBrowsingDataAll` 也清 localStorage，但本应用前端只在 `mock.ts`（演示模式）用 localStorage，正式运行不受影响 —— 已确认。

**测试**：`store::clear_scrape_cache` 的回归用例（清缓存但保留已应用元数据）、`verification_url` 单测；`cargo test` 54 passed / 0 failed。

**顺带回答的疑问**：影片 id 会随"删除 + 重新扫描"单调递增（`movies.id INTEGER PRIMARY KEY AUTOINCREMENT`，SQLite 的 `sqlite_sequence` 不复用已删 id），纯内部主键、无副作用；封面文件名按番号而非 id；不删除直接重扫会命中已有行（`ON CONFLICT(code) DO NOTHING`），不会新增 id。想归零只能删 `data\vaultra.db`。

### 第七轮：JavLibrary 人机验证（2026-09-13，v0.6.2）

**起因**：设置里选 JavLibrary 后刮削用不了，用户怀疑是 Cloudflare 人机验证。

**诊断（全部用应用自己的 reqwest 栈实测）**：

1. `GET https://www.javlibrary.com/cn/vl_searchbyid.php?keyword=SSIS-455` → `403`，响应头 `server=cloudflare` + **`cf-mitigated: challenge`**，页面是 `Just a moment`（命中 `__cf_chl`、`challenge-platform` 标记）。
2. 同一客户端请求 JavBus 正常（title/date/genres/actors/双封面全解析），所以不是网络、不是 rustls、不是系统代理。
3. 六种请求头组合（带/不带 `over18` cookie、补齐 `sec-ch-ua`/`Sec-Fetch-*`/`Referer`）× HTTP/1.1 与 HTTP/2 → **全部 403 同一挑战页**。结论：拦的是 TLS/浏览器指纹层的 bot 判定，改请求头不可能绕过，也不再尝试。
4. 真实 Chromium（WebView/内置浏览器）打开同一 URL 直接出结果页（SSIS-455 有 2 条命中），说明站点可用、IP 未封，只要求「像真浏览器」。

**实现（主方案：借浏览器拿 `cf_clearance`，交回 reqwest）**：

- 新命令 `open_scrape_verification(source)`：用 `WebviewWindowBuilder` 开一个真实 WebView 窗口（label `scrape-verify`，1080×800 居中，UA 固定为 `BROWSER_USER_AGENT`），后台每 1s 轮询 `cookies_for_url` 找 `cf_*`/`__cf*` cookie（**不碰登录 cookie**）。
- 捕获后先存 `scrape_cookie_javlibrary`(+`_at`)，再用同一 cookie 发一次真实请求确认；确认成功才 emit `scrape-verification=ok` 并自动关窗；失败则清除凭证并 emit `failed`。凭证与 UA/IP 绑定，所以窗口与请求共用同一 UA 字符串。
- `pipeline` 把凭证透传给 provider；凭证存在但被站点拒绝时自动 `clear_scrape_cookie`，避免界面一直显示「已验证」。
- 前端：设置里 JavLibrary 模块加「验证」按钮 + 凭证状态（未验证 / 已验证 · MM-DD HH:mm）；刮削失败且 `needs_verification=true` 时，toast 带「去验证」按钮直接开窗。
- 顺带修掉两个连带 bug：①搜索结果链接是相对路径 `./javxxxx.html`（在 `/cn/` 下），旧的 `absolute_url` 按裸域名拼会得到 404 路径 —— 现在按页面 URL 解析并处理 `./`/`../`；②`detail_url()` 造的 `/cn/?v=` 是过时形状，删除。

**封面（用户提供实测样例，STARS-197）**：JavLibrary 的封面在 DMM CDN，`…1stars197ps.jpg` = **147×200 竖版**、`…1stars197pl.jpg` = **800×535 横版**（本轮用 `image` crate 实测两张图：147x200 与 800x535；SSIS-455 为 800x538）。页面只给其中一个，另一个按同前缀推出（`dmm_cover_pair`），正好对上本项目的两个封面规格。

**测试**：新增 `parses_live_shaped_search_cards`、`maps_dmm_cover_pairs`、`classifies_bot_challenges`、`derives_both_covers_from_the_portrait_jacket`、`stores_and_clears_the_javlibrary_clearance_cookie` 等；两个 ignored 实时探针 `live_reports_cloudflare_challenge`（必须报 `needs_verification`）与 `live_dmm_cover_dimensions`（打印 ps/pl 尺寸）。`cargo test` 51 passed / 0 failed。

**首验误报（v0.6.3 修复）**：实机反馈「第一次点验证、明明通过了却提示未通过，再点一次才说通过」。原因是轮询条件写得太松：`cloudflare_cookie_header` 命中任意 `cf_*`/`__cf*` cookie 就认为可以探测，而 Cloudflare 在挑战**还没通过时**就已经写入 `__cf_bm`（以及临时的 `cf_chl_*`），于是窗口刚打开就抓了一个不完整 cookie 去探测 → 失败 → 清除凭证并报「未通过」；用户此时才刚通过验证，watcher 已经退出。第二次点验证时 WebView 里已有真正的 `cf_clearance`，所以立刻成功。修法：①只有 jar 里存在非空 `cf_clearance` 才算拿到凭证（`has_clearance_token`，附单测）；②探测失败前重读窗口 cookie 并重试 3 次（间隔 1.5s），防止挑战结算期间 token 被重新签发；③日志新增 `javlibrary clearance probe n/3 failed: …` 便于区分「时机问题」与「真的被拒」。

### 第六轮实机反馈（2026-09-13，v0.6.1）

- **窗口位置固定为居中**：v0.6.0 只记尺寸、位置交给 Windows，结果「隐藏创建 + 稍后 show」的窗口被 Windows 级联算法随机摆放，每次启动位置都不同。现在 `apply_initial_window_geometry` 在 `show()` 之前额外调用 `window.center()`，并在 show 之后记录实际 outer_position 以便排查；坐标依旧不落库。
- 实测：连续两次启动日志均为 `window shown at 232,50`（1440×900 窗口在 1920 宽显示器居中），尺寸也保持 `1440x900`。

### 第五轮实机反馈（2026-09-13，v0.6.0）

1. **默认窗口 1440×900**：`tauri.conf.json` 的 width/height 改为 1440×900（最小仍 960×540）。
2. **记住窗口尺寸、不记位置**：没有引入第三方插件（官方 window-state 插件会把状态写到 app config 目录，破坏便携版「数据都在 exe 同级 data\」的约定）。做法：窗口配置 `visible: false` + 深色 `backgroundColor: [12,15,20,255]`；`setup` 中先读取 `settings` 表的 `window_width`/`window_height`（逻辑像素）应用到窗口并按当前显示器裁剪，然后才 `show()` —— 既不闪尺寸也不白屏；关闭时在 `CloseRequested` 里写回尺寸（最大化/全屏时跳过，避免把屏幕大小当成窗口大小存下来）。窗口坐标从不落库。
3. **删除收藏与已看**：schema v5 删除 `movies.favorite` / `movies.watched_at`（先 `DROP INDEX idx_movies_watched_at`，因为 SQLite 不允许删除被索引引用的列）；`player.rs` 不再写 `watched_at`；命令 `set_favorite` / `mark_watched` 删除；卡片上的「已收藏/已看」徒标、详情面板的收藏按钮与状态行、列表星标全部移除。播放现在不改动任何数据。
4. **右键菜单只属于影片**：`main.tsx` 全局阻止 `contextmenu` 默认菜单（`input`/`textarea`/`contenteditable` 例外，保留粘贴），因此工具栏、空白区、侧栏都不再弹菜单；批量选择模式下卡片与列表行直接不渲染 `ContextMenu`，右键不会触发影片菜单。
5. **详情封面槽位不再显示分辨率数字**：147×200 / 800×535 的注释文字删除，`COVER_MODES` 的 `reference` 字段一并移除。
### 第四轮实机反馈（2026-09-13，v0.5.0）

1. **横版封面与工具栏"重叠"**：实测并非布局错位——1024px 宽时 header 高 196px、`paddingTop` 196.25、首行卡片 top 正好 196，是**紧贴**而非重叠；当时工具栏是半透明的，卡片顶部贴着它就会读成被压住。修法：① 封面墙/列表顶部加 16px 间距；② 工具栏使用独立的表面台阶，滚动时内容不会透过工具栏。2026-10-04 起该台阶已完全实心。
2. **右键菜单**（封面墙与列表共用）：播放 / 刮削信息 / 修改信息 / 打开位置 / 查看封面（竖版・横版子菜单，缺图禁用）/ 删除（destructive 红色）。新增 shadcn `ContextMenu` 组件。
3. **新增命令**：`open_movie_location`（资源管理器定位主文件）、`open_cover_file`（系统图片查看器打开原始封面）、`delete_movies`（批量删除）、`scrape_movies`（按选中批量刮削）。前两个走 `tauri-plugin-opener` 的 Rust API（`app.opener()`），不受 webview ACL 限制，无需新增权限。
4. **删除语义**：只删库内记录（`store::delete_movie`，靠外键级联清掉 `movie_tags` / `movie_actors` / `files` 行）与 `data/covers` 里的封面 + 缩略图（`remove_cover_files` 先做路径校验）；**视频文件永不删除**，并且必须先过确认弹窗（删除按钮红色）。
5. **批量选择**：工具栏「批量选择」→ 卡片点击变成勾选（选中环 + 圆形勾选框），选择条显示「已选 N 部 / 全选当前结果 / 清空选择 / 刮削信息 / 删除」，`Esc` 退出；切换影片库会自动退出并清空选择。批量刮削走 `scrape_movies`，与库级批量共用 `run_scrape_batch`（同样的限流、进度事件与错误收集）。
6. **详情面板**新增 `startEditing` 属性：右键「修改信息」直接以编辑态打开 Sheet。

### 第三轮实机反馈修复（2026-09-13，v0.4.0）

1. **「从视频抽帧生成封面」整条链路删除**：Rust 命令 `extract_movie_cover`、`generate_missing_covers`、`media::extract_cover`、`media::write_portrait_crop`，以及前端「从视频抽帧」「从视频补齐封面」入口和 `CoverGenerationStats` 类型全部移除。封面只有两个来源：刮削下载与手动上传；源站没有对应比例时保持空槽位 + 占位块。
2. 侧栏品牌区去掉「本地影片库 · 视频文件只读」副标题，只保留 `Vaultra` + 版本号。
3. 设置弹窗把两个站点拆成**互相独立的模块**：RadioGroup 单选启用 + 各自域名输入 + 各自说明（截图里两个域名并排挤在一行的问题消失），为后续按站点扩展留位置。
4. **竖版封面不再由横版裁切**：实测 JavBus 的竖版正封面是 `pics/thumb/<hash>.jpg`（**147×200**，与产品竖版槽位一致），横版是 `pics/cover/<hash>_b.jpg`，两者同 hash；`javbus::portrait_url_from_cover` 负责推导，下载后直接落盘。
5. **JavBus 搜索必须带 `existmag=all`**：站点默认只显示有磁链的作品（页面上的「顯示全部影片」就是设置这个 cookie）。实测 `ANX-001` 带上 cookie 后返回 5 条，其中 2 条番号精确为 ANX-001（`/ANX-001_2012-01-01`、`/ANX-001_oqc`），此前会误报"没有找到"。
6. **同番号多作品改为用户选择**：`ScrapeError::ambiguous` 携带候选列表（番号 / 发行日期 / 标题 / 缩略图 URL），`scrape_movie` 以 `candidates` 字段返回，前端弹出 `ScrapeCandidateDialog`；批量刮削无法逐条询问，把这类影片记为失败并提示"请单独刮削并选择"。选中后走 `fetch_detail_url` 直接抓该详情页，且不写缓存（缓存按番号键无法区分同号作品）。
7. 新增 shadcn `RadioGroup`（`src/components/ui/radio-group.tsx`）；`SearchHit` 扩展 `release_date` / `thumb_url`。候选弹窗暂不渲染缩略图（JavBus 图片有防盗链，WebView 直连会 403），用发行日期 + 标题区分。
8. **封面显示根因确认**：用户 0.3.0 实机日志里出现 `cover served inline ... asset_scope_allowed=false` —— `tauri.conf.json` 的 `$EXE/data/covers/**` 静态 scope 不匹配 Windows 规范化后的 `\\?\F:\...` 路径，所以 asset 协议一直取不到文件，全部走内联 data URL 兜底（能显示但慢）。修法：启动时用 `app.asset_protocol_scope().allow_directory(canonical_covers, true)` 以 glob 转义后的真实路径补一条规则，并记录 `dir_check/file_check`，下轮日志可直接确认快速路径是否生效。

数据与行为：本轮无 schema 变更（仍是 v4）；移除上述命令后 `media.rs` 只剩 `probe_file` + 纯 Rust 缩略图，应用里已无任何 ffmpeg 依赖（ffprobe 仍在用，缺失时文件分辨率/时长为空）。

### 第二轮实机反馈修复（2026-09-13，v0.3.0）

用户实测反馈（原始清单 → 处理）：

1. 侧栏 V 图标 → 删除；品牌区只保留 `Vaultra` 字样与 `v{__APP_VERSION__}` 小版本号（Vite `define` 注入 `package.json` 版本）。
2. 侧栏「新建影片库」与影片库条目可读性差 → 重排：品牌区 / 新建按钮 / 列表标题 + 计数 / 库条目（名称 + 路径 + 影片数胶囊，选中态用柔和强调底 + 环形描边）/ 底部状态灯 + 「设置」按钮。
3. 封面墙与顶部菜单排版问题 → 头部拆成「标题 + 入库操作」和「视图控制 + 筛选 + 计数」两行，控件统一 32px 高、可换行；卡片标题与元信息固定两行高度（`CAPTION_HEIGHT = 42`），虚拟滚动行高与真实渲染一致。
4. 刮削拿不到小封面、刮削完成后封面不显示 → JavBus 只发行横版封面（实测 `/pics/cover/xxx.jpg` 为 404，只有 `_b.jpg`），v0.3.0 先用纯 Rust `image` 把横版居中裁切成竖版（**v0.4.0 已改为直接下载站点自带的 `pics/thumb/<hash>.jpg` 竖版缩略图，见第三轮**）；前端封面按「缩略图 → 原图 → `read_cover_data_url` 内联 data URL」三级回退，并写日志（含 asset protocol scope 检查结果）。
5. 封面移除只处理横版、且不删 data 内图片 → 两个槽位都提供「移除」（无封面时禁用）；`remove_cover_files` 同步删除封面与缩略图，路径先 canonicalize 并校验必须在 `data/covers` 内；替换封面时也会删除旧文件。
6. 删除右上角统计功能 → 移除 `stats-dialog.tsx`、`api.getLibraryStats`、`LibraryStats` 类型与工具栏入口（Rust `get_library_stats` 命令保留，暂无人调用）。
7. 详情增加制作商、刮削也获取 → schema v4 新增 `movies.maker`；JavBus「製作商」→ maker、「發行商」→ studios，JavLibrary `#video_maker`/`#video_label` 同理。
8. 详情字段顺序与编辑 → 固定为 番号、标题、演员、导演、制作商、发行商、系列、类别、发行日期、时长；空值不渲染；编辑表单覆盖全部字段（演员逗号分隔，写入 `movie_actors`）；删除「我的评分」。
9. 筛选增加制作商、演员 → `GroupFilter` 扩展为 全部/系列/制作商/发行商/演员，选项从当前库的 `MovieSummary` 派生（演员按逗号拆分去重）。
10. 刮削设置简化 → 去掉「自动」来源与「失败回退」开关，只保留 JavBus / JavLibrary 二选一；两个域名输入分别标注为对应来源，并高亮当前来源。
11. 新增全局设置入口 → 侧栏底部「设置」打开 `settings-dialog.tsx`：刮削来源 + 域名、代理、缓存天数/请求间隔/超时、日志目录；原「刮削设置…」入口移除。

配套数据与行为变化：

- schema v4：`movies` 新增 `maker`，删除 `my_rating`（SQLite 支持 DROP COLUMN，失败则保留空列），并清理 `settings.scrape_fallback` 键。
- `ScrapedMovie` 封面字段改为 `cover_url_portrait` / `cover_url_landscape`；JavBus 只填横版，JavLibrary 只填竖版。
- `list_scrape_targets(only_missing=true)` 现在也覆盖「已刮削但缺标题/封面或上次失败」的影片，批量刮削可修复残缺库。
- 新增 Rust 依赖 `image`（jpeg/png/webp/bmp，无默认特性）；封面链路不再依赖 ffmpeg。

尚未完成：

- ffprobe/ffmpeg sidecar 未内置。
- 应用已完全不依赖 `ffmpeg`（抽帧功能在 v0.4.0 删除；封面缩略图为纯 Rust）。
- 影片文件的分辨率/时长探测仍依赖系统 `ffprobe`，缺失时文件信息留空（用户机器目前没装，所以 `files.width/height` 为空）。
- M1 体验项已基本齐备；后续重点是继续打磨 App 本体，再补 ffmpeg/ffprobe sidecar。
- 用户已要求暂停 release/安装包工作；在 App 完善前不要继续 release 打包测试。
- 首次 Git 提交已完成（`1c39ba9`，108 个文件），并推送到 GitHub 私有仓库 `Slaineee/vaultra`（`origin`，分支 `main`）。

## 架构决策

### 采用 Tauri 2 + Rust 后端

选择原因：安装体积小、原生桌面窗口、无端口服务，扫描、播放、SQLite 都可在 Rust 同进程完成。

### 采用 SQLite + rusqlite

选择原因：本地单机应用不需要 MySQL；数据库就是一个文件。2026-09-20 修正容量假设：常规规模为 200-1,000 部，正式验收上限为 2,000 部，当前 SQLite `LIKE` + 前端防抖足够。FTS5 和分页不再作为提前规划项，只有真实库存超过 2,000 部且出现可复现问题后才重新评估。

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

`main.tsx` 加载新的 `App.tsx`（2026-09 重构版）。壳层包含影片库侧边栏（品牌 + 新建 + 列表 + 设置）、沉浸式库工具栏（标题/搜索/入库/视图控制/筛选）、虚拟滚动封面墙与列表、右侧详情 Sheet、全局设置 Dialog。旧壳层文件已删除，统计 Dialog 已在 v0.3.0 移除。

窗口使用 `decorations: false` 的自定义标题栏，窗口本身不透明：`tauri.conf.json` 不设 `transparent`，并保留不透明 `backgroundColor`，所以原生框架在 webview 挂载前就画上应用底色。外壳（侧栏 / 标题栏 / 工具栏）是不透明表面台阶 `.shell-nav` / `.shell-toolbar`，浮层是实心卡片，全仓库没有任何 `backdrop-filter`。`forced-colors` 与 `prefers-reduced-motion` 回退保留。

### 采用 Tailwind v4 + shadcn/ui

选择原因：设计 token、暗色主题与交互原语（Dialog/Sheet/Dropdown/Slider/ToggleGroup）一次性对齐，组件代码落在仓库里便于后续改造；shadcn 组件统一从 `cn` 包导入合并函数（`@/lib/utils` 也 re-export 同一个 `cn`）。图标统一 `lucide-react`。

**shadcn/ui 设计规范（2026-09-17）**：使用或设计 shadcn/ui 相关内容时，必须先阅读并遵循 [$shadcn](<C:\Users\Jiawei Lee\.codex\skills\shadcn\SKILL.md>)。按该 skill 的项目上下文、现有组件、组件文档、内置变体、语义 token 和验证流程执行，不凭记忆猜 API 或另起一套组件写法。

### 封面比例与列数交给用户

AV 封面存在竖版(147×200)与横版(800×535)两种形态，单张封面无法兼顾。因此每部影片保存两个槽位，陈列区由用户切换比例，并用每行列数控制密度（比例独立记忆）。卡片宽度由内容宽度反推，避免旧四档像素方案在 1080P 下留下大块右侧空白。缺图统一走占位块，不做跨比例回退，避免误导。

### 封面只保留单一文件（2026-10-07）

1. 封面只保留站点下载或手动上传的原图，不再生成、加载 `covers/thumbs/`。原因是竖版 147×200 已是源站小图，本地再缩到 180px 没有收益；横版 480px 缩略图在高分屏上会被放大拉伸；而真实封面尺寸不足以构成内存问题。
2. 本次不做旧 `thumbs/` 目录清理，也不新增导入时归一化：新版本停止创建和引用即可，旧目录由用户手动删除。`MAX_COVER_PIXELS` 保持 40M，只作为读取文件头、拒绝畸形尺寸的防线；`read_cover_data_url`、`revision` 刷新、来源侧 `SearchHit.thumb_url` 与 JavBus `pics/thumb` 推导逻辑继续保留。

### 影片库必须真正过滤影片

`files.library_id` 在导入时写入，v1 数据按“库路径前缀匹配”回填；封面墙与统计都按选定库过滤，否则侧栏切换只是装饰。

## 重要差异与待办

- React 版本已对齐：实际使用 React 19，`PLAN.md` 也已改为 19。
- Tailwind v4 + shadcn/ui 已正式引入（2026-09 重构），不再有手写 CSS 壳层；设计 token 与表面工具类集中在 `src/styles/globals.css`。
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

### `@tailwindcss/vite` 与 Vite 8 可以共存

实际安装 `tailwindcss@4.3.3` + `@tailwindcss/vite@4.3.3` 与 `vite@8.3.0` 构建正常，无需退回 PostCSS 方案。

### app-icon-gen 的 `author-icon` 在 Windows 上必然失败

`scripts/author_icon.mjs` 的输出目录深度保护写的是 `canonical.split("/")`，而 Node 在 Windows 上 `realpath()` 返回反斜杠路径，任何 Windows 绝对路径拆分后长度都是 1 → 恒报 `refusing to replace shallow output directory`。已把该行改为 `canonical.split(/[\\/]/)`（其余 `split("/")` 都作用于脚本自身的相对路径，不能改）。若将来重新安装/同步该 skill，需要重新打这个补丁。

### 本机开着系统代理（127.0.0.1:10878），reqwest 默认不走

PowerShell/.NET 自动使用系统代理，所以命令行能抓到 javbus，而 reqwest 直接连接失败并报 `error sending request`。解决：给 reqwest 开 `system-proxy` feature，并按需叠加 `scrape_proxy` 设置。以后遇到"命令行能访问、应用访问不了"，先查 `HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings` 的 `ProxyEnable/ProxyServer`。

### JavBus 封面有防盗链

封面图 `pics/cover/*_b.jpg` 直接下载返回 403。必须带 `Referer`（用影片详情页 URL）与图片 `Accept` 头；已在 `http::fetch_bytes` 支持 referer 参数。

### JavBus 详情页会下发年龄确认页，且只有横版封面

不带 `Referer`/`Accept-Language` 抓 `https://www.javbus.com/{番号}` 会拿到 `Age Verification JavBus` 页面（内含 `#verify` 图）。**带上应用现有的请求头即可拿到正常详情页**（`Referer: base` + 浏览器 UA + `Accept-Language`），不要误判为被封。

同一页面里 `.bigImage` 指向 `/pics/cover/<hash>_b.jpg`（800×535 的封底拼图），而 `/pics/cover/<hash>.jpg` 实测返回 404：JavBus 没有竖版正封面。因此竖版槽位由后端从横版居中裁切生成（`media::write_portrait_crop`），而不是"借比例渲染"。

### 封面已下载但界面不显示

实机反馈：`data/covers/<番号>_landscape.jpg` 已存在、数据库也写入了路径，但封面墙与详情面板都看不到图。当时 `covers/thumbs/` 是空的——缩略图由 ffmpeg 生成，而测试机没有装 ffmpeg，于是每张卡片都要先经历一次缩略图 404 再回退到原图；`asset://` 路径在缩小排查面之前无法确认是否被 scope 拒绝（`assetProtocol.scope` 为 `$EXE/data/covers/**`，代码里 `$EXE` 解析为 exe 所在目录，dev/release 都成立）。

修复与留痕：① 缩略图与竖版裁切改为纯 Rust `image` 实现，`thumbs/` 必然有文件；② 前端封面改为三级回退（缩略图 → 原图 → `read_cover_data_url` 返回的内联 data URL），任一级失败都会写日志；③ `read_cover_data_url` 会顺带记录 `asset_protocol_scope().is_allowed(path)` 的结果，下一轮如果仍然走内联路径，日志能直接指出是不是 scope/协议问题。

**根因（2026-09-13 拿到实机日志后确认）**：日志里确实是 `cover served inline ... asset_scope_allowed=false`，也就是 asset 协议一直拒绝这些文件。原因是 `is_allowed()` 会先把存在的路径 `canonicalize()`，Windows 上得到 `\\?\F:\...` 前缀，而配置里的静态 scope 展开成 `F:\...\covers\**`，前缀不同导致 `glob` 匹配失败（tauri 自己 `canonicalize_parent` 补的那条也没能命中）。所以封面一直靠内联 data URL 兜底显示——**能看见，但每张图都要走一次 IPC + base64**。

修法（v0.4.0）：在 `setup` 里取 `app.asset_protocol_scope()`，对 `canonicalize(<data>/covers)` 调 `allow_directory(dir, true)`，让 tauri 用 `glob::Pattern::escape` 生成能匹配 `\\?\` 前缀的模式；同时把 `dir_check` / `file_check` 写进启动日志，下一轮日志能一眼看出快速路径是否恢复（正常应为 `dir_check=true file_check=true`，且不再出现 `cover served inline`）。

### JavLibrary 对本机脚本请求返回 403

已解决（v0.6.2）：不是镜像/代理问题，而是 Cloudflare **托管挑战**（`cf-mitigated: challenge`），任何请求头组合都过不去。做法是让用户在应用内的真实 WebView 窗口通过一次检查，取 `cf_clearance` 存进 `settings` 并先用一次真实请求验证，之后 reqwest 带着它刮削即可（详见「第七轮」）。仍不可行时才考虑改 `scrape_base_javlibrary` 到镜像域名。

### `actors` 表没有 UNIQUE(name)

用 `ON CONFLICT(name)` 会直接报错。`upsert_named` 统一改成 `INSERT ... SELECT ?1 WHERE NOT EXISTS (...)`，对 tags/series/studios/actors 都成立。

### 全角冒号切片会 panic

`split_label` 最初用 `text[index + 1..]`，遇到全角 `：`（3 字节）会切在字符中间 panic。改成按 `char_indices` 找到分隔符并用 `len_utf8()` 前进；该 bug 由单测捕获。

### 【严重】Tauri v2 命令参数在 JS 侧是 camelCase

2026-09-13 实机测试暴露：点「扫描文件夹」「添加视频」全部失败，而后端日志里连一行 `scan start` 都没有。原因：`tauri-macros 2.6.3` 的 `WrapperAttributes::parse` 默认 `argument_case: ArgumentCase::Camel`，Rust 参数 `library_id` 在 JS 侧必须写成 `libraryId`。此前 `api.ts` 一直传蛇形键，于是所有带下划线参数的命令（`scan_library`、`add_video_files`、`get_movie`、`get_movie_files`、`open_movie`、`set_favorite`、`extract_movie_cover`、`set_movie_cover`、`generate_missing_covers`、`get_library_stats`、`update_movie_meta`、`scrape_movie`、`scrape_library`）都在 IPC 层被拦下；单字参数命令与 `Option<T>` 参数的命令看起来正常，所以界面"一半能用"。

修复：`src/lib/api.ts` 全部改为 camelCase 键（`libraryId`/`movieId`/`sourcePath`/`onlyMissing`/`releaseDate`/`myRating`），并在 `call()` 的 catch 里把 IPC 层失败写入 `log_frontend`，消除"命令没执行、日志空白"的盲区。教训：M1 的"已完成"此前只靠构建与单测，第一次真点界面才暴露。

### 代码审查修复（2026-09-16，v0.6.5）

本轮按 review-agent 的只读审查结论修掉了 P0/P1/P2，全部改动都有回归用例或编译验证：

**P0 封面被误删（数据丢失）**：`scrape_one` 在"命中已有封面 → 不下载 → 旧封面文件被判为待替换"时调用
`remove_cover_files`，把 `data/covers` 里的封面和缩略图删掉，而数据库仍指向它们。现在只有**真正产出了新文件**
才删除旧文件（`replaced_cover_file`），并且"槽位需要下载"改成看**文件是否存在**而不是只看数据库列——封面文件被
外部删掉后，下一次刮削会重新下载，不再永远显示占位图。回归用例：`keeps_an_existing_cover_when_the_scrape_produced_none`、
`detects_empty_and_dead_cover_slots`。

**P1 主线程被扫描/封面任务卡住**：`scan_library`、`add_video_files`、`set_movie_cover`、`delete_movies`、
`read_cover_data_url`、`update_movie_meta` 全部改成 `async` 命令 + `tauri::async_runtime::spawn_blocking`，
重活不再占用主线程；扫描时对**未改动的文件跳过 ffprobe**（用 size + mtime 判定）。

**P1 SQLite 并发写**：`migrate` 里开启 WAL + `synchronous = NORMAL`，每次连接都设 `busy_timeout(5s)` 与
`foreign_keys`；`open_app` 每个进程只跑一次 schema 迁移（之前每条命令都重跑一遍 DDL）。批量刮削与界面保存元数据
同时写库时不再直接 `database is locked`。

**P2 事务与一致性**：导入按文件一个事务（探测在事务外）、`update_movie_meta` 与 `apply_scraped_metadata` 整体
一个事务；`delete_movies` 改成**先删数据库行、成功后再删封面文件**，任何一部失败会汇总报错而不是留下"行在、图没了"；
`import_scan` 现在按路径复用已入库影片（改过番号再扫描不会产生没有文件的幽灵影片），并在整库扫描后清理
`files` 中**磁盘上确实不存在**的行（扫描为空时不动，避免移动硬盘没挂载就清库）。

**P2 其它**：`list_scrape_targets_by_ids` 改成分批 `IN (...)`（原来每部一次查询）；播放改用
`tauri-plugin-opener` 的 `open_path`（原来 `cmd /C start` 会被文件名里的 `&` 打断，甚至拼出额外命令）；
启动日志里的代理地址去掉凭据；搜索下推到 SQLite（`LIKE` + 转义通配符，前端 160ms 防抖），影片库全量列表只用于
筛选下拉；前端补了"最新请求才准写状态"的守卫（切库/切详情不再显示上一次的数据）。

仍未做：没有分页与 FTS5。容量目标已修正为常规 200-1,000 部、验收上限 2,000 部，当前 SQLite `LIKE` + 前端防抖足够，不为 10k 量级提前增加架构；`image` 解码像素上限未改。

### 代码审查 P3 收口（2026-09-16，v0.6.6）

上一轮 review 剩余的 8 条 P3 全部处理完毕，`cargo clippy --all-targets` 与 `cargo build` 均无告警：

1. **扫描正则静态化**：`scanner.rs` 的 6 个特例前缀 + 通用编号 + 分P 共 8 个 `Regex` 改为
   `LazyLock` 进程级静态。实测（release，3000 个文件名）原来每次扫描要花 **3.1 s 纯正则编译**（约 1 ms/文件），
   占"遍历 + 解析"这一步的 94%；静态化后这一整步从 3.37 s 降到 0.21 s。首次入库被 ffprobe 掩盖，
   但**重扫**（跳过未改动文件的 ffprobe 之后）它是最大单项开销。
2. **影片列表读取失败不再假装空库**：`use-movies.ts` 新增 `error` 状态，失败时不再返回空数组；
   新增 `LibraryErrorState`（globals.css 的 surface-content + destructive 图标底）显示原因并提供「重新读取」。
   空库与读不到库现在是两个可区分、可操作的状态。
3. **小写文件名的分P / 主文件**：`detect_part` 改在大写副本上查找番号（`to_ascii_uppercase` 保持字节长度，
   切片仍落在字符边界）。此前 `abc-123-cd1.mp4` 找不到 `ABC-123` → `part = None` → 每个分片都被标成主文件。
   同时 `insert_file` 保证 **每部影片只有一个主文件**：显式 CD1 会夺回主文件位并降级其他行，无 part 标记的文件仅在
   无人占用时成为主文件；`ON CONFLICT` 分支也同步 `is_primary`。
4. **批量刮削可中断**：新增 `cancel_scrape_batch` 命令 + `static SCRAPE_CANCEL: AtomicBool`。
   `run_scrape_batch` 在开始前清标志、每部影片前检查、礼貌延迟改为 200 ms 切片等待（否则最长 10 s 才响应停止），
   停下后把 `stopped = true` 返回并广播 `scrape-progress = stopped`。工具栏在刮削中显示「停止」按钮，
   前端按 `stats.stopped` 用 info toast 而不是"刮削完成"。
5. **CSP 收紧**：`csp` 从 `null` 改为
   `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' asset: http://asset.localhost data:; font-src 'self'; connect-src 'self' ipc: http://ipc.localhost; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`。
   `asset:` + `http://asset.localhost` 是封面三级回退的必需项（Tauri 官方文档给的就是这个形状），
   `data:` 供内联回退与演示封面，`'unsafe-inline'` 仅用于 style（sonner/Radix 运行时注入 `<style>`）。
   **已实测**：用 `VAULTRA_DATA_DIR` 指向临时目录启动 release exe，日志出现 `db self test: sqlite ok`，
   说明 bundle 加载、IPC、capability 均未被 CSP 拦截。
6. **最小权限**：`capabilities/default.json` 去掉 `opener:default`（前端从不调用 plugin-opener JS API，
   文件打开都在 Rust 侧）；删除 5 个零调用命令 `greet` / `parse_video_code` / `scan_directory` /
   `probe_media_file` / `get_library_stats`（其中 `scan_directory`、`probe_media_file` 能读取任意路径的信息，
   是真实的信息泄露面），并连带移除只服务于它们的 `store::library_stats` + `LibraryStats` + 其测试。
7. **打开路径的纵深防御**：`open_cover_file` 先 `canonicalize` 并校验路径在 `data/covers` 内才交给系统看图程序
   （打开的是原路径，不是 `\\?\` 前缀的规范化路径，避免 ShellExecute 不认）；`open_movie_location` 与
   `player::open_movie` 增加"必须是受支持视频容器"的检查——数据库里的路径不再被无条件交给 shell 执行。
8. **封面下载校验与孤儿清理**：`download_cover` 先用 `image::guess_format` 校验字节确实是图片（HTML 错误页不再被
   存成 .jpg）；`scrape_one` 在 `persist` 失败时删除刚下载的封面文件，不再留下无人引用的孤儿。

附带修掉的两处（不属 P3 但顺手）：`scan_directory` 遇到单个不可读文件（权限/断链/与删除竞争）不再让整次扫描失败，
改为记日志跳过；`scraper::Source::parse`、`ScrapedMeta::code` 两个死代码字段/函数删除，Rust 侧编译告警归零。

测试：Rust 63 passed / 0 failed / 7 ignored（新增 `parses_parts_from_lowercase_names`、
`recognises_video_containers_case_insensitively`、`keeps_one_primary_file_per_movie`、
`refuses_bytes_that_are_not_an_image`）；前端 `npm run build` 通过。

## 用户纠正

- 产品容量目标不是 10,000-20,000 部。实际使用中最多几百到一两千部，文档统一按常规 200-1,000 部、正式验收上限 2,000 部描述；不要为万级规模提前引入 FTS5、分页或复杂缓存层。虚拟滚动仍保留，用于避免 1,000 部以上同时挂载全部封面。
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

## Schema 基线重建（2026-10）

- 封面缩略图系统已移除（提交 `8e918f6`）：封面只保留 `data/covers` 下的单一原图，前端按
  「原图 → 内联 data URL」两级回退，asset protocol scope 仍然只覆盖 `data/covers/**`。
- 用视频时间轴抽帧拼 sprite 图的悬停预览功能正式弃用，`movies.thumb_sprite` 从 schema 删除，
  PLAN.md 里的对应路线图条目同步移除。
- `store.rs` 的 schema 基线重置为 v1：不再保留 v2–v6 的迁移链与 v1 迁移测试。测试期的旧库
  不受支持，`migrate()` 遇到非 0/非当前基线版本时直接报错并要求删除 `vaultra.db`、
  `vaultra.db-wal`、`vaultra.db-shm`；未来每次真实结构变更再从 v1 向上增加显式迁移。

## 扫描去 ffprobe（2026-10-11）

- 扫描不再读取或保存任何视频技术信息：`media.rs` 只保留封面尺寸校验，`ScannedFile` 去掉
  `size`/`modified`，`files`/`unmatched_files` 不再有
  `size`/`mtime`/`codec`/`width`/`height`/`bitrate`/`duration` 列（**schema 基线仍是 v1**，
  不做迁移：旧库里遗留的这些列既不再写入也不再读取）。扫描因此比"没装 ffprobe"的旧版本还少
  一次 `fs::metadata`，也彻底没有黑窗与外部二进制依赖。
- 详情页文件行只显示路径、播放操作与「主文件」标记；`MovieFile.size/width/height/duration`
  与 `formatFileSize` / `formatResolution` 一并删除。
- 卷根目录（`E:\` 等）扫描时跳过 `System Volume Information` 与 `$RECYCLE.BIN`（仅限卷根
  直接子目录、大小写不敏感、普通深层目录的同名文件夹照常扫描），主动跳过不计入
  `skipped_entries`，也不把扫描标记为不完整。

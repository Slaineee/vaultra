# Vaultra 维护笔记

这里只记录容易再次出错的技术决定和排查线索。当前操作见 [README](README.md)，开发与交付见 [AGENTS](AGENTS.md)，各项验收见 [PLAN](PLAN.md)。更早的逐轮工作记录可通过 `git log -p -- MEMORY.md` 查阅。

## 升级与恢复

2026 年 10 月，项目重建了 SQLite 基线 v1。此前实验分支已经使用过 v2–v6，表结构与重建后的基线不同。0.7.0 使用 v7，避免混淆这两条历史。应用版本和数据库版本各自独立。

| 打开时的 `user_version` | 当前行为 |
| --- | --- |
| 0（新库） | 建立 [v1 基线](src-tauri/src/store/migrations/001_baseline.sql)，再执行 [v7 迁移](src-tauri/src/store/migrations/007_library.sql) |
| 1（重建后的基线） | 对磁盘库先用 `VACUUM INTO` 生成升级副本，再在事务中迁移 |
| 7 | 配置连接，沿用现有结构 |
| 其他版本 | 停止升级并保留原文件。使用对应版本读取，或在独立数据目录恢复兼容快照 |

[迁移代码](src-tauri/src/store/schema.rs)在事务外暂时关闭外键检查，重建作品表以解除番号唯一约束，保留旧 ID 和自增序列，再在提交前执行 `foreign_key_check`。测试覆盖断开的演员关联导致整次升级回滚。不要直接修改 `user_version`，也不要删除数据库、WAL 或 SHM 文件。

三种副本用途不同。

| 副本 | 用途与局限 |
| --- | --- |
| 退出应用后复制完整 `data\` | 可保留封面、设置、日志和已有备份。包含私人资料，建议升级前与旧 exe 一起单独保存 |
| `data\vaultra.before-v7-*.db` | 升级前原始数据库，可能含凭证和代理。只有数据库，没有图片文件，也不会出现在应用备份列表中 |
| `data\backups\snapshot-…\` | 应用可恢复的全库快照。包含清单、数据库和可用封面。已排除请求缓存、验证凭证、代理和日志 |

[备份模块](src-tauri/src/store/backups.rs)通过 SQLite Backup API 读取一致副本，包含已经提交但尚未写回主文件的 WAL 数据。缺失、损坏或过大的封面只在副本中清空相应引用与保护。恢复会先校验选中的快照并暂存图片，建立当前库的安全快照后再替换数据库。安全快照没有保存的旧图片不参与清理。

## 文件与作品为什么分开

- **同番号不等于同作品。** `movies.id` 是稳定身份。用户可以明确关联文件，也可以将同番号记录拆开。`source_url` 只记录用户确认过的来源链接。曾经自动命中的唯一结果无法消除后来出现的同号歧义。
- **同作品可以出现在不同库。** 元数据和封面共享，文件归属由 `files.library_id` 确定。`preferred` 表示用户明确选择过默认文件，`is_primary` 标识当前库实际使用的主文件。删除或拆分时注意其他库的引用。
- **扫描结果无法证明文件已被删除。** 移动硬盘断开、权限变化和目录读取失败都可能让文件暂时不可见。重扫保留原关联。若改名后的文件已进入本库待处理，明确重新定位时可以在同一事务中接管该条记录。已匹配路径和跨库路径仍受保护。
- **相对路径有边界。** 库内文件和待处理记录保留 `relative_path`。`path` 和 `path_key` 用于查找、播放和归属检查。迁移只重算根目录内的路径。用户另外添加的库外文件继续使用原位置。

相关代码见 [扫描导入](src-tauri/src/store/ingest.rs)、[匹配和迁移](src-tauri/src/store/maintenance.rs)、[按库播放](src-tauri/src/player.rs)。

### 删除共享作品时会保留什么

0.7.0 的删除确认框笼统地提到清理元数据和封面。[删除影片](src-tauri/src/store/catalog.rs)和[删除影片库](src-tauri/src/store/libraries.rs)都会先检查其他库的引用。假设 A、B 两个库共用一部作品，从 A 删除后，B 仍能使用原来的资料、封面和默认文件。只有最后一份文件关联被移除后，才会清理作品和不再使用的封面。原视频始终保留。

在 `src-tauri` 中运行 `cargo test --locked --lib deleting_from_one_library` 可复测这个场景。

## 封面与刮削的失败边界

### 保护原有资料

旧数据库无法可靠区分手动上传和下载的图片，迁移时对已有有效路径的槽位默认加锁。手动编辑非空字段或上传封面会加锁，清空对应值会解除保护。写入刮削结果时再检查当前番号和锁，防止等待网络期间发生的修改被覆盖。

早期按番号覆盖原文件可能误伤另一部作品，或在下载失败后丢失旧图。现在 [artwork.rs](src-tauri/src/artwork.rs) 按作品 ID、槽位和唯一后缀生成新文件。[元数据事务](src-tauri/src/store/metadata.rs)确认实际采用的图片后，再清理旧引用。没有产生新图的槽位不会删除旧图。

### 区分来源问题

| 现象 | 先检查什么 |
| --- | --- |
| JavBus 搜索缺少作品 | [搜索请求](src-tauri/src/scraper/javbus.rs)是否包含 `existmag=all`。结果按卡片内的番号核对，避免把片名里的相似编号当成命中 |
| JavDB 找到多个页面 | [解析器](src-tauri/src/scraper/javdb.rs)按完整番号筛选、按同站链接去重。不同链接交给用户确认 |
| Jav321 搜索返回了页面但没有资料 | [详情解析](src-tauri/src/scraper/jav321.rs)还会校验实际品番。只有搜索响应不能证明命中 |
| JavLibrary 反复要求验证 | [验证流程](src-tauri/src/commands/verification.rs)等待有效的 `cf_clearance` 并实际发起请求。代理或站点地址变化会使旧凭证失效。不要将验证拦截记为找不到影片 |
| 封面下载失败 | 先分辨来源是否提供目标比例，再查请求的 `Referer`、图片格式、大小和解码结果。相对链接按页面地址解析 |
| 封面落盘但不显示 | 查看 `cover served inline` 日志。使用自定义数据目录时可能走内联回退，保持资源协议只访问限定目录 |

[任务记录](src-tauri/src/store/jobs.rs)区分未处理、失败、访问受限、封面异常和待选择。启动时将遗留的运行中任务标为中断。[重试逻辑](src/lib/jobs.ts)按状态与当前可用性选取目标，新任务按当前来源补空缺。元数据已经入库时，封面失败单独标记。

## 石墨雾银界面与兼容性

通用界面规范见根目录的 [DESIGN.md](DESIGN.md)。维护界面时按 [Apple 官方设计规范](DESIGN.md#apple-官方设计规范)核对层级、可读性和交互，玻璃组件只按 [`$liquid-glass` 接入说明](DESIGN.md#液态玻璃)选型、实现与评审。`design/graphite-glass/` 中的旧规范和本地预览仅供追溯。

### 0.7.0 的液态玻璃接入记录

以下内容用于定位现有代码和排查回归。新增或调整组件时按技能重新判断用途，不把本版的菜单组合、模糊数值或兼容分支当作通用规则。

- 2026-12-31 核对了[官方技能说明](https://liquidglass.onemorethink.dev/docs/ai)和[官方技能源码](https://github.com/bilalgursen/liquid-glass/blob/main/skills/liquid-glass/SKILL.md)。本地 `SKILL.md` 与上游正文一致，随附布局指南和 22 个组件章节均能在[官网文档全文](https://liquidglass.onemorethink.dev/llms-full.txt)中匹配。
- [组件目录](src/components/liquid-glass/)保留[官方组件源](https://liquidglass.onemorethink.dev/r/liquid-glass.json)的源码和 [MIT 许可](src/components/liquid-glass/LICENSE)。`@ui-sdk/core` 与 `@ui-sdk/react` 同步锁定在 `0.1.0-beta.13`。[应用入口](src/main.tsx)用 `GlassSurfaceProvider` 统一指定 `liquid`。升级按技能的安装说明重新核对依赖，应用适配集中在[公共控件](src/components/ui/)和应用样式中。
- [窗口控制](src/components/app/app-title-bar.tsx)用 `GlassButtonGroup`，[主页和分类搜索](src/components/app/LibrarySearch.tsx)用 `GlassInput`。[视图及表单控件](src/components/ui/LensControls.tsx)接入 `GlassTabs`、`GlassLens`、`RangeSlider` 和 `Switch`。
- [添加和影片操作](src/components/ui/dropdown-menu.tsx)用 `GlassDropdownMenu`，分组或含单选的菜单用 `GlassMenu`。两者都以带底色的工具栏按钮组作锚点，展开的面板沿用控件颜色。[下拉选择](src/components/ui/select.tsx)用 `GlassSelect`。[右键菜单](src/components/ui/context-menu.tsx)保留 Radix 的虚拟锚点，以 `GlassCard` 承载。重命名和删除在菜单释放焦点之后打开，避免两个弹层争用焦点。

### 窗口、交互与兼容性

- [主窗口](src-tauri/tauri.conf.json)使用透明背景。[窗口控制](src/components/app/app-title-bar.tsx)将最大化状态同步至根元素，内容、窗口描边和挂载到 `body` 的遮罩共用 `--radius-window`。标题和留白标记为拖动区，避免把输入框和按钮当成拖动目标。
- [材质初始化](src/hooks/use-motion-mode.ts)按偏好启动。实色不创建 WebGL 上下文。液态模式预热菜单和控件的绘制程序。WebGL2 不可用时由组件自行降级。应用内减少动效用于页面过渡，控件自身按技能响应系统偏好。
- [工具栏和紧凑详情标题](src/styles/toolbar.css)使用同一柔和滚动边缘。滚出区域的内容随距离逐渐模糊、淡出。边缘不挂载玻璃引擎。批量操作用一组按钮，拖入提示用独立卡片。不要在这些控件的父层再套玻璃。
- [片名](src/components/app/movie-detail-sheet.tsx)以详情滚动区为根，用 `IntersectionObserver` 判断整个标题是否滚出，适应多行标题、展开和窗口缩放。[环境色](src/styles/detail.css)的渐变终点位于封面区底边以内，避免切出横线。在大窗口复测滚动前，先确认资料长度足以让最后一行片名滚出视口。
- [设置和长任务面板](src/components/ui/dialog.tsx)、分类目录和详情使用普通面板底色。入场时保持底色不透明，避免子控件首次采样透出封面。外框使用 `overflow: clip`，避免搜索控件的画布留白在聚焦时引起横向滚动。设置切换材质保留表单和滚动位置。[短表单](src/components/ui/ShortFormDialog.tsx)和[独立确认](src/components/app/ActionFeedback.tsx)使用 `GlassDialog`，与下拉选择共用 UI SDK 的焦点管理。详情中的嵌套提示留在 Radix 焦点栈。
- 列数滑块独立更新位置和读数，按 70ms 间隔合并封面墙预览。松手才提交最终列数，取消拖动时清理计时器并撤回预览。键盘调节在按键松开或失焦时提交。
- 复测滚动时区分新建 WebView2 配置后的首次滚动和后续滚动。前者曾出现长帧。比较各材质时保持窗口大小、缩放比例和样本一致，分别记录帧间隔与空白情况。
- [外观偏好](src-tauri/src/store/settings.rs)沿用 v7 的 `settings` 表。材质只允许写入 `liquid` 和 `solid`。读到旧值 `frosted` 时按实色显示，保留原先关闭折射的选择，读取不改库。[演示数据](src/lib/mock.ts)遵循同一规则。缺少设置时使用液态玻璃、开启环境色、记住侧栏并默认展开。布尔值由 [IPC 封装](src/lib/api.ts)统一编码成 `1` 或 `0`。[设备和系统偏好](src/hooks/use-motion-mode.ts)触发的实色回退不能回写用户选择。
- [列表查询](src-tauri/src/store/catalog.rs)的 `primary_path` 按当前库的文件和默认顺序取值，无库范围时为空。共享作品的其他库路径不会出现在这列。播放仍由后端按库校验。
- 每次写封面都生成新的相对键。[图片加载](src/components/app/cover-image.tsx)按路径隔离，应用重新加载时更新本次会话的图片版本。[环境色](src/lib/ambient.ts)只在详情打开后对已解码图片做 24 × 24 采样，最多缓存 96 个结果。大图无法采样时保留中性色。
- [封面墙与列表](src/components/app/cover-wall.tsx)共用滚动容器。换列、换比例或切换视图时按原作品位置和行内偏移重算锚点。虚拟行的位移由 TanStack Virtual 控制。[详情过渡](src/hooks/use-shared-cover.ts)使用一张临时图片，原位置的封面始终可见，只隐藏详情里的目标图。按两端实际宽度换算圆角，来源已经卸载时直接收起面板。
- [封面交互](src/styles/collection.css)保持命中区域静止，悬停只缩放图像。播放按钮保留键盘焦点和命中区域，仅在鼠标进入或聚焦时挂载玻璃内容，淡出后回收。按钮下方局部压暗封面，避免浅色底图吞掉图标。
- [侧栏提示](src/components/app/app-sidebar.tsx)按收起和展开状态区分。布局切换时清空旧提示，保留触发按钮及其焦点，避免悬停标签留在新位置。
- [桌面验收](e2e/portable.mjs)在新建影片库表单卸载、库名可见后点击添加。UI SDK 在退场开始时归还焦点，随后才释放弹层。提前点击会被拦截。初次绘制的耗时单独记录，避免把弹窗退场算进菜单展开时间。
- [入口页](index.html)从本地样式表加载首屏配色。曾在入口加入内联样式，发布构建生成的样式 nonce 导致组件无法注入样式。复测时检查发布版 WebView2 的工具栏高度、样式表和 CSP 错误，保持现有安全策略及封面目录范围。

## 调试入口

| 症状 | 处理线索 |
| --- | --- |
| 提示另一个实例正在使用资料库 | `vaultra.lock` 使用操作系统文件锁。文件本身可以一直存在。先关闭占用相同数据目录的实例，再重新读取 |
| 切库后看到其他库的资料，或共享作品更新滞后 | 检查 [列表缓存](src/hooks/use-movies.ts)的库标识和失效路径。检查当前库、搜索条件与批量选择的结果交集 |
| IPC 提示缺少参数，Rust 日志没有对应命令 | Tauri 在进入命令前校验参数。检查 [前端封装](src/lib/api.ts)的 camelCase 键和 [合约测试](src/lib/api.test.ts) |
| 已识别的文件数与新增作品数不同 | 一个作品可以关联多个文件。另查待处理、已忽略、规则排除和跨库冲突计数 |
| 迁移仓库后构建仍引用旧盘符 | 检查构建输出和 Tauri 生成的依赖路径。只处理失效的构建缓存。编译产物附近也可能有真实的 `data\`，清理前确认范围 |
| 只改了文档，生成的 CSS 体积却变了 | Tailwind 会扫描仓库中的 Markdown。比较构建前后的选择器，确认移除的类名没有被应用动态使用，再复测浏览器流程 |
| Windows 无法覆盖 exe | 确认正在运行的程序路径，关闭对应实例。避免批量结束同名进程 |

日志位于 `data\logs\vaultra.log`，达到约 4 MiB 时轮转到 `vaultra.log.1`。日志可能包含路径、番号和错误信息，分享前先检查。

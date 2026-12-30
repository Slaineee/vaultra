# Vaultra 仓库协作指南

Vaultra 是 Windows 本地视频资料库，使用 React、TypeScript、Tauri 2、Rust 和 SQLite。

## 文档读取规则

Codex 启动时自动加载本文件（`AGENTS.md`）。其余文档按下表主动读取。多项条件同时适用时，须读完所有对应的必读文档。任务范围扩大时，在开始新增工作前补读相关文档。

| 读取时机 | 文档 | 要求 |
| --- | --- | --- |
| 开始任何开发工作前 | [PRODUCT.md](PRODUCT.md) | 必读，确认用户需求和产品边界 |
| 新增、修改或评审界面、布局、样式、交互、动效或无障碍行为前 | [DESIGN.md](DESIGN.md) 和其中的 [Apple 官方设计规范](DESIGN.md#apple-官方设计规范) | 必读，遵守适用的 Apple 人机界面指南（HIG），核对内容与操作层级、可读性、转场和无障碍要求 |
| 设计、实现、修复或评审液态玻璃时 | `$liquid-glass` 的 `SKILL.md` 和[项目接入说明](DESIGN.md#液态玻璃) | 液态玻璃只使用 `$liquid-glass`。组件选型、组合、材质、尺寸与动效均按该技能执行，不混用其他设计技能或旧版玻璃方案 |
| 修复 Bug、重构或修改数据库前 | [MEMORY.md](MEMORY.md) | 必读，核对历史决策、已知问题和数据兼容性 |
| 开发新功能或执行验收前 | [PLAN.md](PLAN.md) | 必读，核对功能范围、回归场景和验收标准 |
| 需要了解现有功能或核对操作步骤时 | [README.md](README.md) | 按需读取相关章节 |
| 涉及应用图标资源时 | [图标索引](design/vaultra-icon/tmp/README.md) | 按需查阅资源位置和生成记录 |

从当前会话的技能目录读取 `$liquid-glass`，默认位置为 `~/.codex/skills/liquid-glass/SKILL.md`。组件示例和参数见技能内的 `references/components.md`，涉及整屏布局或多控件组合时先读 `references/layout.md`。已有实现与技能不一致时，后续液态玻璃设计以技能为准。

评审时按 Apple 官方指导检查界面层级和交互，按 `$liquid-glass` 检查玻璃组件。避免玻璃叠玻璃。阅读面板、滚动边缘和系统偏好的 Windows 适配以根目录的 `DESIGN.md` 为准。遇到未覆盖的场景，查阅对应的 [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/)，区分官方建议和本项目的实现选择。

`design/graphite-glass/` 是历史存档，其中的 Glisse 方案和旧材质参数已停用。通用设计规则变更时，同步更新根目录规范和受影响的[界面验收场景](PLAN.md#石墨雾银界面验收)。

## 按任务定位代码

| 任务 | 入口 |
| --- | --- |
| 应用启动、窗口生命周期、命令注册 | [main.tsx](src/main.tsx)、[App.tsx](src/App.tsx)、[lib.rs](src-tauri/src/lib.rs) |
| 业务组件、状态和平台事件 | [components/app](src/components/app/)、[hooks](src/hooks/) |
| 配色、排版、布局和公共控件 | [globals.css](src/styles/globals.css)、[分区样式](src/styles/)、[components/ui](src/components/ui/) |
| 液态玻璃组件与应用接入 | [官方源码](src/components/liquid-glass/)按技能原样保留。应用接入见 [应用入口](src/main.tsx)、[LensControls.tsx](src/components/ui/LensControls.tsx) 和[公共控件](src/components/ui/) |
| 页面动效与系统偏好 | [motion.ts](src/lib/motion.ts)、[use-motion-mode.ts](src/hooks/use-motion-mode.ts) |
| IPC、类型、筛选、任务选择 | [api.ts](src/lib/api.ts)、[types.ts](src/lib/types.ts)、[filters.ts](src/lib/filters.ts)、[jobs.ts](src/lib/jobs.ts) |
| Tauri 命令和权限 | [commands](src-tauri/src/commands/)、[capabilities](src-tauri/capabilities/)、[tauri.conf.json](src-tauri/tauri.conf.json) |
| 目录遍历、番号、分段、每库规则 | [scanner.rs](src-tauri/src/scanner.rs)、[rules.rs](src-tauri/src/scanner/rules.rs) |
| SQLite 连接、迁移、导入、查询、维护和备份 | [store.rs](src-tauri/src/store.rs)、[store](src-tauri/src/store/)、[migrations](src-tauri/src/store/migrations/) |
| 来源解析、请求、缓存和任务进度 | [scraper](src-tauri/src/scraper/)、[scraping.rs](src-tauri/src/commands/scraping.rs)、[store/jobs.rs](src-tauri/src/store/jobs.rs) |
| 封面读写、校验和播放 | [artwork.rs](src-tauri/src/artwork.rs)、[media.rs](src-tauri/src/media.rs)、[covers.rs](src-tauri/src/commands/covers.rs)、[player.rs](src-tauri/src/player.rs) |

## 数据与权限

- 视频和媒体目录只读。禁止移动、改名、删除、改写、转码或生成附属文件。播放交给系统播放器，不写播放状态。
- 应用数据默认放在 `<exe 所在目录>\data`。`VAULTRA_DATA_DIR` 只用于开发或显式指定的便携目录。测试使用临时目录和合成数据，避免接触使用者的资料库。
- `movies.id` 标识作品，番号可重复。`files.library_id` 决定文件归属。匹配、重新定位、播放、删除和默认文件选择都要校验库范围。跨库共享作品后，元数据和封面共用，默认文件按库保存。
- 扫描保留手工匹配、忽略状态、库外链接、失联记录和用户选择的版本。仅在同目录、同番号、分段明确且段号不冲突时自动合并。不同库不能占用同一路径或互相嵌套的根目录。
- 批量操作只作用于当前结果中仍选中的作品。删除、恢复和覆盖前确认作用范围。删除影片时在事务内移除当前库的引用，最后一个引用消失后再清理作品资料。提交后才清理无引用的应用封面。
- 保持 `assetProtocol` 的范围为 `$EXE/data/covers/**`。原图加载失败时，`read_cover_data_url` 只读取经校验且位于应用封面目录内的文件。原生选择器使用 `dialog:allow-open`，打开位置和封面由 Rust 校验后调用系统程序。
- 新封面先校验大小、格式和解码，再写入唯一文件并提交数据库引用。使用 `covers/…` 相对键。失败时保留旧图，不能按番号直接覆盖文件。手动保护的字段和封面在强制刮削时仍受保护。
- 数据库结构有变化时增加显式迁移，在临时文件库验证升级成功和失败回滚。保留旧库及其 WAL、SHM 文件。遵守 `vaultra.lock` 目录锁和备份恢复的进程内独占访问。不得以删除数据库解决版本不兼容问题。

## 代码和接口

- 新建 TypeScript 组件文件采用 PascalCase。Rust 模块、函数和数据库列使用 snake_case。提交前执行 `cargo fmt --all`。
- 只在 `src/lib/api.ts` 构造 Tauri 调用参数。Rust 的 `library_id` 在前端写成 `libraryId`。变更命令时同步注册、类型、演示实现和 [IPC 测试](src/lib/api.test.ts)，尤其要检查遗漏时会默认为空的可选参数。
- 扫描、图片解码、备份等阻塞工作放到后台线程。切库时按库标识区分结果，修改共享作品后使相关缓存失效。演示数据只用于开发。
- 站点请求集中在 Rust 的 `scraper/`。每个来源单独维护，网络和纯解析分开。每次使用一个手选来源，核对返回番号和候选链接归属。禁止自动换站或自动选择多个候选中的第一项。
- 批量刮削逐条保存结果。歧义交给用户处理，访问受限时停止。只复用同一来源已确认的链接。临时网络失败最多自动重试一次。继续和重试的目标选择见 `src/lib/jobs.ts`。
- JavLibrary 验证由 [verification.rs](src-tauri/src/commands/verification.rs) 管理。保留真实浏览器验证和请求校验，区分需要验证与未找到。凭证只在后端处理，不收集登录 Cookie。重置时等待 [WebView2 清理完成](src-tauri/src/webview_data.rs)。
- [日志](src-tauri/src/logger.rs)记录启动、导入、刮削、封面、故障和必要的路径、计数与状态。前端异常经 `log_frontend` 上报。禁止记录抓取到的片名、演员、文件内容、凭证或含密码的代理地址。

## 本地开发

已验证的环境为 Windows、Node.js 24 和 npm、Rust MSVC 工具链、Windows C++ 构建工具及 WebView2。桌面升级测试用到 Node.js 内置的 `node:sqlite`。从仓库根目录执行 `npm ci` 安装锁定的依赖。

| 命令 | 用途 |
| --- | --- |
| `npm run dev -- --mode demo` | 浏览器演示，使用合成数据，无需创建环境文件 |
| `npm run tauri dev` | 完整桌面开发，自动启动 Vite |
| `npm run dev` | 仅启动普通前端，原生命令需要 Tauri 环境 |
| `npm run build` | TypeScript 检查和前端生产构建 |
| `npm run tauri build -- --debug --no-bundle` | 生成调试版程序 |

三种开发启动方式默认使用同一端口，一次选择一种。`npm run test:ui` 自行管理独立的演示服务。

## 测试和便携版交付

在仓库根目录运行以下 PowerShell 命令。各阶段成功后再继续。

```powershell
& {
    npm run check
    if ($LASTEXITCODE -ne 0) { throw '前端检查失败' }
    npm run test:ui
    if ($LASTEXITCODE -ne 0) { throw '浏览器测试失败' }
    Push-Location -LiteralPath src-tauri -ErrorAction Stop
    try {
        cargo fmt --all -- --check
        if ($LASTEXITCODE -ne 0) { throw 'Rust 格式检查失败' }
        cargo test --locked
        if ($LASTEXITCODE -ne 0) { throw 'Rust 测试失败' }
        cargo clippy --locked --all-targets -- -D warnings
        if ($LASTEXITCODE -ne 0) { throw 'Clippy 检查失败' }
    } finally {
        Pop-Location
    }
}
```

- `npm run check` 执行 Vitest 和前端生产构建。浏览器测试优先使用已安装的 Chrome。如需 Edge，先设置 `$env:VAULTRA_BROWSER = "msedge"`，也可使用 `npx playwright install chromium` 安装测试浏览器。
- Rust 测试与模块放在一起，使用手写样本和临时库。网络检查默认跳过。需要验证外站时在 `src-tauri` 内运行 `cargo test --locked --lib live_ -- --ignored --nocapture --test-threads=1`。仅输出计数、尺寸和布尔值，禁止提交真实页面、标题、演员或凭证。
- 每轮交付使用发布版 exe。`npm run test:portable` 启动程序副本，使用独立数据目录、临时 WebView2 配置和回环测试站点。仅测试进程开启本机调试端口。确认测试通过后再复制。

```powershell
& {
    npm run tauri build -- --no-bundle
    if ($LASTEXITCODE -ne 0) { throw '发布构建失败' }
    npm run test:portable
    if ($LASTEXITCODE -ne 0) { throw '便携版测试失败' }
    New-Item -ItemType Directory -Force dist-portable -ErrorAction Stop | Out-Null
    Copy-Item -LiteralPath src-tauri/target/release/vaultra.exe -Destination dist-portable/Vaultra.exe -Force
}
```

交付物只有 `dist-portable\Vaultra.exe`。不附安装包、压缩包、说明文件或 `data\`。保留用户已有的数据目录。版本号在 `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json` 和相关锁文件中保持一致。

## 提交与评审

按单一逻辑变更组织提交，使用简短祈使句，例如 `fix(store): preserve file ownership on rescan`。关联对应计划或问题，说明验证结果。涉及 SQLite 或 IPC 时说明兼容性和失败处理，界面变动附截图或短录屏。

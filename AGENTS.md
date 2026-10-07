# Repository Guidelines

Vaultra is a local-first Tauri 2 desktop app for managing and playing a video
library without modifying media files. The frontend is React + TypeScript; the
backend is Rust.

## Project Structure & Module Organization

- `src/` — React UI, styling, and Vite entrypoint.
- `src-tauri/` — Rust backend, Tauri config, icons, and Cargo metadata.
- `src-tauri/src/lib.rs` — Tauri command registration.
- `src-tauri/src/scanner.rs` — directory scanning and video-code parsing.
- `src-tauri/src/store.rs` — SQLite schema, migrations, and data access. The
  current schema is the v1 baseline; pre-baseline databases are not supported.
  Every future structural change adds an explicit migration and bumps the
  version.
- `src-tauri/src/media.rs` — `ffprobe` probing and parsing.
- `src-tauri/src/player.rs` — system-player launching (it writes no state).
- `src-tauri/src/*.rs` — Rust unit tests live alongside their modules.

Frontend layout after the 2026-09 cover-wall rebuild:

- `src/App.tsx` — app shell: sidebar, library toolbar, cover wall/list, detail sheet, dialogs.
- `src/components/ui/` — shadcn/ui generated components (`button`, `dialog`, `sheet`, `slider`, …). Regenerate with the shadcn CLI instead of hand-editing.
- `src/components/app/` — product components (sidebar, header, wall, card, list, detail sheet, cover slots, stats, empty states).
- `src/hooks/` — data and platform hooks (`use-libraries`, `use-movies`, `use-ui-settings`, `use-scan-progress`, `use-drag-drop`, `use-element-height`).
- `src/lib/` — Tauri command wrappers (`api.ts`), cover path rules (`covers.ts`), formatting, native pickers, and dev-only demo data (`mock.ts`).
- `src/styles/globals.css` — the single source of design tokens and shared surface utilities.

## Build, Test, and Development Commands

- `npm install` — install frontend dependencies.
- `npm run dev` — start the Vite frontend only.
- `npm run dev -- --mode demo` — frontend with the dev-only demo dataset (browser-checkable cover wall, no Tauri runtime needed).
- `npm run tauri dev` — start the full desktop app in development mode.
- `npm run build` — type-check and build the frontend into `dist/`.
- `cd src-tauri && cargo test` — run Rust unit tests.
- `npm run tauri build` — create a production desktop build.
- `npm run tauri build -- --debug --no-bundle` — create a debug exe without an installer.
- **Every finished round ships a portable exe for real-machine testing**: build
  with `npm run tauri build -- --no-bundle` and copy
  `src-tauri/target/release/vaultra.exe` to `dist-portable\Vaultra.exe`. The exe is
  the only artefact.

## Coding Style & Naming Conventions

- Format Rust with `cargo fmt --all` before committing.
- Keep TypeScript components in `src/` with PascalCase file names.
- Use snake_case for Rust modules, functions, and database columns.
- Keep Tauri command arguments consistent with their Rust parameter names.
- Do not write to media directories; application data belongs under `<exe dir>\data`.
- Use `VAULTRA_DATA_DIR` only as a development or portable override.

## UI Design Guidelines

Vaultra is a Windows desktop media library, so design it as **Operate-first**:
scanability, consistency, and native Windows expectations outrank decorative
expression. The visual direction is a dark, cinematic, tonal interface built
from fully opaque surface steps.

Recommended dials:

- `DESIGN_VARIANCE: 6`
- `MOTION_INTENSITY: 4`
- `VISUAL_DENSITY: 5`

### Design-skill triggers

Choose design skills by the kind of change, not by the directory being edited.

1. **design-taste-frontend** — `C:\Users\Jiawei Lee\.codex\skills\taste-skill\SKILL.md`
   Read before creating a screen or major UI surface, redesigning an existing
   surface, or changing layout, visual hierarchy, typography, color, imagery, or
   motion. Pick the design direction before writing markup; on redesigns audit
   the incumbent UI first instead of repainting it.
2. **impeccable** — `C:\Users\Jiawei Lee\.codex\skills\impeccable\SKILL.md`
   Read before any user-visible UI, interaction, responsive, or accessibility
   change, including fixes to hover, focus-visible, disabled, loading, empty, or
   error states and changes to spacing or contrast. Operate-mode craft floor:
   hierarchy, spacing rhythm, states, contrast, motion budget, and the anti-slop
   bans. Run its checks as one batched pass, not a polish loop.

When both skills apply, read `design-taste-frontend` first, then `impeccable`.

Do not load either design skill for Rust-only, parser, storage, scraper, logger,
or build-configuration work, or for frontend data, state, caching, and IPC bug
fixes that do not change visible output or interaction. For cross-layer bugs,
inspect the code first and load a design skill only when editing a UI layer that
matches a trigger above.

**shadcn/ui work:** When using or designing anything related to shadcn/ui, also
read and follow [$shadcn](<C:\Users\Jiawei Lee\.codex\skills\shadcn\SKILL.md>)
before editing. Follow its project-context, component-docs, existing-component,
built-in-variant, semantic-token, and verification workflow instead of guessing.

Read each `SKILL.md` in full before editing, and keep the rules below consistent
with what they prescribe. Skills never override product requirements in this
file; when they disagree, the product requirements win and the conflict gets a
line in `MEMORY.md`.

### Stack conventions

- Tailwind CSS v4 via `@tailwindcss/vite`; tokens live in `src/styles/globals.css` (`@theme inline` maps them to utilities).
- shadcn/ui (Radix) owns interactive primitives. One design system per project: do not add a second component library.
- Icons: `lucide-react` only, `strokeWidth` 1.5, never hand-rolled SVG paths or emoji.
- Dark theme only. Cool neutral surfaces with a single ice-blue accent (`--primary: #5fc0dd`); `--brand-soft` for selected surfaces.
- Radius scale: controls 8px (`rounded-md`), panels 12px (`rounded-lg`), overlays 16px.

### Product UI Requirements

- Keep the app in landscape HD proportions: default `1440x900`, minimum
  `960x540`.
- Remember the window size and pin the position: the window is created hidden
  (`visible: false` in `tauri.conf.json`, dark `backgroundColor`), the saved
  logical size from the `settings` table is applied in `setup`, the window is
  centred on its monitor with `window.center()`, and it stays hidden until the
  frontend has loaded the stored settings, library list, selected library's
  initial movie list and database status. React reveals it through
  `show_main_window`; Rust keeps a 5-second fallback show. No resize flicker, no
  white flash and no random spot. Windows otherwise cascades a window that is
  created hidden and shown later, which reads as a random position on every
  launch.
  The size is written on close from the `CloseRequested` event and is clamped to the
  monitor it reopens on. Window coordinates are never persisted.
- No favourite, rating or watched state: playing a movie must not change any
  data and the wall shows no 已看 badge.
- Use the left sidebar only for creating, ordering, renaming, deleting and
  switching libraries, plus the global settings entry at its bottom. The custom
  title bar owns the wordmark `Vaultra`, the version from `package.json`
  (injected as `__APP_VERSION__`) and the minimize / maximize / close controls;
  do not reintroduce a sidebar brand block, logo tile, tagline or subtitle.
- Library reordering must use pointer capture, not HTML `draggable`. In
  WebView2/Tauri, an internal HTML drag can enter the native file-drop channel
  and trigger the full-window "add video files" overlay instead of reordering.
  Keep pointer sorting state local to `app-sidebar.tsx` and keep
  `Alt + ArrowUp/ArrowDown` as the keyboard equivalent. The lifted row must stay
  opaque, keep the same 12px radius, and use a subtle inset accent edge. Do not
  scale it or add a black outer shadow. On drop, settle the lifted row from its
  pointer position into the final preview slot before committing the real order,
  then disable row transform transitions for the commit frame so DOM movement
  and transform cleanup cannot visually stack into a second jump.
- Show an immersive title and search area when a library is selected.
- Provide three library-ingest actions in the main library view: scan folder,
  drag and drop video files, and add a video file path manually.
- The main view is a cover wall. Each movie can store two covers: portrait
  (147x200) and landscape (800x535). The wall switches between those ratios and
  lets the user choose the number of covers per row. Card widths fill the
  available content width; portrait supports 2-10 target columns and landscape
  supports 2-10 as a stored preference, with the effective range clamped by the
  current window width. Both the ratio and each column preference are
  remembered.
- A missing cover shows the shared placeholder tile. Never substitute the other
  ratio at render time, never fabricate covers or metadata, and never generate a
  cover from the video file: the only cover sources are scraping and manual
  upload. JavBus publishes the portrait jacket as `pics/thumb/<hash>.jpg` next
  to the wide `pics/cover/<hash>_b.jpg`, so both slots come from the site as-is.
- Cover surfaces load through a two-step chain: the original file, then an
  inline data URL from `read_cover_data_url`. Log which step was needed; never
  let a cover silently disappear.
- Presentation of the three ingest actions: a `扫描文件夹` primary button, a
  `添加视频` menu (choose files / manual path), and a full-window drop overlay
  while dragging.
- Movie detail opens as a right-side `Sheet` so the wall keeps its scroll
  position. Metadata reads in this order: 番号、标题、演员、导演、制作商、发行商、
  系列、类别、发行日期、时长; empty fields are hidden, every field is editable,
  and there is no personal rating. Cover slots offer upload/replace/remove only.
- The wall filters by 全部 / 系列 / 制作商 / 发行商 / 演员; ingest stays a
  `扫描文件夹` primary button plus an `添加视频` menu and the drag overlay.
- Global settings live in a `Dialog` opened from the sidebar. Each scrape source
  is its own module (radio to activate it, its own domain field, its own hint) so
  the two sites can diverge later; proxy, cache/delay/timeout and the log folder
  live below them. The scrape menu offers only the two scrape actions.
- The JavLibrary module also carries the browser-check entry: a credential line
  (`未验证` / `已验证 · MM-DD HH:mm`) and a state-aware action button (`验证` when
  unverified, `重置并验证` when verified). The verified action must reset the
  scrape state before opening the browser check. When a scrape fails because the
  source demands a browser check, the failure toast must offer that window
  (action `去验证`) instead of only printing the error - a blocked request is
  not the user's mistake and cannot be retried into working. That toast action
  follows the same state rule: an unverified state opens verification directly,
  while a verified state resets first and then opens verification.
- When one code matches several works (JavBus reuses codes), the scrape stops and
  opens a candidate `Dialog`; never auto-pick the first hit.
- Right-clicking a cover or a list row opens the movie context menu: 播放 /
  刮削信息 / 修改信息 / 打开位置 / 查看封面（竖版・横版子菜单，缺图时该项禁用）/
  删除. 删除 is the only destructive entry and uses the destructive variant.
- The menu belongs to movies only: `main.tsx` prevents the webview's default
  context menu everywhere except inputs/textareas, and batch-select mode renders
  cards and rows without their menu.
- Deleting a movie removes the library row, the scraped metadata (tags, cast,
  files rows) and its cover files in `data/covers`; it must never touch the video
  file, and it always asks for confirmation first in a `Dialog` whose confirm
  button is destructive.
- Batch select: the `批量选择` toolbar toggle turns card clicks into selection
  (checkbox + primary ring) and reveals a selection bar with 已选 N /
  全选当前结果 / 清空选择 / 刮削信息 / 删除; `Esc` leaves the mode.
- Keep at least 12px between the toolbar's bottom edge and the first row of the
  wall, and keep the toolbar on its own opaque surface step (`--surface-toolbar`)
  so scrolling cover art never reads as if it overlaps the controls.
- Tag the complete movie list with its library id. Switching libraries must
  render that library's loading state immediately instead of showing the old
  library's covers for a frame, and content headers/cards/rows must not use
  entrance fade animations that turn a switch into a flash.
- Prefetch the target library on sidebar hover/focus and cache the result. If a
  switch is requested before the cache is ready, keep the current library
  rendered, show a small spinner on the target sidebar row, and change
  `selectedId` only after the new list has loaded. Never replace the whole
  right-hand collection area with a loading page.
- List-view virtual row height follows the selected cover display height.
  Enlarging portrait or landscape covers must add row height instead of letting
  labels overlap the next movie.
- Cover-wall row height follows the computed card width. The virtualizer must
  remeasure when either the effective column count or the row height changes,
  otherwise resizing the window without changing columns leaves stale row
  offsets and the cards overlap.

### Visual Language

- Default to a dark neutral base with **one restrained accent**. Do not use
  AI-purple gradients, neon glow buttons, gradient text, or scattered accent colors.
- The native Windows title bar is disabled. Keep the custom title bar draggable,
  retain normal resizing, and provide working minimize, maximize/restore and
  close controls.
- Never trade readability for translucency: content cards and dense reading
  surfaces stay solid or nearly opaque, and text must meet WCAG AA whatever sits
  behind it (including covers and photos).
- The window is opaque. `tauri.conf.json` leaves `transparent` off and keeps an
  opaque `backgroundColor`, so the native frame already paints the app colour
  before the frontend mounts and the first frame cannot flash. `.app-foundation`
  is the solid window field; the rail, title bar and toolbar are the opaque
  surface steps `.shell-nav` and `.shell-toolbar`. Do not reintroduce window
  transparency, Mica/Acrylic, or `backdrop-filter` blur anywhere in the shell.

### Layout & Composition

- Build the movie wall with CSS Grid and virtualization for large libraries.
- Use one corner-radius scale and one spacing rhythm; avoid mixed card shapes.
- Prefer spacing and divider lines over nested cards.
- Use `min-h-[100dvh]`, not `h-screen`, for full-height surfaces.
- Design every state: loading skeletons, useful empty states, inline errors, and
  keyboard-visible focus.

### Typography & Icons

- Use native Windows UI font conventions for controls; add a distinct display
  face only when it supports the media-library hierarchy.
- Keep body measure readable, headings clearly weighted, and button labels on
  one line.
- Use one consistent icon family and stroke width. Do not replace icons with
  emoji or hand-drawn Unicode glyphs.

### Motion & Accessibility

- Use motion only to explain state, hierarchy, or feedback, not as decoration.
- Respect `prefers-reduced-motion`.
- Keep standard Windows window behavior, shortcuts, dialogs, snap/resize and
  context menus; the custom title bar only replaces the decorations.
- Verify text and controls meet WCAG AA contrast on solid surfaces and over
  cover art.

## Testing Guidelines

- Rust unit tests use `#[cfg(test)]` modules beside the code under test.
- Test parsing, storage, and pure logic without requiring real media files.
- Run `cargo test` from `src-tauri/`; all tests must pass.
- Add frontend build verification with `npm run build` for UI changes.

## Commit & Pull Request Guidelines

- Use short, imperative commit subjects such as `feat(scanner): add FC2 code parsing`.
- Reference the plan or issue when the change implements a milestone.
- Keep commits focused on one logical change.
- For UI changes, include a screenshot or short recording in the pull request.
- Describe testing performed, especially when changing SQLite or Tauri commands.

## Security & Configuration Tips

- Treat video files as read-only. Never move, rename, or rewrite them.
- Use `@tauri-apps/plugin-dialog` for native folder/file pickers and keep only
  `dialog:allow-open` granted unless another dialog command is actually used.
- Cover images are loaded through Tauri's asset protocol; keep its scope limited
  to `$EXE/data/covers/**` and do not broaden it to arbitrary paths.
- Prefer bundled SQLite and local storage over external services.
- Keep remote-scraper work in Rust, not the webview, once metadata scraping is added.

## Metadata Scraping (M2)

- Network access lives in `src-tauri/src/scraper/` only. One file per source (`javbus.rs`, `javlibrary.rs`): keep pure parsing functions (`parse_detail`, `parse_search`) separate from the fetch function so a markup change is a one-file fix.
- Unit tests use **synthetic fixtures** written by hand. Never commit a scraped page or scraped titles/cast into the repo; live checks stay behind `#[ignore = "network: ..."]` and print counts/booleans only.
- Live checks: `cargo test --lib live_ -- --ignored --nocapture` (javbus must pass; javlibrary reports its blocking status).
- Providers return `ScrapedMovie` with `cover_url_portrait` / `cover_url_landscape`; `pipeline.rs` owns source selection, caching, cover download and persistence. There is exactly one configured source per attempt - no automatic fallback. Storage policy is **fill empty fields only** unless `force` is set, because hand-edited metadata outranks a source. The movie code is never rewritten by scraping.
- JavBus search must send the `existmag=all` cookie: the site hides works without a magnet link by default, which is why a code like `ANX-001` looks "not found". Search cards carry the code in `<date>` elements and the portrait thumb in `img[src]`; parse those instead of scanning free text.
- A code can map to several works (JavBus suffixes the URL, e.g. `ANX-001_2012-01-01`). Providers return `ScrapeError::ambiguous` with candidate `SearchHit`s, the command hands them to the UI, and the user picks; only then is the detail URL fetched (`fetch_detail_url`). Batch scraping cannot ask, so it reports those rows as failures.
- Covers are downloaded into `data/covers/<code>_<kind>.<ext>` (hotlink-protected sources need a `Referer` header). Media folders stay untouched.
- Removing or replacing a cover deletes the previous cover file from `data/covers` (`remove_cover_files`); paths are canonicalised and checked against the covers folder first.
- `reqwest` uses the OS proxy by default (`system-proxy` feature) and additionally honours the `scrape_proxy` setting; scraping settings live in the `settings` table (`scrape_source`, `scrape_base_*`, `scrape_proxy`, `scrape_cache_days`, `scrape_delay_ms`, `scrape_timeout_secs`).
- **JavLibrary is behind a Cloudflare managed challenge.** A scripted request is
  answered with `HTTP 403` + `cf-mitigated: challenge` and a `Just a moment` page
  no matter which headers it sends (verified 2026-09-13: six header variants,
  HTTP/1.1 and HTTP/2). Do not try to defeat it by spoofing headers, and do not
  report it as `not_found`: `http::FetchError` carries the status, and
  `javlibrary::page_error` maps 403/429 to `ScrapeError::challenge`, which sets
  `needs_verification` on the failure the frontend receives.
- The way through is the real browser the app already ships:
  `open_scrape_verification(source)` opens a `WebviewWindow` (label
  `scrape-verify`) on the site, a watcher polls `cookies_for_url`, keeps the
  `cf_*`/`__cf*` entries (never login cookies), stores them as
  `scrape_cookie_javlibrary` (+ `…_at`), and then **proves** the cookie with one
  real request before emitting `scrape-verification` = `ok`. A rejected cookie is
  cleared again (`store::clear_scrape_cookie`) so the UI never claims to be
  verified when it is not. The window pins `BROWSER_USER_AGENT` because
  `cf_clearance` is bound to the user agent and the IP that earned it.
- The watcher only accepts a cookie jar that actually contains `cf_clearance`
  (`has_clearance_token`): Cloudflare writes `__cf_bm` and transient `cf_chl_*`
  entries while the challenge is still running, and an earlier build that
  probed on any `cf_*` cookie reported `未通过` on the first attempt and only
  succeeded the second time. The probe also re-reads the jar and retries three
  times (1.5s apart) before the run counts as a failure.
- `verification_url(base, stamp)` appends `?vaultra_verify=<unix seconds>` so the
  check window can never be answered from the WebView2 HTML cache. A cached page
  renders without a network round-trip, so no challenge appears and no cookie can
  be captured - that is exactly the "the window still shows the old page" report
  from 2026-09-13. The site ignores the parameter.
- `reset_scrape_state()` is the one-shot recovery for everything that can make a
  source look handled: it clears the stored credential, every `scrape_cache` row
  and the webview browsing data (`WebviewWindow::clear_all_browsing_data`, i.e.
  WebView2's `ClearBrowsingDataAll` = cookies **and** HTML cache), closes a
  mid-check window and returns `ScrapeResetSummary` so the UI can report what was
  removed. It never touches movies, covers or video files. UI entry: settings →
  重置刮削状态 → confirmation `Dialog` (`reset-scrape-dialog.tsx`), because a
  reset silently emptying caches would be surprising.
- Cover URLs: JavBus uses `pics/thumb/<hash>.jpg` + `pics/cover/<hash>_b.jpg`;
  JavLibrary serves DMM jackets where `…ps.jpg` is 147x200 (portrait) and
  `…pl.jpg` is 800x535 (landscape), so one linked file yields both slots
  (`dmm_cover_pair`). Neither path may be cropped or re-derived from the video.
- Resolve relative links against **the page URL**, not the bare origin:
  JavLibrary cards link `./javxxxx.html` from `/cn/`, so origin-based resolution
  silently produces a 404 path. `absolute_url` walks `./` and `../`; the legacy
  `/cn/?v=jav<id>` shape only survives as a fallback selector.
- "Missing metadata" batches target movies that were never scraped, failed, or still lack a title/cover, so one run can repair an incomplete library.
- `scrape_movies(movie_ids, force)` scrapes an explicit selection for batch mode and shares the batch loop (`run_scrape_batch`) with `scrape_library`; ambiguous codes are reported as failures there because a batch cannot ask.
- `actors` has no UNIQUE constraint on `name`, so upserts there use `INSERT ... SELECT ... WHERE NOT EXISTS`, not `ON CONFLICT`.

## Library Actions

- `open_movie_location(movie_id)` reveals the primary file in the system file browser, `open_cover_file(movie_id, kind)` opens the stored cover with the system image viewer. Both use the `tauri-plugin-opener` Rust API (`app.opener()`), which is not subject to the webview ACL - do not add `opener:allow-open-path` permissions for them.
- `delete_movies(movie_ids)` is the only destructive library command: it deletes rows (`store::delete_movie` cascades to tags/cast/files) and the cover files, logs what it removed, and never deletes media. Keep the confirmation dialog in front of it.

## Logging & Portable Builds

- **Tauri v2 command arguments are camelCase on the JS side.** `ArgumentCase::Camel` is the macro default, so a Rust parameter named `library_id` must be sent as `{ libraryId }`. Sending `library_id` fails at the IPC layer with `invalid args ... missing required key libraryId`, the Rust command body never runs, and nothing is written to the log. `src/lib/api.ts` is the only place allowed to build argument objects - keep it camelCase while Rust parameters stay snake_case. `Option<T>` parameters silently accept a missing key, so a wrong name can hide for a long time.
- `src-tauri/src/logger.rs` appends to `<data dir>/logs/vaultra.log` (local timestamps, 4MB rotation to `vaultra.log.1`). Log start-up context, scans, imports, scrapes, cover work, and errors. Never log scraped titles/cast or file contents - paths, counts, statuses and error text only.
- Frontend errors are forwarded through the `log_frontend` command from the window error handlers in `main.tsx`; there is no webview console in a packaged build.
- Users open the log from the sidebar 设置 dialog → 打开日志文件夹 (`open_log_folder`).
- **Portable build (no installer) - the default end of every round:** `npm run tauri build -- --no-bundle` → `src-tauri/target/release/vaultra.exe`, then copy **only the exe** to `dist-portable\Vaultra.exe` for the user's real-machine test. No zip, no `使用说明.txt`, no bundling of `data\` (the user asked for exe-only delivery on 2026-09-13). `dist-portable/` is gitignored; data lives next to the exe, so the folder stays portable, and `VAULTRA_DATA_DIR` can move the data elsewhere.

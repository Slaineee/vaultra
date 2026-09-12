# Repository Guidelines

Vaultra is a local-first Tauri 2 desktop app for managing and playing a video
library without modifying media files. The frontend is React + TypeScript; the
backend is Rust.

## Project Structure & Module Organization

- `src/` — React UI, styling, and Vite entrypoint.
- `src-tauri/` — Rust backend, Tauri config, icons, and Cargo metadata.
- `src-tauri/src/lib.rs` — Tauri command registration.
- `src-tauri/src/scanner.rs` — directory scanning and video-code parsing.
- `src-tauri/src/store.rs` — SQLite schema, migrations, and data access.
- `src-tauri/src/media.rs` — `ffprobe` probing and parsing.
- `src-tauri/src/player.rs` — system-player launching and watched-state updates.
- `src-tauri/src/*.rs` — Rust unit tests live alongside their modules.

Frontend layout after the 2026-09 cover-wall rebuild:

- `src/App.tsx` — app shell: sidebar, library toolbar, cover wall/list, detail sheet, dialogs.
- `src/components/ui/` — shadcn/ui generated components (`button`, `dialog`, `sheet`, `slider`, …). Regenerate with the shadcn CLI instead of hand-editing.
- `src/components/app/` — product components (sidebar, header, wall, card, list, detail sheet, cover slots, stats, empty states).
- `src/hooks/` — data and platform hooks (`use-libraries`, `use-movies`, `use-ui-settings`, `use-scan-progress`, `use-drag-drop`, `use-element-height`).
- `src/lib/` — Tauri command wrappers (`api.ts`), cover path rules (`covers.ts`), formatting, native pickers, and dev-only demo data (`mock.ts`).
- `src/styles/globals.css` — the single source of design tokens and glass utilities.

## Build, Test, and Development Commands

- `npm install` — install frontend dependencies.
- `npm run dev` — start the Vite frontend only.
- `npm run dev -- --mode demo` — frontend with the dev-only demo dataset (browser-checkable cover wall, no Tauri runtime needed).
- `npm run tauri dev` — start the full desktop app in development mode.
- `npm run build` — type-check and build the frontend into `dist/`.
- `cd src-tauri && cargo test` — run Rust unit tests.
- `npm run tauri build` — create a production desktop build.
- `npm run tauri build -- --debug --no-bundle` — create a debug exe without an installer.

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
expression. The visual direction is a dark, cinematic, glass-layered interface.

Recommended dials:

- `DESIGN_VARIANCE: 6`
- `MOTION_INTENSITY: 4`
- `VISUAL_DENSITY: 5`

### Stack conventions

- Tailwind CSS v4 via `@tailwindcss/vite`; tokens live in `src/styles/globals.css` (`@theme inline` maps them to utilities).
- shadcn/ui (Radix) owns interactive primitives. One design system per project: do not add a second component library.
- Icons: `lucide-react` only, `strokeWidth` 1.5, never hand-rolled SVG paths or emoji.
- Dark theme only. Cool neutral surfaces with a single ice-blue accent (`--primary: #5fc0dd`); `--brand-soft` for selected surfaces.
- Radius scale: controls 8px (`rounded-md`), panels 12px (`rounded-lg`), overlays 16px.

### Product UI Requirements

- Keep the app in landscape HD proportions: default `1280x720`, minimum
  `960x540`.
- Use the left sidebar only for creating and switching between libraries.
- Show an immersive title and search area when a library is selected.
- Provide three library-ingest actions in the main library view: scan folder,
  drag and drop video files, and add a video file path manually.
- The main view is a cover wall. Each movie can store two covers: portrait
  (147x200) and landscape (800x535). The wall switches between those ratios and
  offers four preset sizes per ratio (portrait 130/170/210/260px, landscape
  240/320/420/540px); both the ratio and each size are remembered.
- A missing cover shows the shared placeholder tile. Never substitute the other
  ratio, and never fabricate covers, ratings, or metadata.
- Presentation of the three ingest actions: a `扫描文件夹` primary button, a
  `添加视频` menu (choose files / manual path), and a full-window drop overlay
  while dragging.
- Movie detail opens as a right-side `Sheet` so the wall keeps its scroll
  position; statistics open as a `Dialog`. Both keep the current feature set
  (play via system player, favorite/watched state, metadata editing, file list).

### Visual Language

- Default to a dark neutral base with **one restrained accent**. Do not use
  AI-purple gradients, neon glow buttons, gradient text, or scattered accent colors.
- Treat glass as a specific material, not generic decoration. Use layered blur,
  luminance tint, a 1px inner light rim, a low-contrast border, and a soft
  top-edge highlight.
- Keep native Windows title bar and decorations unless a custom title bar is
  explicitly required.
- Apply glass only to functional surfaces such as navigation, toolbars,
  transient overlays, and media controls. Keep content cards and dense reading
  surfaces solid or nearly opaque.
- Define glass tokens once and reuse them: `--glass-blur`, `--glass-saturate`,
  `--glass-tint`, `--glass-border`, `--glass-rim`, `--glass-radius`,
  `--glass-shadow`, and `--glass-highlight`.
- Provide opaque, high-contrast fallbacks for reduced-transparency, high-contrast,
  remote desktop, or missing `backdrop-filter`.

### Window backdrop (Mica)

- The window is `transparent: true` with native decorations; the system Mica
  backdrop is requested at runtime by the Rust command `enable_window_backdrop`
  (never by a static `windowEffects` array).
- `html`, `body`, and `#root` stay transparent; the `.app-foundation` layer is
  opaque until the frontend confirms Windows 11 **and** the command succeeded,
  then it becomes tinted via `:root[data-system-backdrop="active"]`.
- Do not add `core:window:*` permissions for this. The Rust side is not subject
  to the webview ACL, and the static audit rule TWG203 is a known false positive
  for Rust-side `set_effects` calls.
- Keep the fallback ladder intact: supported Mica → bounded DOM glass → opaque
  tinted surface → Windows system colors in forced-colors mode.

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
- Respect `prefers-reduced-motion` and `prefers-reduced-transparency`.
- Keep standard Windows window chrome, shortcuts, dialogs, snap/resize behavior,
  and context menus.
- Verify text and controls meet WCAG AA contrast on blurred or photographic
  backdrops.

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
- Cover thumbnails are loaded through Tauri's asset protocol; keep its scope
  limited to `$EXE/data/covers/**` and do not broaden it to arbitrary paths.
- Prefer bundled SQLite and local storage over external services.
- Keep remote-scraper work in Rust, not the webview, once metadata scraping is added.

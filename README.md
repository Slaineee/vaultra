# Vaultra

本地优先的 AV 影音资料库桌面应用。Tauri 2 + React 19 + TypeScript + Vite，后端使用 Rust、SQLite（rusqlite）、ffprobe/ffmpeg sidecar。

## 当前进度

- M0 脚手架已建立，并重命名为 Vaultra。
- `src-tauri/src/scanner.rs`：番号解析器与目录扫描。支持 `ABC-123`、`ABC123`、`abc-00123`、`[ABC-123] 标题`、`ABC-123-CD1/CD2`、`FC2-PPV-1234567`、`HEYZO-1234`、`1PONDO-123456` 等格式。
- `src-tauri/src/media.rs`：`ffprobe` 探测封装，返回分辨率、时长、编码、大小等信息。
- `src-tauri/src/store.rs`：SQLite 应用数据库、资料库 CRUD、扫描结果导入、影片列表。schema 覆盖 movies/files/unmatched_files/actors/tags/studios/series/images/scrape_cache/tasks 等表。
- `src-tauri/src/player.rs`：调用系统默认播放器打开影片文件，并自动记录 `watched_at`。
- `src/App.tsx`：Vaultra 技术验证页，含 SQLite 自检、番号解析测试、目录扫描测试、资料库管理、影片列表、播放与收藏。

## 开发命令

```powershell
npm install
npm run tauri dev
```

## 测试

```powershell
cd src-tauri
cargo test
```

## 前端构建

```powershell
npm run build
```

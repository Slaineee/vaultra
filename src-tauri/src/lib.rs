mod logger;
mod media;
mod player;
mod scanner;
mod scraper;
mod store;

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{Emitter, Manager};
use tauri_plugin_opener::OpenerExt;

/// Windows file names cannot contain these characters.
fn sanitize_file_stem(value: &str) -> String {
    let cleaned: String = value
        .chars()
        .map(|character| match character {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            other if other.is_whitespace() => '_',
            other => other,
        })
        .collect();
    if cleaned.is_empty() {
        "cover".to_string()
    } else {
        cleaned
    }
}

/// Windows canonical paths carry a verbatim prefix (`\\?\`) that is useful for
/// the OS but noisy in the library UI. Keep the canonical path for uniqueness
/// checks while storing the friendly form.
fn strip_verbatim_prefix(path: PathBuf) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        let value = path.to_string_lossy();
        if let Some(rest) = value.strip_prefix(r"\\?\UNC\") {
            return PathBuf::from(format!(r"\\{rest}"));
        }
        if let Some(rest) = value.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    path
}

/// Validate and canonicalise a library folder before it reaches SQLite.
///
/// On Windows the filesystem is case-insensitive and accepts trailing
/// separators, so storing the raw input allowed two libraries to point at the
/// same directory. A later scan then moved the existing file rows between them.
fn canonical_library_path(path: &str) -> Result<String, String> {
    let path = path.trim();
    if path.is_empty() {
        return Err("没有收到文件夹路径".to_string());
    }
    let canonical = fs::canonicalize(path).map_err(|error| format!("文件夹不存在：{error}"))?;
    if !canonical.is_dir() {
        return Err(format!("路径不是文件夹：{path}"));
    }
    let normalized = strip_verbatim_prefix(canonical);
    normalized
        .to_str()
        .map(str::to_string)
        .ok_or_else(|| "文件夹路径不是有效文本".to_string())
}

/// `covers/thumbs/<stem>.jpg` mirrors how the frontend resolves thumbnails:
/// the cover file name with its extension replaced by `.jpg`.
fn thumbnail_file_name(cover_path: &str) -> Option<String> {
    let file_name = Path::new(cover_path).file_name()?.to_str()?;
    let stem = file_name
        .rsplit_once('.')
        .map(|(stem, _)| stem)
        .unwrap_or(file_name);
    Some(format!("{stem}.jpg"))
}

/// Every file a cover owns: the cover itself plus its wall thumbnail.
fn cover_files(cover_path: &str) -> Vec<PathBuf> {
    let mut files = vec![PathBuf::from(cover_path)];
    if let (Some(name), Some(directory)) = (
        thumbnail_file_name(cover_path),
        Path::new(cover_path).parent(),
    ) {
        files.push(directory.join("thumbs").join(name));
    }
    files
}

/// Delete a cover and its thumbnail.
///
/// Removal must not leave orphans behind in `data/covers`, but it must also
/// never touch anything outside that folder: every candidate path is resolved
/// and checked against the covers directory first.
fn remove_cover_files(cover_path: &str) -> usize {
    let Ok(data_dir) = store::app_data_dir() else {
        return 0;
    };
    let covers_dir = data_dir.join("covers");
    let Ok(covers_root) = fs::canonicalize(&covers_dir) else {
        return 0;
    };

    let mut removed = 0;
    for file in cover_files(cover_path) {
        let Ok(resolved) = fs::canonicalize(&file) else {
            continue;
        };
        if !resolved.starts_with(&covers_root) {
            logger::warn(&format!(
                "refusing to delete cover outside the covers folder: {}",
                resolved.display()
            ));
            continue;
        }
        if fs::remove_file(&resolved).is_ok() {
            removed += 1;
        }
    }
    removed
}

/// Stored cover path, or None when the slot is empty.
fn stored_cover_path(value: &Option<String>) -> Option<String> {
    value
        .as_deref()
        .map(str::trim)
        .filter(|path| !path.is_empty())
        .map(str::to_string)
}

/// True when the slot points at a file that is not on disk any more.
fn dead_cover_path(value: &Option<String>) -> bool {
    match stored_cover_path(value) {
        Some(path) => !Path::new(&path).exists(),
        None => false,
    }
}

/// A slot needs a download when it is empty or its file disappeared.
fn cover_slot_needs_download(value: &Option<String>) -> bool {
    match stored_cover_path(value) {
        Some(path) => !Path::new(&path).exists(),
        None => true,
    }
}

/// The previous cover file a successful scrape has to delete.
///
/// Only a slot that produced a *different* file may lose its old one: a scrape
/// that found the cover already filled, or that failed to download a
/// replacement, must never delete the file the database still points at.
fn replaced_cover_file<'a>(
    previous: Option<&'a str>,
    produced: Option<&'a str>,
) -> Option<&'a str> {
    match (previous, produced) {
        (Some(previous), Some(produced)) if previous != produced => Some(previous),
        _ => None,
    }
}

/// Proxy setting for the startup log, without the credentials it may carry.
fn masked_proxy(proxy: &str) -> String {
    let trimmed = proxy.trim();
    if trimmed.is_empty() {
        return "system".to_string();
    }
    let Some((scheme, rest)) = trimmed.split_once("://") else {
        return trimmed.to_string();
    };
    match rest.rsplit_once('@') {
        Some((credentials, host)) => {
            let user = credentials.split(':').next().unwrap_or_default();
            if user.is_empty() {
                format!("{scheme}://***@{host}")
            } else {
                format!("{scheme}://{user}:***@{host}")
            }
        }
        None => trimmed.to_string(),
    }
}

/// Minimal base64 encoder: the inline cover fallback needs one data URL and
/// the crate graph stays free of an extra dependency for sixteen lines.
fn base64_encode(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let first = chunk[0] as u32;
        let second = *chunk.get(1).unwrap_or(&0) as u32;
        let third = *chunk.get(2).unwrap_or(&0) as u32;
        let triple = (first << 16) | (second << 8) | third;
        out.push(ALPHABET[(triple >> 18) as usize & 0x3f] as char);
        out.push(ALPHABET[(triple >> 12) as usize & 0x3f] as char);
        out.push(if chunk.len() > 1 {
            ALPHABET[(triple >> 6) as usize & 0x3f] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            ALPHABET[triple as usize & 0x3f] as char
        } else {
            '='
        });
    }
    out
}

fn cover_mime(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        Some("bmp") => "image/bmp",
        _ => "image/jpeg",
    }
}

#[derive(Clone, serde::Serialize)]
struct ScanProgress {
    phase: String,
    current: usize,
    total: usize,
    message: String,
}

#[derive(serde::Serialize)]
struct ScanOutcome {
    #[serde(flatten)]
    stats: store::ImportStats,
    complete: bool,
    skipped_entries: usize,
    pruned_files: usize,
    prune_skipped: bool,
    prune_error: Option<String>,
}

#[derive(Clone, serde::Serialize)]
struct ScrapeProgress {
    phase: String,
    current: usize,
    total: usize,
    code: String,
    message: String,
}

#[derive(serde::Serialize)]
struct ScrapeOutcome {
    movie_id: i64,
    source: String,
    title: Option<String>,
    cover_saved: bool,
    from_cache: bool,
    filled: Vec<String>,
    skipped: Vec<String>,
    tags: usize,
    actors: usize,
    warnings: Vec<String>,
    /// Non-empty when several works share the code: the user picks one.
    candidates: Vec<scraper::SearchHit>,
}

#[derive(Default, serde::Serialize)]
struct ScrapeBatchStats {
    total: usize,
    succeeded: usize,
    failed: usize,
    stopped: bool,
    /// True when a source-level failure stopped the run after the first error.
    aborted: bool,
    errors: Vec<String>,
    /// True when a failure was a source asking for a browser check, so the UI
    /// can offer the verification window instead of just showing an error.
    needs_verification: bool,
}

/// Why a scrape failed, in a shape the frontend can act on.
#[derive(Debug, Clone, serde::Serialize)]
struct ScrapeFailure {
    message: String,
    needs_verification: bool,
}

impl ScrapeFailure {
    fn plain(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            needs_verification: false,
        }
    }
}

impl From<String> for ScrapeFailure {
    fn from(message: String) -> Self {
        Self::plain(message)
    }
}

fn batch_preflight_failure(
    settings: &scraper::pipeline::ScrapeSettings,
    target_count: usize,
) -> Option<ScrapeFailure> {
    if target_count > 0
        && settings.source == scraper::Source::Javlibrary.id()
        && settings.clearance().is_none()
    {
        return Some(ScrapeFailure {
            message: "JavLibrary 尚未验证，请先完成人机验证后再批量刮削".to_string(),
            needs_verification: true,
        });
    }
    None
}

/// JavLibrary sits behind a browser challenge. Once a verified run starts to
/// fail, continuing every remaining movie only repeats the same rejected
/// request. Batch runs therefore stop on the first failure instead of walking
/// the whole library.
fn batch_aborts_after_failure(settings: &scraper::pipeline::ScrapeSettings) -> bool {
    settings.source == scraper::Source::Javlibrary.id()
}

/// Payload of the `scrape-verification` event.
#[derive(Clone, serde::Serialize)]
struct ScrapeVerificationEvent {
    status: String,
    message: String,
}

/// What a scrape-state reset actually removed, so the UI can report it.
#[derive(serde::Serialize)]
struct ScrapeResetSummary {
    credential_cleared: bool,
    cache_rows: usize,
    browsing_data_cleared: bool,
}

#[derive(serde::Serialize)]
struct LibraryDeleteSummary {
    name: String,
    movies_deleted: usize,
    files_deleted: usize,
}

// Only the commands the webview actually calls are registered: any other
// handler is reachable from the renderer and adds attack surface for nothing.
// `scan_directory` and `probe_media_file` in particular returned file-system
// information for an arbitrary path.
#[tauri::command]
fn add_library(name: String, path: String) -> Result<i64, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("影片库名称不能为空".to_string());
    }
    let path = canonical_library_path(&path)?;
    let conn = store::open_app()?;
    let id = store::add_library(&conn, name, &path)?;
    logger::info(&format!("add_library id={id} path={path}"));
    Ok(id)
}

#[tauri::command]
fn list_libraries() -> Result<Vec<store::Library>, String> {
    let conn = store::open_app()?;
    store::list_libraries(&conn)
}

#[tauri::command]
fn rename_library(library_id: i64, name: String) -> Result<(), String> {
    let conn = store::open_app()?;
    store::rename_library(&conn, library_id, &name)?;
    logger::info(&format!("rename_library id={library_id}"));
    Ok(())
}

#[tauri::command]
fn reorder_libraries(library_ids: Vec<i64>) -> Result<(), String> {
    let conn = store::open_app()?;
    store::reorder_libraries(&conn, &library_ids)?;
    logger::info(&format!("reorder_libraries count={}", library_ids.len()));
    Ok(())
}

#[tauri::command]
async fn delete_library(library_id: i64) -> Result<LibraryDeleteSummary, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = store::open_app()?;
        let deleted = store::delete_library(&conn, library_id)?;
        let mut covers_removed = 0usize;
        for cover in &deleted.cover_paths {
            covers_removed += remove_cover_files(cover);
        }
        logger::info(&format!(
            "delete_library id={library_id} name={} movies_deleted={} files_deleted={} covers_removed={covers_removed}",
            deleted.name, deleted.movies_deleted, deleted.files_deleted
        ));
        Ok(LibraryDeleteSummary {
            name: deleted.name,
            movies_deleted: deleted.movies_deleted,
            files_deleted: deleted.files_deleted,
        })
    })
    .await
    .map_err(|error| format!("删除影片库任务异常结束：{error}"))?
}

/// Validate a folder dropped onto the New Library dialog before it is stored.
#[tauri::command]
async fn validate_library_folder(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || canonical_library_path(&path))
        .await
        .map_err(|error| format!("检查文件夹任务异常结束：{error}"))?
}

/// Scanning walks the folder tree, spawns ffprobe for changed files and writes
/// to SQLite, so it runs on the blocking pool: as a synchronous command it would
/// freeze the window for the whole walk.
fn should_prune_missing_files(complete: bool, seen: &HashSet<String>) -> bool {
    complete && !seen.is_empty()
}

fn classify_prune_result(result: Result<usize, String>) -> (usize, bool, Option<String>) {
    match result {
        Ok(removed) => (removed, false, None),
        Err(error) => (0, false, Some(error)),
    }
}

#[tauri::command]
async fn scan_library(app: tauri::AppHandle, library_id: i64) -> Result<ScanOutcome, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || scan_library_blocking(&handle, library_id))
        .await
        .map_err(|error| format!("扫描任务异常结束：{error}"))?
}

fn scan_library_blocking(app: &tauri::AppHandle, library_id: i64) -> Result<ScanOutcome, String> {
    let conn = store::open_app()?;
    let library = store::get_library(&conn, library_id)?;
    logger::info(&format!(
        "scan start library={} ({}) path={}",
        library.name, library.id, library.path
    ));
    let _ = app.emit(
        "scan-progress",
        ScanProgress {
            phase: "scanning".to_string(),
            current: 0,
            total: 0,
            message: "正在扫描".to_string(),
        },
    );
    let report = scanner::scan_directory(&library.path)?;
    let files = report.files;
    let total = files.len();
    let seen: HashSet<String> = files.iter().map(|file| file.path.clone()).collect();
    let _ = app.emit(
        "scan-progress",
        ScanProgress {
            phase: "importing".to_string(),
            current: 0,
            total,
            message: "正在导入".to_string(),
        },
    );
    let stats =
        store::import_scan_with_progress(&conn, library_id, &files, true, |current, total| {
            let _ = app.emit(
                "scan-progress",
                ScanProgress {
                    phase: "importing".to_string(),
                    current,
                    total,
                    message: "正在导入".to_string(),
                },
            );
        })?;

    for reason in &report.skipped_reasons {
        logger::warn(&format!(
            "scan skipped unreadable entry library={library_id} {reason}"
        ));
    }
    if report.skipped_entries > report.skipped_reasons.len() {
        logger::warn(&format!(
            "scan skipped additional unreadable entries library={library_id} count={}",
            report.skipped_entries - report.skipped_reasons.len()
        ));
    }

    // A full walk is the one place that knows which paths disappeared.
    // prune_missing_files only runs after a complete walk with at least one
    // discovered file, so one unreadable directory cannot remove live rows.
    let (pruned_files, prune_skipped, prune_error) =
        if should_prune_missing_files(report.complete, &seen) {
            let result =
                classify_prune_result(store::prune_missing_files(&conn, library_id, &seen));
            if let Some(error) = result.2.as_deref() {
                logger::warn(&format!(
                    "scan could not prune missing files library={library_id}: {error}"
                ));
            } else if result.0 > 0 {
                logger::info(&format!(
                    "scan pruned missing files library={library_id} removed={}",
                    result.0
                ));
            }
            result
        } else {
            let reason = if report.complete {
                "empty result"
            } else {
                "incomplete walk"
            };
            logger::warn(&format!(
                "scan skipped missing-file prune library={library_id} reason={reason}"
            ));
            (0, true, None)
        };

    let final_phase = if report.complete {
        "complete"
    } else {
        "partial"
    };
    let final_message = if report.complete {
        "扫描完成"
    } else {
        "扫描未完整完成"
    };
    let _ = app.emit(
        "scan-progress",
        ScanProgress {
            phase: final_phase.to_string(),
            current: total,
            total,
            message: final_message.to_string(),
        },
    );
    logger::info(&format!(
        "scan done library={library_id} complete={} skipped={} matched={} unmatched={} identified_movies={} movies_created={} files_inserted={} pruned={} prune_skipped={} prune_error={}",
        report.complete,
        report.skipped_entries,
        stats.matched,
        stats.unmatched,
        stats.identified_movies,
        stats.movies_created,
        stats.files_inserted,
        pruned_files,
        prune_skipped,
        prune_error.is_some()
    ));
    Ok(ScanOutcome {
        stats,
        complete: report.complete,
        skipped_entries: report.skipped_entries,
        pruned_files,
        prune_skipped,
        prune_error,
    })
}

#[tauri::command]
async fn add_video_files(
    library_id: i64,
    paths: Vec<String>,
) -> Result<store::ImportStats, String> {
    tauri::async_runtime::spawn_blocking(move || add_video_files_blocking(library_id, &paths))
        .await
        .map_err(|error| format!("添加视频任务异常结束：{error}"))?
}

fn add_video_files_blocking(
    library_id: i64,
    paths: &[String],
) -> Result<store::ImportStats, String> {
    let conn = store::open_app()?;
    logger::info(&format!(
        "add_video_files library={library_id} count={} first={:?}",
        paths.len(),
        paths.first()
    ));
    let files = paths
        .iter()
        .map(|path| scanner::scan_file(path))
        .collect::<Result<Vec<_>, _>>()?;
    let stats = store::import_scan(&conn, library_id, &files, true)?;
    logger::info(&format!(
        "add_video_files done matched={} unmatched={} files_inserted={}",
        stats.matched, stats.unmatched, stats.files_inserted
    ));
    Ok(stats)
}

#[tauri::command]
fn list_movies(
    library_id: Option<i64>,
    search: Option<String>,
) -> Result<Vec<store::MovieSummary>, String> {
    let conn = store::open_app()?;
    store::list_movies(&conn, library_id, search.as_deref())
}

#[tauri::command]
fn get_movie_files(movie_id: i64) -> Result<Vec<store::MovieFile>, String> {
    let conn = store::open_app()?;
    store::get_movie_files(&conn, movie_id)
}

#[tauri::command]
fn get_movie(movie_id: i64) -> Result<store::MovieDetail, String> {
    let conn = store::open_app()?;
    store::get_movie(&conn, movie_id)
}

#[tauri::command]
fn open_movie(app: tauri::AppHandle, movie_id: i64) -> Result<String, String> {
    player::open_movie(&app, movie_id)
}

/// Reveal the movie's primary file in the system file browser.
#[tauri::command]
fn open_movie_location(app: tauri::AppHandle, movie_id: i64) -> Result<String, String> {
    let conn = store::open_app()?;
    let files = store::get_movie_files(&conn, movie_id)?;
    let file = files
        .iter()
        .find(|file| file.is_primary)
        .or_else(|| files.first())
        .ok_or_else(|| "该影片没有已入库的文件".to_string())?;
    if !Path::new(&file.path).exists() {
        return Err(format!("文件不存在：{}", file.path));
    }
    // The stored files.path comes from the database, so it is untrusted: a
    // row edited from outside the app must still point at a video container.
    if !scanner::is_video_path(Path::new(&file.path)) {
        return Err(format!("不是受支持的视频文件：{}", file.path));
    }

    app.opener()
        .reveal_item_in_dir(&file.path)
        .map_err(|error| format!("无法打开文件位置：{error}"))?;
    logger::info(&format!("movie location opened id={movie_id}"));
    Ok(file.path.clone())
}

/// Open one stored cover with the system image viewer (the original file, not
/// the wall thumbnail).
#[tauri::command]
fn open_cover_file(app: tauri::AppHandle, movie_id: i64, kind: String) -> Result<String, String> {
    let conn = store::open_app()?;
    let movie = store::get_movie(&conn, movie_id)?;
    let cover_kind = store::CoverKind::parse(&kind)?;
    let stored = match cover_kind {
        store::CoverKind::Portrait => movie.cover_portrait,
        store::CoverKind::Landscape => movie.cover_landscape,
    };
    let label = match cover_kind {
        store::CoverKind::Portrait => "竖版",
        store::CoverKind::Landscape => "横版",
    };
    let path = stored
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| format!("该影片没有{label}封面"))?;
    if !Path::new(&path).exists() {
        return Err(format!("封面文件不存在：{path}"));
    }
    // open_path hands the file to its default application, so the stored
    // path is resolved and checked against the covers folder first: a tampered
    // database must not turn "view cover" into "run any file".
    let covers_root = fs::canonicalize(store::app_data_dir()?.join("covers"))
        .map_err(|error| error.to_string())?;
    let resolved = fs::canonicalize(&path).map_err(|error| error.to_string())?;
    if !resolved.starts_with(&covers_root) {
        logger::warn(&format!(
            "refusing to open a cover outside the covers folder: {}",
            resolved.display()
        ));
        return Err("封面路径不在 covers 目录内".to_string());
    }

    app.opener()
        .open_path(path.clone(), None::<&str>)
        .map_err(|error| format!("无法打开封面：{error}"))?;
    logger::info(&format!(
        "cover opened kind={} movie={movie_id}",
        cover_kind.suffix()
    ));
    Ok(path)
}

/// Remove movies from the library: database rows, scraped metadata and the
/// cover images in `data/covers`. Video files are never touched.
#[tauri::command]
async fn delete_movies(movie_ids: Vec<i64>) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || delete_movies_blocking(&movie_ids))
        .await
        .map_err(|error| format!("删除影片任务异常结束：{error}"))?
}

fn delete_movies_blocking(movie_ids: &[i64]) -> Result<usize, String> {
    let conn = store::open_app()?;
    let mut deleted = 0usize;
    let mut failures: Vec<String> = Vec::new();

    for movie_id in movie_ids {
        let Ok(movie) = store::get_movie(&conn, *movie_id) else {
            continue;
        };

        // The row goes first and the cover files only after it is gone: an error
        // while deleting can therefore never leave a live movie pointing at
        // images that were already removed from the disk.
        match store::delete_movie(&conn, *movie_id) {
            Ok(Some(code)) => {
                let mut covers_removed = 0usize;
                for cover in [
                    movie.cover_portrait.as_deref(),
                    movie.cover_landscape.as_deref(),
                ]
                .into_iter()
                .flatten()
                {
                    covers_removed += remove_cover_files(cover);
                }
                logger::info(&format!(
                    "movie deleted id={movie_id} code={code} covers_removed={covers_removed}"
                ));
                deleted += 1;
            }
            Ok(None) => {}
            Err(error) => {
                logger::error(&format!("movie delete failed id={movie_id}: {error}"));
                failures.push(format!("{movie_id}: {error}"));
            }
        }
    }

    if !failures.is_empty() {
        return Err(format!(
            "已删除 {deleted} 部，{} 部未删除：{}",
            failures.len(),
            failures.join("；")
        ));
    }
    Ok(deleted)
}

#[tauri::command]
async fn set_movie_cover(
    movie_id: i64,
    kind: String,
    source_path: Option<String>,
) -> Result<Option<String>, String> {
    // Copying the file and rebuilding the wall thumbnail decodes a full image,
    // so this belongs on the blocking pool rather than the main thread.
    tauri::async_runtime::spawn_blocking(move || {
        set_movie_cover_blocking(movie_id, kind, source_path)
    })
    .await
    .map_err(|error| format!("封面写入任务异常结束：{error}"))?
}

fn set_movie_cover_blocking(
    movie_id: i64,
    kind: String,
    source_path: Option<String>,
) -> Result<Option<String>, String> {
    let conn = store::open_app()?;
    let cover_kind = store::CoverKind::parse(&kind)?;
    let movie = store::get_movie(&conn, movie_id)?;
    let previous = match cover_kind {
        store::CoverKind::Portrait => movie.cover_portrait.clone(),
        store::CoverKind::Landscape => movie.cover_landscape.clone(),
    };

    let Some(source) = source_path.filter(|value| !value.trim().is_empty()) else {
        store::set_movie_cover(&conn, movie_id, cover_kind, None)?;
        // Clearing a cover also removes its files so `data/covers` cannot
        // accumulate images no movie points at any more.
        let removed = previous.as_deref().map(remove_cover_files).unwrap_or(0);
        logger::info(&format!(
            "cover cleared kind={} movie={movie_id} files_removed={removed}",
            cover_kind.suffix()
        ));
        return Ok(None);
    };

    let source = Path::new(&source);
    if !source.is_file() {
        return Err(format!("找不到图片文件：{}", source.display()));
    }
    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .filter(|value| matches!(value.as_str(), "jpg" | "jpeg" | "png" | "webp" | "bmp"))
        .ok_or_else(|| "封面只支持 jpg / jpeg / png / webp / bmp 图片".to_string())?;
    // The wall would have to decode this file, so refuse an oversized upload
    // before it is copied into the library.
    media::check_cover_size(source)?;

    let covers_dir = store::app_data_dir()?.join("covers");
    std::fs::create_dir_all(&covers_dir).map_err(|error| error.to_string())?;
    let file_stem = format!(
        "{}_{}",
        sanitize_file_stem(&movie.code),
        cover_kind.suffix()
    );
    let destination = covers_dir.join(format!("{file_stem}.{extension}"));
    std::fs::copy(source, &destination).map_err(|error| format!("复制封面失败：{error}"))?;
    logger::info(&format!(
        "cover uploaded kind={} movie={movie_id} source={}",
        cover_kind.suffix(),
        source.display()
    ));
    let destination_text = destination
        .to_str()
        .ok_or_else(|| "封面输出路径不是有效文本".to_string())?
        .to_string();

    store::set_movie_cover(&conn, movie_id, cover_kind, Some(&destination_text))?;
    if let Some(previous_path) = previous.as_deref() {
        if previous_path != destination_text {
            remove_cover_files(previous_path);
        }
    }

    // The thumbnail is best effort: the full-size cover still shows without it.
    if let Some(thumbs_dir_text) = covers_dir.join("thumbs").to_str() {
        let _ = media::write_thumbnail(
            &destination_text,
            thumbs_dir_text,
            &file_stem,
            cover_kind.thumb_width(),
        );
    }

    Ok(Some(destination_text))
}

/// Serve a cover as an inline data URL.
///
/// The asset protocol is the fast path for the wall; this command is the
/// fallback for the (rare) case where the webview cannot load an asset URL.
/// The path is validated against `data/covers`, so it can never be used to
/// read arbitrary files.
#[tauri::command]
async fn read_cover_data_url(app: tauri::AppHandle, path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || read_cover_data_url_blocking(&app, path))
        .await
        .map_err(|error| format!("读取封面任务异常结束：{error}"))?
}

fn read_cover_data_url_blocking(app: &tauri::AppHandle, path: String) -> Result<String, String> {
    let covers_dir = store::app_data_dir()?.join("covers");
    let covers_root = fs::canonicalize(&covers_dir).map_err(|error| error.to_string())?;
    let resolved = fs::canonicalize(&path).map_err(|error| format!("找不到封面文件：{error}"))?;
    if !resolved.starts_with(&covers_root) {
        return Err("封面路径不在 covers 目录内".to_string());
    }

    let scope_allows = app.asset_protocol_scope().is_allowed(&resolved);
    logger::warn(&format!(
        "cover served inline path={} asset_scope_allowed={scope_allows}",
        resolved.display()
    ));

    let bytes = fs::read(&resolved).map_err(|error| error.to_string())?;
    Ok(format!(
        "data:{};base64,{}",
        cover_mime(&resolved),
        base64_encode(&bytes)
    ))
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn update_movie_meta(
    movie_id: i64,
    title: Option<String>,
    code: Option<String>,
    description: Option<String>,
    category: Option<String>,
    series: Option<String>,
    studio: Option<String>,
    release_date: Option<String>,
    duration: Option<i64>,
    director: Option<String>,
    maker: Option<String>,
    actors: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        update_movie_meta_blocking(
            movie_id,
            title,
            code,
            description,
            category,
            series,
            studio,
            release_date,
            duration,
            director,
            maker,
            actors,
        )
    })
    .await
    .map_err(|error| format!("保存影片信息任务异常结束：{error}"))?
}

#[allow(clippy::too_many_arguments)]
fn update_movie_meta_blocking(
    movie_id: i64,
    title: Option<String>,
    code: Option<String>,
    description: Option<String>,
    category: Option<String>,
    series: Option<String>,
    studio: Option<String>,
    release_date: Option<String>,
    duration: Option<i64>,
    director: Option<String>,
    maker: Option<String>,
    actors: Option<String>,
) -> Result<(), String> {
    let conn = store::open_app()?;
    let result = store::update_movie_meta(
        &conn,
        movie_id,
        title.as_deref(),
        code.as_deref(),
        description.as_deref(),
        category.as_deref(),
        series.as_deref(),
        studio.as_deref(),
        release_date.as_deref(),
        duration,
        director.as_deref(),
        maker.as_deref(),
        actors.as_deref(),
    );
    match &result {
        Ok(()) => logger::info(&format!("movie meta updated id={movie_id}")),
        Err(error) => logger::error(&format!("movie meta update failed id={movie_id}: {error}")),
    }
    result
}

#[tauri::command]
fn get_ui_settings() -> Result<store::UiSettings, String> {
    let conn = store::open_app()?;
    store::get_ui_settings(&conn)
}

#[tauri::command]
fn set_ui_setting(key: String, value: String) -> Result<(), String> {
    let conn = store::open_app()?;
    store::set_ui_setting(&conn, &key, &value)
}

/// Reveal the main window only after React has loaded the first library and
/// the stored UI settings, so users never see the default grid flip into the
/// saved view while the native frame is already visible.
#[tauri::command]
fn show_main_window(window: tauri::Window) -> Result<(), String> {
    if window.label() != "main" {
        return Err("only the main window can be revealed".to_string());
    }
    if window.is_visible().unwrap_or(false) {
        return Ok(());
    }
    window
        .show()
        .map_err(|error| format!("show main window failed: {error}"))?;
    window
        .set_focus()
        .map_err(|error| format!("focus main window failed: {error}"))?;
    logger::info("main window shown after frontend ready");
    Ok(())
}

#[tauri::command]
async fn db_self_test() -> Result<String, String> {
    let result = tauri::async_runtime::spawn_blocking(store::self_test)
        .await
        .map_err(|error| format!("数据库自检任务异常结束：{error}"))?;

    match result {
        Ok(report) => {
            logger::info(&format!("db self test: {report}"));
            Ok(report)
        }
        Err(error) => {
            logger::error(&format!("db self test failed: {error}"));
            Err(error)
        }
    }
}

#[tauri::command]
fn log_frontend(level: String, message: String) {
    let line = format!("webview {message}");
    match level.as_str() {
        "error" => logger::error(&line),
        "warn" => logger::warn(&line),
        _ => logger::info(&line),
    }
}

#[tauri::command]
fn log_file_path() -> Option<String> {
    logger::log_path().map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
fn open_log_folder() -> Result<String, String> {
    let directory = store::app_data_dir()?.join("logs");
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;

    #[cfg(target_os = "windows")]
    std::process::Command::new("explorer")
        .arg(&directory)
        .spawn()
        .map_err(|error| format!("无法打开日志目录：{error}"))?;

    logger::info("log folder opened");
    Ok(directory.to_string_lossy().to_string())
}

/// Fetch, download and persist metadata for a single movie.
async fn scrape_one(
    client: &reqwest::Client,
    settings: &scraper::pipeline::ScrapeSettings,
    movie_id: i64,
    code: &str,
    force: bool,
    candidate_url: Option<String>,
) -> Result<ScrapeOutcome, ScrapeFailure> {
    let mut warnings = Vec::new();

    let fetched = match scraper::pipeline::fetch_metadata(
        client,
        settings,
        code,
        !force,
        candidate_url.as_deref(),
    )
    .await
    {
        Ok(fetched) => fetched,
        Err(error) if !error.candidates.is_empty() => {
            // Several works share the code: hand the list to the UI instead
            // of guessing (and without recording a failure).
            logger::info(&format!(
                "scrape needs a choice movie={movie_id} code={code} candidates={}",
                error.candidates.len()
            ));
            return Ok(ScrapeOutcome {
                movie_id,
                source: settings.source.clone(),
                title: None,
                cover_saved: false,
                from_cache: false,
                filled: Vec::new(),
                skipped: Vec::new(),
                tags: 0,
                actors: 0,
                warnings: Vec::new(),
                candidates: error.candidates,
            });
        }
        Err(error) => {
            logger::warn(&format!(
                "scrape failed movie={movie_id} code={code} not_found={} needs_verification={} error={}",
                error.not_found, error.needs_verification, error.message
            ));
            if let Ok(conn) = store::open_app() {
                let _ = store::mark_scrape_failure(&conn, movie_id, &error.message);
            }
            return Err(ScrapeFailure {
                message: error.message,
                needs_verification: error.needs_verification,
            });
        }
    };

    logger::info(&format!(
        "scrape fetched movie={movie_id} code={code} source={} cache={} pages={}",
        fetched.movie.source, fetched.from_cache, fetched.movie.source_url
    ));

    // Covers are best effort: a failed download must not sink the whole scrape.
    // Both slots are filled with what the source actually publishes; a source
    // without a portrait jacket leaves that slot empty.
    let (previous, missing) = {
        let conn = store::open_app().map_err(ScrapeFailure::plain)?;
        let movie = store::get_movie(&conn, movie_id)?;

        // A path whose file disappeared is cleared first: the storage policy
        // below only fills empty slots, so a dead pointer would otherwise block
        // the replacement that is about to be downloaded.
        for (kind, value) in [
            (store::CoverKind::Landscape, &movie.cover_landscape),
            (store::CoverKind::Portrait, &movie.cover_portrait),
        ] {
            if dead_cover_path(value) {
                store::set_movie_cover(&conn, movie_id, kind, None)?;
            }
        }

        (
            (
                stored_cover_path(&movie.cover_landscape),
                stored_cover_path(&movie.cover_portrait),
            ),
            (
                cover_slot_needs_download(&movie.cover_landscape) || force,
                cover_slot_needs_download(&movie.cover_portrait) || force,
            ),
        )
    };
    let mut landscape = None;
    let mut portrait = None;

    if missing.0 {
        if let Some(url) = fetched.movie.cover_url_landscape.clone() {
            match scraper::pipeline::download_cover(
                client,
                &fetched.movie,
                store::CoverKind::Landscape,
                &url,
            )
            .await
            {
                Ok(path) => landscape = Some(path),
                Err(error) => {
                    logger::warn(&format!("landscape cover failed code={code}: {error}"));
                    warnings.push(format!("横版封面下载失败：{error}"));
                }
            }
        }
    }
    if missing.1 {
        if let Some(url) = fetched.movie.cover_url_portrait.clone() {
            match scraper::pipeline::download_cover(
                client,
                &fetched.movie,
                store::CoverKind::Portrait,
                &url,
            )
            .await
            {
                Ok(path) => portrait = Some(path),
                Err(error) => {
                    logger::warn(&format!("portrait cover failed code={code}: {error}"));
                    warnings.push(format!("竖版封面下载失败：{error}"));
                }
            }
        }
    }
    let (summary, source) = {
        let conn = store::open_app()?;
        let summary = match scraper::pipeline::persist(
            &conn,
            movie_id,
            &fetched.movie,
            landscape.as_deref(),
            portrait.as_deref(),
            force,
        ) {
            Ok(summary) => summary,
            Err(error) => {
                // The database was not updated, so nothing points at the files
                // that were just downloaded: leaving them behind would slowly
                // fill data/covers with images no movie owns.
                for path in [landscape.as_deref(), portrait.as_deref()]
                    .into_iter()
                    .flatten()
                {
                    remove_cover_files(path);
                }
                logger::error(&format!(
                    "scrape could not write metadata movie={movie_id}: {error}"
                ));
                return Err(ScrapeFailure::plain(error));
            }
        };
        // Replacing a cover must not leave the previous file behind - but a
        // scrape that produced no new file (the slot was already filled, or the
        // download failed) has to keep what is on disk.
        for (old, new) in [
            (previous.0.as_deref(), landscape.as_deref()),
            (previous.1.as_deref(), portrait.as_deref()),
        ] {
            if let Some(old_path) = replaced_cover_file(old, new) {
                remove_cover_files(old_path);
            }
        }
        logger::info(&format!(
            "scrape applied movie={movie_id} code={code} source={} force={force} filled={:?} skipped={:?} tags={} actors={} covers={}/{}",
            fetched.movie.source,
            summary.filled,
            summary.skipped,
            summary.tags,
            summary.actors,
            landscape.is_some(),
            portrait.is_some()
        ));
        (summary, fetched.movie.source.clone())
    };

    Ok(ScrapeOutcome {
        movie_id,
        source,
        title: fetched.movie.title.clone(),
        cover_saved: landscape.is_some() || portrait.is_some(),
        from_cache: fetched.from_cache,
        filled: summary.filled,
        skipped: summary.skipped,
        tags: summary.tags,
        actors: summary.actors,
        warnings,
        candidates: Vec::new(),
    })
}

#[tauri::command]
async fn scrape_movie(
    movie_id: i64,
    force: bool,
    candidate_url: Option<String>,
) -> Result<ScrapeOutcome, ScrapeFailure> {
    let _run = ScrapeRunGuard::acquire()?;
    let (settings, code) = {
        let conn = store::open_app().map_err(ScrapeFailure::plain)?;
        (
            scraper::pipeline::ScrapeSettings::from_conn(&conn).map_err(ScrapeFailure::plain)?,
            store::get_movie(&conn, movie_id)
                .map_err(ScrapeFailure::plain)?
                .code,
        )
    };
    let client = settings.client().map_err(ScrapeFailure::plain)?;
    logger::info(&format!(
        "scrape requested movie={movie_id} code={code} force={force} source={} proxy={} candidate={}",
        settings.source,
        settings.proxy.is_some(),
        candidate_url.is_some()
    ));
    scrape_one(&client, &settings, movie_id, &code, force, candidate_url).await
}

#[tauri::command]
async fn scrape_library(
    app: tauri::AppHandle,
    library_id: Option<i64>,
    only_missing: bool,
    force: bool,
) -> Result<ScrapeBatchStats, ScrapeFailure> {
    let _run = ScrapeRunGuard::acquire()?;
    let (settings, targets) = {
        let conn = store::open_app()?;
        (
            scraper::pipeline::ScrapeSettings::from_conn(&conn)?,
            store::list_scrape_targets(&conn, library_id, only_missing)?,
        )
    };

    if let Some(failure) = batch_preflight_failure(&settings, targets.len()) {
        logger::warn("javlibrary batch blocked before the first request: source is not verified");
        return Err(failure);
    }

    let client = settings.client()?;
    logger::info(&format!(
        "scrape batch start library={library_id:?} only_missing={only_missing} force={force} total={} source={}",
        targets.len(),
        settings.source
    ));
    let stats = run_scrape_batch(&app, &client, &settings, &targets, force).await;

    logger::info(&format!(
        "scrape batch done total={} succeeded={} failed={} errors={:?}",
        stats.total, stats.succeeded, stats.failed, stats.errors
    ));
    Ok(stats)
}

/// Set while a batch runs; cancel_scrape_batch flips it to stop the run.
static SCRAPE_CANCEL: AtomicBool = AtomicBool::new(false);

/// One scrape at a time, including single-movie scrapes.
///
/// The cancel flag is intentionally global for the one permitted run. Without
/// this guard a second run could reset that flag, stop the wrong batch, or
/// concurrently replace the same cover and metadata.
static SCRAPE_RUN_ACTIVE: AtomicBool = AtomicBool::new(false);

struct ScrapeRunGuard;

impl ScrapeRunGuard {
    fn acquire() -> Result<Self, ScrapeFailure> {
        SCRAPE_RUN_ACTIVE
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .map(|_| Self)
            .map_err(|_| {
                logger::warn("overlapping scrape request rejected");
                ScrapeFailure::plain("已有刮削任务正在运行，请等待完成后再试")
            })
    }
}

impl Drop for ScrapeRunGuard {
    fn drop(&mut self) {
        SCRAPE_RUN_ACTIVE.store(false, Ordering::SeqCst);
    }
}

/// Ask the running batch to stop after the movie it is working on.
///
/// A batch can target thousands of movies and is not bound to a single window,
/// so without this the only way out of a long run was to kill the app.
#[tauri::command]
fn cancel_scrape_batch() {
    SCRAPE_CANCEL.store(true, Ordering::SeqCst);
}

/// Wait out the politeness delay, unless a cancel request arrives first.
///
/// Returns true when the batch should stop. The wait is sliced so a stop request
/// does not have to sit through a multi-second delay.
async fn wait_or_cancel(delay_ms: u64) -> bool {
    let mut remaining = delay_ms;
    while remaining > 0 {
        if SCRAPE_CANCEL.load(Ordering::SeqCst) {
            return true;
        }
        let step = remaining.min(200);
        tokio::time::sleep(std::time::Duration::from_millis(step)).await;
        remaining -= step;
    }
    SCRAPE_CANCEL.load(Ordering::SeqCst)
}

/// Scrape a list of movies, reporting progress and collecting errors.
///
/// Shared by the library-wide batch and the "scrape the selected movies"
/// action: both need identical pausing, progress events and error handling.
async fn run_scrape_batch(
    app: &tauri::AppHandle,
    client: &reqwest::Client,
    settings: &scraper::pipeline::ScrapeSettings,
    targets: &[store::ScrapeTarget],
    force: bool,
) -> ScrapeBatchStats {
    // A request that arrived after the previous batch finished must not stop
    // this one.
    SCRAPE_CANCEL.store(false, Ordering::SeqCst);
    let total = targets.len();
    let mut stats = ScrapeBatchStats {
        total,
        ..ScrapeBatchStats::default()
    };

    for (index, target) in targets.iter().enumerate() {
        if SCRAPE_CANCEL.load(Ordering::SeqCst) {
            stats.stopped = true;
            break;
        }

        let _ = app.emit(
            "scrape-progress",
            ScrapeProgress {
                phase: "fetching".to_string(),
                current: index,
                total,
                code: target.code.clone(),
                message: String::new(),
            },
        );

        if index > 0 && wait_or_cancel(settings.delay_ms).await {
            stats.stopped = true;
            break;
        }

        let (phase_message, error, abort_after_failure) =
            match scrape_one(client, settings, target.id, &target.code, force, None).await {
                Ok(outcome) if !outcome.candidates.is_empty() => {
                    // A batch cannot ask which work is meant; report it and let
                    // the user scrape that movie on its own.
                    let message = format!(
                        "{}：有 {} 部同番号作品，请单独刮削并选择",
                        target.code,
                        outcome.candidates.len()
                    );
                    stats.failed += 1;
                    if stats.errors.len() < 8 {
                        stats.errors.push(message.clone());
                    }
                    (
                        message,
                        Some(String::new()),
                        batch_aborts_after_failure(settings),
                    )
                }
                Ok(outcome) => {
                    stats.succeeded += 1;
                    (
                        outcome.title.clone().unwrap_or_else(|| target.code.clone()),
                        None,
                        false,
                    )
                }
                Err(error) => {
                    stats.failed += 1;
                    if error.needs_verification {
                        stats.needs_verification = true;
                    }
                    if stats.errors.len() < 8 {
                        stats
                            .errors
                            .push(format!("{}：{}", target.code, error.message));
                    }
                    (
                        error.message.clone(),
                        Some(error.message),
                        batch_aborts_after_failure(settings),
                    )
                }
            };

        let _ = app.emit(
            "scrape-progress",
            ScrapeProgress {
                phase: if error.is_some() { "failed" } else { "applied" }.to_string(),
                current: index + 1,
                total,
                code: target.code.clone(),
                message: phase_message,
            },
        );

        if abort_after_failure {
            stats.aborted = true;
            break;
        }
    }

    if stats.stopped {
        // Clear the flag so the next batch starts clean.
        SCRAPE_CANCEL.store(false, Ordering::SeqCst);
        logger::info(&format!(
            "scrape batch stopped early succeeded={} failed={}",
            stats.succeeded, stats.failed
        ));
        let _ = app.emit(
            "scrape-progress",
            ScrapeProgress {
                phase: "stopped".to_string(),
                current: stats.succeeded + stats.failed,
                total,
                code: String::new(),
                message: "已停止刮削".to_string(),
            },
        );
        return stats;
    }

    if stats.aborted {
        // Clear the flag so the next batch starts clean. `aborted` is separate
        // from `stopped`: the UI must report the source failure, not a user
        // cancellation.
        SCRAPE_CANCEL.store(false, Ordering::SeqCst);
        let message = stats
            .errors
            .last()
            .cloned()
            .unwrap_or_else(|| "刮削失败".to_string());
        logger::warn(&format!(
            "scrape batch aborted after first failure succeeded={} failed={}",
            stats.succeeded, stats.failed
        ));
        let _ = app.emit(
            "scrape-progress",
            ScrapeProgress {
                phase: "aborted".to_string(),
                current: stats.succeeded + stats.failed,
                total,
                code: String::new(),
                message,
            },
        );
        return stats;
    }

    let _ = app.emit(
        "scrape-progress",
        ScrapeProgress {
            phase: "finished".to_string(),
            current: total,
            total,
            code: String::new(),
            message: String::new(),
        },
    );

    stats
}

/// Scrape only the movies the user selected in batch mode.
#[tauri::command]
async fn scrape_movies(
    app: tauri::AppHandle,
    movie_ids: Vec<i64>,
    force: bool,
) -> Result<ScrapeBatchStats, ScrapeFailure> {
    let _run = ScrapeRunGuard::acquire()?;
    let (settings, targets) = {
        let conn = store::open_app()?;
        (
            scraper::pipeline::ScrapeSettings::from_conn(&conn)?,
            store::list_scrape_targets_by_ids(&conn, &movie_ids)?,
        )
    };

    if let Some(failure) = batch_preflight_failure(&settings, targets.len()) {
        logger::warn(
            "javlibrary selection blocked before the first request: source is not verified",
        );
        return Err(failure);
    }

    let client = settings.client()?;
    logger::info(&format!(
        "scrape selection start selected={} resolved={} force={force} source={}",
        movie_ids.len(),
        targets.len(),
        settings.source
    ));
    let stats = run_scrape_batch(&app, &client, &settings, &targets, force).await;
    logger::info(&format!(
        "scrape selection done total={} succeeded={} failed={} errors={:?}",
        stats.total, stats.succeeded, stats.failed, stats.errors
    ));
    Ok(stats)
}

/// Label of the window that runs a site's browser check (Cloudflare).
const VERIFY_WINDOW_LABEL: &str = "scrape-verify";

/// True when a cookie jar carries the actual clearance token.
///
/// `__cf_bm` and `cf_chl_*` are set while the challenge is still running, so
/// their presence says nothing about whether the page is cleared.
fn has_clearance_token<'a>(cookies: impl IntoIterator<Item = (&'a str, &'a str)>) -> bool {
    cookies
        .into_iter()
        .any(|(name, value)| name == "cf_clearance" && !value.trim().is_empty())
}

/// The URL the check window opens.
///
/// The stamp keeps this navigation out of the WebView2 HTML cache: a cached
/// copy renders without a network round-trip, which is exactly how a cleared
/// credential once produced "the page is fine, but nothing was captured" and no
/// Cloudflare challenge (see MEMORY.md, 第八轮).
fn verification_url(base: &str, stamp: i64) -> String {
    format!("{}/cn/?vaultra_verify={stamp}", base.trim_end_matches('/'))
}

/// Cloudflare cookies the verification window holds once the check passes.
///
/// Only `cf_*` / `__cf*` entries are taken: the window shares its cookie jar
/// with the rest of the profile, and a login cookie is not ours to copy.
///
/// The challenge writes `__cf_bm` (and short-lived `cf_chl_*` entries) *before*
/// the page is cleared, so a jar without `cf_clearance` is not a clearance at
/// all - probing with it only produces a failure the user cannot act on. The
/// first real-machine run reported exactly that: the first attempt said
/// "未通过" while the second (same window, token by then present) succeeded.
fn cloudflare_cookie_header(window: &tauri::WebviewWindow, url: &tauri::Url) -> Option<String> {
    let cookies = window.cookies_for_url(url.clone()).ok()?;
    if !has_clearance_token(cookies.iter().map(|cookie| (cookie.name(), cookie.value()))) {
        return None;
    }
    let parts = cookies
        .iter()
        .filter(|cookie| {
            let name = cookie.name();
            name == "cf_clearance" || name.starts_with("cf_") || name.starts_with("__cf")
        })
        .map(|cookie| format!("{}={}", cookie.name(), cookie.value()))
        .collect::<Vec<_>>();
    Some(parts.join("; "))
}

/// One real request with the captured cookie: a cookie Cloudflare still rejects
/// must never leave the app looking verified.
async fn probe_clearance(cookie: &str) -> Result<(), String> {
    let (settings, base) = {
        let conn = store::open_app()?;
        let settings = scraper::pipeline::ScrapeSettings::from_conn(&conn)?;
        let base = settings.base_for(scraper::Source::Javlibrary).to_string();
        (settings, base)
    };
    let client = settings.client()?;
    scraper::javlibrary::probe(&client, &base, Some(cookie))
        .await
        .map(|_| ())
        .map_err(|error| error.message)
}

/// Keep the captured cookie so scraping can use it immediately.
fn store_clearance(cookie: &str) -> Result<(), String> {
    let conn = store::open_app()?;
    store::save_scrape_cookie(&conn, cookie)
}

/// Drop a cookie the site refused, so the UI stops claiming "已验证".
fn forget_clearance() {
    if let Ok(conn) = store::open_app() {
        let _ = store::clear_scrape_cookie(&conn);
    }
}

/// Open the site in a real webview so the user can clear its bot check once.
///
/// Scripted requests cannot pass a Cloudflare managed challenge (JavLibrary
/// answers them with `cf-mitigated: challenge` no matter the headers), so this
/// is the only way through: the window loads the page like a browser, the
/// watcher below reads the `cf_clearance` cookie out of its cookie jar, stores
/// it, and verifies it with one real request before reporting success.
///
/// The window pins the same user agent the scraper sends, because
/// `cf_clearance` is bound to the user agent and the IP that earned it.
#[tauri::command]
async fn open_scrape_verification(app: tauri::AppHandle, source: String) -> Result<(), String> {
    if source != "javlibrary" {
        return Err("只有 JavLibrary 需要人机验证".to_string());
    }

    let base = {
        let conn = store::open_app()?;
        store::get_ui_settings(&conn)?.scrape_base_javlibrary
    };
    let home = verification_url(&base, store::unix_seconds());
    let url =
        tauri::Url::parse(&home).map_err(|error| format!("JavLibrary 域名无法解析：{error}"))?;

    if let Some(window) = app.get_webview_window(VERIFY_WINDOW_LABEL) {
        let _ = window.set_focus();
        return Ok(());
    }

    let window = tauri::WebviewWindowBuilder::new(
        &app,
        VERIFY_WINDOW_LABEL,
        tauri::WebviewUrl::External(url.clone()),
    )
    .title("JavLibrary 人机验证")
    .inner_size(1080.0, 800.0)
    .min_inner_size(720.0, 520.0)
    .center()
    .user_agent(scraper::http::BROWSER_USER_AGENT)
    .build()
    .map_err(|error| format!("打开验证窗口失败：{error}"))?;
    let _ = window.set_focus();

    logger::info(&format!(
        "scrape verification window opened source={source} url={home}"
    ));
    let _ = app.emit(
        "scrape-verification",
        ScrapeVerificationEvent {
            status: "opened".to_string(),
            message: String::new(),
        },
    );

    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        // A human check takes seconds; the cap keeps the watcher from running
        // forever if the window is left in the background.
        for _ in 0..60 {
            tokio::time::sleep(std::time::Duration::from_millis(1000)).await;

            let Some(window) = handle.get_webview_window(VERIFY_WINDOW_LABEL) else {
                logger::info("scrape verification window closed without capturing a cookie");
                return;
            };
            let Some(mut cookie) = cloudflare_cookie_header(&window, &url) else {
                continue;
            };

            if let Err(message) = store_clearance(&cookie) {
                logger::warn(&format!(
                    "storing the javlibrary clearance failed: {message}"
                ));
            }

            // The token is re-issued while the challenge settles and a fresh
            // clearance can need a moment before the site honours it, so the
            // probe re-reads the window's cookies and retries before the run is
            // called a failure.
            let mut failure = String::new();
            let mut confirmed = false;
            for attempt in 1..=3 {
                if attempt > 1 {
                    tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
                    if let Some(window) = handle.get_webview_window(VERIFY_WINDOW_LABEL) {
                        cookie = cloudflare_cookie_header(&window, &url).unwrap_or(cookie);
                    }
                }
                match probe_clearance(&cookie).await {
                    Ok(()) => {
                        confirmed = true;
                        break;
                    }
                    Err(message) => {
                        logger::warn(&format!(
                            "javlibrary clearance probe {attempt}/3 failed: {message}"
                        ));
                        failure = message;
                    }
                }
            }

            if !confirmed {
                forget_clearance();
                logger::warn(&format!("javlibrary clearance rejected: {failure}"));
                if let Some(window) = handle.get_webview_window(VERIFY_WINDOW_LABEL) {
                    let _ = window.close();
                }
                let _ = handle.emit(
                    "scrape-verification",
                    ScrapeVerificationEvent {
                        status: "failed".to_string(),
                        message: failure,
                    },
                );
                return;
            }

            // Keep whatever the last successful attempt used.
            if let Err(message) = store_clearance(&cookie) {
                logger::warn(&format!(
                    "storing the javlibrary clearance failed: {message}"
                ));
            }
            logger::info("javlibrary clearance captured and confirmed");
            let _ = handle.emit(
                "scrape-verification",
                ScrapeVerificationEvent {
                    status: "ok".to_string(),
                    message: String::new(),
                },
            );
            if let Some(window) = handle.get_webview_window(VERIFY_WINDOW_LABEL) {
                let _ = window.close();
            }
            return;
        }
        logger::warn("scrape verification timed out");
        if let Some(window) = handle.get_webview_window(VERIFY_WINDOW_LABEL) {
            let _ = window.close();
        }
        let _ = handle.emit(
            "scrape-verification",
            ScrapeVerificationEvent {
                status: "timeout".to_string(),
                message: "仍未检测到已通过验证".to_string(),
            },
        );
    });

    Ok(())
}

/// Drop everything that can make a source look "already handled": the stored
/// Cloudflare credential, the metadata cache and the WebView2 browsing data.
///
/// The browsing data matters most: it holds both the cookies *and* the HTML
/// cache, and a cached page is what once made the verification window look
/// "already passed" while no cookie existed to capture.
#[tauri::command]
async fn reset_scrape_state(app: tauri::AppHandle) -> Result<ScrapeResetSummary, String> {
    let (credential_cleared, cache_rows) = {
        let conn = store::open_app()?;
        let had_credential = !store::get_ui_settings(&conn)?
            .scrape_cookie_javlibrary
            .trim()
            .is_empty();
        store::clear_scrape_cookie(&conn)?;
        let rows = store::clear_scrape_cache(&conn)?;
        (had_credential, rows)
    };

    // A window that is mid-check would otherwise keep rendering its stale page.
    if let Some(window) = app.get_webview_window(VERIFY_WINDOW_LABEL) {
        let _ = window.close();
    }

    let browsing_data_cleared = match app.get_webview_window("main") {
        Some(window) => match window.clear_all_browsing_data() {
            Ok(()) => true,
            Err(error) => {
                logger::warn(&format!("clearing webview browsing data failed: {error}"));
                false
            }
        },
        None => {
            logger::warn("scrape reset could not find the main window");
            false
        }
    };

    logger::info(&format!(
        "scrape state reset credential={credential_cleared} cache_rows={cache_rows} browsing_data={browsing_data_cleared}"
    ));
    Ok(ScrapeResetSummary {
        credential_cleared,
        cache_rows,
        browsing_data_cleared,
    })
}

/// Prepare the window before it becomes visible: restore the remembered size
/// and pin the position to the centre of the monitor.
///
/// Only the size is remembered (see `store::set_window_size`). A window that is
/// created hidden and shown later otherwise lands wherever Windows cascades it,
/// which reads as a random spot on every launch, so the position is set
/// explicitly instead - coordinates are never persisted. A stored size is
/// clamped to the monitor the window opens on, so moving between displays can
/// never produce an oversized window.
fn apply_initial_window_geometry(window: &tauri::WebviewWindow) {
    if let Ok(conn) = store::open_app() {
        if let Some((width, height)) = store::get_window_size(&conn) {
            let mut width = width as f64;
            let mut height = height as f64;
            let monitor = window
                .current_monitor()
                .ok()
                .flatten()
                .or_else(|| window.primary_monitor().ok().flatten());
            if let Some(monitor) = monitor {
                let scale = monitor.scale_factor();
                width = width.min(monitor.size().width as f64 / scale);
                height = height.min(monitor.size().height as f64 / scale);
            }

            match window.set_size(tauri::LogicalSize::new(width, height)) {
                Ok(()) => logger::info(&format!("window size restored {width}x{height}")),
                Err(error) => logger::warn(&format!("window size restore failed: {error}")),
            }
        }
    }

    if let Err(error) = window.center() {
        logger::warn(&format!("window centring failed: {error}"));
    }
}

/// Remember the current window size while the app is closing.
fn store_window_size(window: &tauri::Window) {
    // A maximised or full-screen size is not the shape the user picked for the
    // normal window, so it is ignored.
    if window.is_maximized().unwrap_or(false) || window.is_fullscreen().unwrap_or(false) {
        return;
    }
    let scale = window.scale_factor().unwrap_or(1.0);
    let Ok(size) = window.inner_size() else {
        return;
    };
    let width = (size.width as f64 / scale).round() as u32;
    let height = (size.height as f64 / scale).round() as u32;
    let Ok(conn) = store::open_app() else {
        return;
    };
    match store::set_window_size(&conn, width, height) {
        Ok(()) => logger::info(&format!("window size saved {width}x{height}")),
        Err(error) => logger::warn(&format!("window size save failed: {error}")),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let default_panic_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        logger::error(&format!("panic: {info}"));
        default_panic_hook(info);
    }));

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            match store::app_data_dir() {
                Ok(data_dir) => {
                    if let Some(path) = logger::init(&data_dir) {
                        let exe = std::env::current_exe()
                            .map(|value| value.display().to_string())
                            .unwrap_or_else(|_| "unknown".to_string());
                        logger::info(&format!(
                            "Vaultra {} start exe={} data={} log={}",
                            env!("CARGO_PKG_VERSION"),
                            exe,
                            data_dir.display(),
                            path.display()
                        ));
                        // Remember which network route the tester is on.
                        if let Ok(conn) = store::open_app() {
                            match store::get_ui_settings(&conn) {
                                Ok(settings) => logger::info(&format!(
                                    "scrape settings source={} javbus={} javlibrary={} proxy={} cache_days={} delay_ms={} timeout_s={}",
                                    settings.scrape_source,
                                    settings.scrape_base_javbus,
                                    settings.scrape_base_javlibrary,
                                    masked_proxy(&settings.scrape_proxy),
                                    settings.scrape_cache_days,
                                    settings.scrape_delay_ms,
                                    settings.scrape_timeout_secs
                                )),
                                Err(error) => logger::warn(&format!("settings unreadable: {error}")),
                            }
                        }
                    }
                }
                Err(error) => eprintln!("data dir unavailable: {error}"),
            }

            // The static scope in `tauri.conf.json` is written as
            // `$EXE/data/covers/**`, but Windows asset requests are validated
            // against the canonical path (`\\?\F:\...\covers\x.jpg`) and the
            // verbatim prefix makes that pattern miss - real-machine logs showed
            // `asset_scope_allowed=false`, forcing every cover through the slow
            // inline fallback. Allow the real directory at runtime with a
            // glob-escaped pattern instead of widening the static scope.
            if let Ok(data_dir) = store::app_data_dir() {
                let covers = data_dir.join("covers");
                if let Ok(canonical) = std::fs::canonicalize(&covers) {
                    let scope = app.asset_protocol_scope();
                    match scope.allow_directory(&canonical, true) {
                        Ok(()) => {
                            // Log a real file check so the next log proves whether
                            // the fast path (no inline fallback) is available.
                            let sample = std::fs::read_dir(&canonical)
                                .ok()
                                .and_then(|mut entries| entries.next())
                                .and_then(|entry| entry.ok())
                                .map(|entry| entry.path());
                            logger::info(&format!(
                                "asset scope allowed covers={} dir_check={} file_check={}",
                                canonical.display(),
                                scope.is_allowed(&canonical),
                                sample
                                    .as_deref()
                                    .map(|path| scope.is_allowed(path))
                                    .unwrap_or(false)
                            ));
                        }
                        Err(error) => {
                            logger::warn(&format!("asset scope update failed: {error}"))
                        }
                    }
                }
            }
            // The window starts hidden (see tauri.conf.json) so the saved
            // size can be applied before the first frame is composited: no
            // resize flicker and no white flash, because the window also has a
            // dark background colour from the config.
            if let Some(window) = app.get_webview_window("main") {
                apply_initial_window_geometry(&window);
                logger::info("main window prepared hidden until frontend ready");

                // A broken frontend must not leave the process invisible
                // forever. Normal startup reveals the window from the
                // `show_main_window` command after the first usable render.
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(5));
                    let Some(window) = handle.get_webview_window("main") else {
                        return;
                    };
                    if window.is_visible().unwrap_or(true) {
                        return;
                    }
                    let _ = window.show();
                    let _ = window.set_focus();
                    logger::warn("main window shown by startup fallback");
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Only the main window's shape is remembered; the verification
            // window must never overwrite it.
            if let (tauri::WindowEvent::CloseRequested { .. }, "main") = (event, window.label()) {
                store_window_size(window);
                // The verification window is a helper: closing the app must not
                // leave it behind keeping the process alive.
                if let Some(verify) = window
                    .app_handle()
                    .get_webview_window(VERIFY_WINDOW_LABEL)
                {
                    let _ = verify.close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            add_library,
            list_libraries,
            rename_library,
            reorder_libraries,
            delete_library,
            validate_library_folder,
            scan_library,
            add_video_files,
            list_movies,
            get_movie_files,
            get_movie,
            open_movie,
            open_movie_location,
            open_cover_file,
            delete_movies,
            set_movie_cover,
            read_cover_data_url,
            update_movie_meta,
            get_ui_settings,
            set_ui_setting,
            show_main_window,
            open_scrape_verification,
            reset_scrape_state,
            scrape_movie,
            scrape_library,
            scrape_movies,
            cancel_scrape_batch,
            log_frontend,
            log_file_path,
            open_log_folder,
            db_self_test
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_base64_for_inline_covers() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"foobar"), "Zm9vYmFy");
        assert_eq!(base64_encode(&[0xff, 0xd8, 0xff]), "/9j/");
    }

    #[test]
    fn maps_cover_mime_types() {
        assert_eq!(cover_mime(Path::new("a.jpg")), "image/jpeg");
        assert_eq!(cover_mime(Path::new("a.PNG")), "image/png");
        assert_eq!(cover_mime(Path::new("a.webp")), "image/webp");
        assert_eq!(cover_mime(Path::new("a.bmp")), "image/bmp");
    }

    #[test]
    fn resolves_thumbnail_names() {
        assert_eq!(
            thumbnail_file_name(r"F:\data\covers\abc-123_landscape.jpg").as_deref(),
            Some("abc-123_landscape.jpg")
        );
        assert_eq!(
            thumbnail_file_name(r"F:\data\covers\abc-123_portrait.png").as_deref(),
            Some("abc-123_portrait.jpg")
        );
    }

    #[test]
    fn needs_the_clearance_token_before_a_cookie_jar_counts() {
        // What Cloudflare sets while the challenge is still running.
        assert!(!has_clearance_token([
            ("__cf_bm", "abc"),
            ("cf_chl_2", "0.123"),
        ]));
        // An empty token is not a clearance either.
        assert!(!has_clearance_token([("cf_clearance", "   ")]));
        assert!(has_clearance_token([
            ("__cf_bm", "abc"),
            ("cf_clearance", "token-value"),
        ]));
    }

    #[test]
    fn verifies_through_a_cache_busting_url() {
        // The stamp keeps the check window off the WebView2 HTML cache; the
        // site ignores the unknown parameter (checked against the live page).
        assert_eq!(
            verification_url("https://www.javlibrary.com/", 1789305000),
            "https://www.javlibrary.com/cn/?vaultra_verify=1789305000"
        );
    }

    #[test]
    fn canonicalises_library_paths_for_windows_uniqueness() {
        let dir = std::env::temp_dir().join(format!("vaultra-path-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let dotted = dir.join(".");
        let normalized = canonical_library_path(&dotted.to_string_lossy()).unwrap();
        assert!(Path::new(&normalized).is_dir());
        assert!(!normalized.starts_with(r"\\?\"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn canonicalises_windows_case_variants_to_the_same_path() {
        let dir = std::env::temp_dir().join(format!("Vaultra-Path-Case-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let lower = dir.to_string_lossy().to_lowercase();
        let upper = dir.to_string_lossy().to_uppercase();
        assert_eq!(
            canonical_library_path(&lower).unwrap(),
            canonical_library_path(&upper).unwrap()
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_overlapping_scrapes_and_releases_on_drop() {
        let first = ScrapeRunGuard::acquire().unwrap();
        let second = match ScrapeRunGuard::acquire() {
            Ok(_) => panic!("second run must be rejected"),
            Err(error) => error,
        };
        assert!(second.message.contains("已有刮削任务"));

        drop(first);
        assert!(ScrapeRunGuard::acquire().is_ok());
    }

    #[test]
    fn keeps_an_existing_cover_when_the_scrape_produced_none() {
        // Regression: a non-force scrape of a movie that already had covers ran
        // the replacement cleanup with "no new file" and deleted the images the
        // database still pointed at.
        assert_eq!(
            replaced_cover_file(Some(r"F:\data\covers\a_landscape.jpg"), None),
            None
        );
        assert_eq!(
            replaced_cover_file(None, Some(r"F:\data\covers\a_landscape.jpg")),
            None
        );
        assert_eq!(
            replaced_cover_file(
                Some(r"F:\data\covers\a_landscape.jpg"),
                Some(r"F:\data\covers\a_landscape.jpg")
            ),
            None
        );
        assert_eq!(
            replaced_cover_file(
                Some(r"F:\data\covers\a_landscape.jpg"),
                Some(r"F:\data\covers\a_landscape.png")
            ),
            Some(r"F:\data\covers\a_landscape.jpg")
        );
    }

    #[test]
    fn detects_empty_and_dead_cover_slots() {
        let empty = None;
        assert!(!dead_cover_path(&empty));
        assert!(cover_slot_needs_download(&empty));

        let blank = Some("   ".to_string());
        assert!(!dead_cover_path(&blank));
        assert!(cover_slot_needs_download(&blank));

        let missing = Some(r"F:\definitely\missing\cover.jpg".to_string());
        assert!(dead_cover_path(&missing));
        assert!(cover_slot_needs_download(&missing));

        let dir = std::env::temp_dir().join(format!("vaultra-cover-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("cover.jpg");
        std::fs::write(&file, b"image").unwrap();
        let present = Some(file.to_string_lossy().to_string());
        assert!(!dead_cover_path(&present));
        assert!(!cover_slot_needs_download(&present));
        assert_eq!(stored_cover_path(&present), present);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn masks_proxy_credentials_for_the_log() {
        assert_eq!(masked_proxy(""), "system");
        assert_eq!(masked_proxy("   "), "system");
        assert_eq!(
            masked_proxy("  http://user:secret@127.0.0.1:8080  "),
            "http://user:***@127.0.0.1:8080"
        );
        assert_eq!(
            masked_proxy("http://127.0.0.1:8080"),
            "http://127.0.0.1:8080"
        );
        assert_eq!(
            masked_proxy("socks5://user:secret@127.0.0.1:1080"),
            "socks5://user:***@127.0.0.1:1080"
        );
    }

    #[test]
    fn blocks_unverified_javlibrary_batches_before_the_first_request() {
        let unverified = scraper::pipeline::ScrapeSettings {
            source: "javlibrary".to_string(),
            cookie_javlibrary: String::new(),
            ..scraper::pipeline::ScrapeSettings::default()
        };
        let failure = batch_preflight_failure(&unverified, 12).expect("preflight should fail");
        assert!(failure.needs_verification);

        let verified = scraper::pipeline::ScrapeSettings {
            cookie_javlibrary: "cf_clearance=token".to_string(),
            ..unverified.clone()
        };
        assert!(batch_preflight_failure(&verified, 12).is_none());

        let javbus = scraper::pipeline::ScrapeSettings::default();
        assert!(batch_preflight_failure(&javbus, 12).is_none());
        // Empty target lists do not need a verification prompt.
        assert!(batch_preflight_failure(&unverified, 0).is_none());
    }

    #[test]
    fn stops_javlibrary_batches_after_the_first_failure() {
        let javlibrary = scraper::pipeline::ScrapeSettings {
            source: "javlibrary".to_string(),
            ..scraper::pipeline::ScrapeSettings::default()
        };
        assert!(batch_aborts_after_failure(&javlibrary));

        let javbus = scraper::pipeline::ScrapeSettings::default();
        assert!(!batch_aborts_after_failure(&javbus));
    }

    #[test]
    fn only_prunes_after_a_complete_nonempty_scan() {
        let seen = HashSet::from(["E:\\Movies\\ABC-123.mp4".to_string()]);
        assert!(should_prune_missing_files(true, &seen));
        assert!(!should_prune_missing_files(false, &seen));
        assert!(!should_prune_missing_files(true, &HashSet::new()));
        assert!(!should_prune_missing_files(false, &HashSet::new()));
    }

    #[test]
    fn keeps_prune_failures_as_warnings() {
        let (removed, skipped, error) =
            classify_prune_result(Err("database is locked".to_string()));
        assert_eq!(removed, 0);
        assert!(!skipped);
        assert_eq!(error.as_deref(), Some("database is locked"));

        let (removed, skipped, error) = classify_prune_result(Ok(3));
        assert_eq!(removed, 3);
        assert!(!skipped);
        assert!(error.is_none());
    }

    #[test]
    fn serializes_scan_outcome_with_flat_import_stats() {
        let outcome = ScanOutcome {
            stats: store::ImportStats {
                matched: 2,
                unmatched: 1,
                movies_created: 1,
                files_inserted: 2,
                identified_movies: 1,
            },
            complete: false,
            skipped_entries: 3,
            pruned_files: 0,
            prune_skipped: true,
            prune_error: None,
        };
        let json = serde_json::to_value(outcome).unwrap();

        assert_eq!(json["identified_movies"], 1);
        assert_eq!(json["matched"], 2);
        assert_eq!(json["complete"], false);
        assert_eq!(json["skipped_entries"], 3);
        assert_eq!(json["prune_skipped"], true);
        assert!(json["prune_error"].is_null());
    }
}

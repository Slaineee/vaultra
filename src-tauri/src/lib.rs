mod logger;
mod media;
mod player;
mod scanner;
mod scraper;
mod store;

use std::path::Path;

#[cfg(target_os = "windows")]
use tauri::window::{Effect, EffectsBuilder};
use tauri::Emitter;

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

#[derive(serde::Serialize)]
struct CoverGenerationStats {
    generated: usize,
    thumbs_generated: usize,
    failed: usize,
    errors: Vec<String>,
}

#[derive(Clone, serde::Serialize)]
struct ScanProgress {
    phase: String,
    current: usize,
    total: usize,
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
}

#[derive(Default, serde::Serialize)]
struct ScrapeBatchStats {
    total: usize,
    succeeded: usize,
    failed: usize,
    stopped: bool,
    errors: Vec<String>,
}

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
fn parse_video_code(file_name: String) -> Option<scanner::VideoCode> {
    scanner::parse_video_code(&file_name)
}

#[tauri::command]
fn scan_directory(path: String) -> Result<Vec<scanner::ScannedFile>, String> {
    scanner::scan_directory(&path)
}

#[tauri::command]
fn probe_media_file(path: String) -> Result<media::MediaInfo, String> {
    media::probe_file(&path)
}

#[tauri::command]
fn add_library(name: String, path: String) -> Result<i64, String> {
    let conn = store::open_app()?;
    let id = store::add_library(&conn, &name, &path)?;
    logger::info(&format!("add_library id={id} path={path}"));
    Ok(id)
}

#[tauri::command]
fn list_libraries() -> Result<Vec<store::Library>, String> {
    let conn = store::open_app()?;
    store::list_libraries(&conn)
}

#[tauri::command]
fn scan_library(app: tauri::AppHandle, library_id: i64) -> Result<store::ImportStats, String> {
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
        },
    );
    let files = scanner::scan_directory(&library.path)?;
    let total = files.len();
    let _ = app.emit(
        "scan-progress",
        ScanProgress {
            phase: "importing".to_string(),
            current: 0,
            total,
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
                },
            );
        })?;
    let _ = app.emit(
        "scan-progress",
        ScanProgress {
            phase: "done".to_string(),
            current: total,
            total,
        },
    );
    logger::info(&format!(
        "scan done library={library_id} matched={} unmatched={} movies_created={} files_inserted={}",
        stats.matched, stats.unmatched, stats.movies_created, stats.files_inserted
    ));
    Ok(stats)
}

#[tauri::command]
fn add_video_files(library_id: i64, paths: Vec<String>) -> Result<store::ImportStats, String> {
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
fn list_movies(library_id: Option<i64>) -> Result<Vec<store::MovieSummary>, String> {
    let conn = store::open_app()?;
    store::list_movies(&conn, library_id)
}

#[tauri::command]
fn get_library_stats(library_id: Option<i64>) -> Result<store::LibraryStats, String> {
    let conn = store::open_app()?;
    store::library_stats(&conn, library_id)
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
fn open_movie(movie_id: i64) -> Result<String, String> {
    player::open_movie(movie_id)
}

#[tauri::command]
fn set_favorite(movie_id: i64, favorite: bool) -> Result<(), String> {
    let conn = store::open_app()?;
    store::set_favorite(&conn, movie_id, favorite)
}

#[tauri::command]
fn mark_watched(movie_id: i64) -> Result<(), String> {
    let conn = store::open_app()?;
    store::mark_watched(&conn, movie_id)
}

#[tauri::command]
fn extract_movie_cover(movie_id: i64) -> Result<String, String> {
    let conn = store::open_app()?;
    let movie = store::get_movie(&conn, movie_id)?;
    let files = store::get_movie_files(&conn, movie_id)?;
    let primary_file = files
        .iter()
        .find(|file| file.is_primary)
        .or_else(|| files.first())
        .ok_or_else(|| "该影片没有已入库的视频文件".to_string())?;

    let covers_dir = store::app_data_dir()?.join("covers");
    let covers_dir_text = covers_dir
        .to_str()
        .ok_or_else(|| "封面目录路径不是有效文本".to_string())?;
    let output_name = format!("{}_landscape", sanitize_file_stem(&movie.code));
    let cover_path = media::extract_cover(&primary_file.path, covers_dir_text, &output_name)?;
    logger::info(&format!(
        "cover extracted movie={movie_id} file={}",
        primary_file.path
    ));
    store::set_movie_cover(
        &conn,
        movie_id,
        store::CoverKind::Landscape,
        Some(&cover_path),
    )?;
    if let Some(thumbs_dir_text) = covers_dir.join("thumbs").to_str() {
        let _ = media::extract_thumb_from_cover(
            &cover_path,
            thumbs_dir_text,
            &output_name,
            store::CoverKind::Landscape.thumb_width(),
        );
    }
    Ok(cover_path)
}

#[tauri::command]
fn set_movie_cover(
    movie_id: i64,
    kind: String,
    source_path: Option<String>,
) -> Result<Option<String>, String> {
    let conn = store::open_app()?;
    let cover_kind = store::CoverKind::parse(&kind)?;
    let movie = store::get_movie(&conn, movie_id)?;

    let Some(source) = source_path.filter(|value| !value.trim().is_empty()) else {
        store::set_movie_cover(&conn, movie_id, cover_kind, None)?;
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

    // The thumbnail is best effort: without ffmpeg the original cover still shows.
    if let Some(thumbs_dir_text) = covers_dir.join("thumbs").to_str() {
        let _ = media::extract_thumb_from_cover(
            &destination_text,
            thumbs_dir_text,
            &file_stem,
            cover_kind.thumb_width(),
        );
    }

    Ok(Some(destination_text))
}

#[tauri::command]
fn generate_missing_covers(library_id: Option<i64>) -> Result<CoverGenerationStats, String> {
    let conn = store::open_app()?;
    let movies = store::list_movies_missing_cover(&conn, library_id)?;
    let covers_dir = store::app_data_dir()?.join("covers");
    let covers_dir_text = covers_dir
        .to_str()
        .ok_or_else(|| "封面目录路径不是有效文本".to_string())?;

    let mut stats = CoverGenerationStats {
        generated: 0,
        thumbs_generated: 0,
        failed: 0,
        errors: Vec::new(),
    };

    for movie in movies {
        let files = store::get_movie_files(&conn, movie.id)?;
        let Some(primary_file) = files
            .iter()
            .find(|file| file.is_primary)
            .or_else(|| files.first())
        else {
            stats.failed += 1;
            stats
                .errors
                .push(format!("{}: 没有已入库的视频文件", movie.code));
            continue;
        };

        let output_name = format!("{}_landscape", sanitize_file_stem(&movie.code));
        match media::extract_cover(&primary_file.path, covers_dir_text, &output_name) {
            Ok(cover_path) => {
                store::set_movie_cover(
                    &conn,
                    movie.id,
                    store::CoverKind::Landscape,
                    Some(&cover_path),
                )?;
                stats.generated += 1;
            }
            Err(error) => {
                stats.failed += 1;
                stats.errors.push(format!("{}: {error}", movie.code));
            }
        }
    }

    let thumbnails_dir = covers_dir.join("thumbs");
    let thumbnails_dir_text = thumbnails_dir
        .to_str()
        .ok_or_else(|| "缩略图目录路径不是有效文本".to_string())?;
    for movie in store::list_movies(&conn, library_id)? {
        let slots = [
            (store::CoverKind::Portrait, movie.cover_portrait.clone()),
            (store::CoverKind::Landscape, movie.cover_landscape.clone()),
        ];
        for (kind, cover) in slots {
            let Some(cover_path) = cover.filter(|value| !value.trim().is_empty()) else {
                continue;
            };
            let Some(thumbnail_name) = thumbnail_file_name(&cover_path) else {
                continue;
            };
            if thumbnails_dir.join(&thumbnail_name).exists() {
                continue;
            }
            let Some(stem) = thumbnail_name.strip_suffix(".jpg") else {
                continue;
            };

            match media::extract_thumb_from_cover(
                &cover_path,
                thumbnails_dir_text,
                stem,
                kind.thumb_width(),
            ) {
                Ok(_) => stats.thumbs_generated += 1,
                Err(error) => {
                    stats.failed += 1;
                    stats
                        .errors
                        .push(format!("{} {} 缩略图: {error}", movie.code, kind.suffix()));
                }
            }
        }
    }

    Ok(stats)
}

#[tauri::command]
fn update_movie_meta(
    movie_id: i64,
    title: Option<String>,
    code: Option<String>,
    description: Option<String>,
    category: Option<String>,
    series: Option<String>,
    studio: Option<String>,
    release_date: Option<String>,
    duration: Option<i64>,
    my_rating: Option<i64>,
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
        my_rating,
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

/// Ask Windows for a Mica window backdrop.
///
/// Returns `true` when the effect was dispatched. Tauri applies the effect on
/// the main thread without surfacing compositor errors, so the frontend also
/// checks it is running on Windows 11 before making the app shell translucent.
/// When this returns `false` the shell keeps its opaque, readable background.
#[cfg(target_os = "windows")]
#[tauri::command]
fn enable_window_backdrop(window: tauri::Window) -> Result<bool, String> {
    let result = window
        .set_effects(EffectsBuilder::new().effect(Effect::Mica).build())
        .map_err(|error| error.to_string());
    logger::info(&format!("mica backdrop requested ok={}", result.is_ok()));
    result?;
    Ok(true)
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
fn enable_window_backdrop(_window: tauri::Window) -> Result<bool, String> {
    Ok(false)
}

#[tauri::command]
fn db_self_test() -> Result<String, String> {
    match store::self_test() {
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
) -> Result<ScrapeOutcome, String> {
    let mut warnings = Vec::new();

    let fetched = scraper::pipeline::fetch_metadata(client, settings, code, !force)
        .await
        .map_err(|error| {
            logger::warn(&format!(
                "scrape failed movie={movie_id} code={code} not_found={} error={}",
                error.not_found, error.message
            ));
            if let Ok(conn) = store::open_app() {
                let _ = store::mark_scrape_failure(&conn, movie_id, &error.message);
            }
            error.message
        })?;

    logger::info(&format!(
        "scrape fetched movie={movie_id} code={code} source={} cache={} pages={}",
        fetched.movie.source, fetched.from_cache, fetched.movie.source_url
    ));

    // A cover that fails to download must not sink the whole scrape.
    let cover = match scraper::pipeline::download_cover(client, &fetched.movie).await {
        Ok(path) => path,
        Err(error) => {
            logger::warn(&format!("cover download failed code={code}: {error}"));
            warnings.push(format!("封面下载失败：{error}"));
            None
        }
    };

    let (summary, source) = {
        let conn = store::open_app()?;
        let summary =
            scraper::pipeline::persist(&conn, movie_id, &fetched.movie, cover.as_deref(), force)?;
        logger::info(&format!(
            "scrape applied movie={movie_id} code={code} source={} force={force} filled={:?} skipped={:?} tags={} actors={} cover={}",
            fetched.movie.source,
            summary.filled,
            summary.skipped,
            summary.tags,
            summary.actors,
            cover.is_some()
        ));
        (summary, fetched.movie.source.clone())
    };

    Ok(ScrapeOutcome {
        movie_id,
        source,
        title: fetched.movie.title.clone(),
        cover_saved: cover.is_some(),
        from_cache: fetched.from_cache,
        filled: summary.filled,
        skipped: summary.skipped,
        tags: summary.tags,
        actors: summary.actors,
        warnings,
    })
}

#[tauri::command]
async fn scrape_movie(movie_id: i64, force: bool) -> Result<ScrapeOutcome, String> {
    let (settings, code) = {
        let conn = store::open_app()?;
        (
            scraper::pipeline::ScrapeSettings::from_conn(&conn)?,
            store::get_movie(&conn, movie_id)?.code,
        )
    };
    let client = settings.client()?;
    logger::info(&format!(
        "scrape requested movie={movie_id} code={code} force={force} source={} fallback={} proxy={}",
        settings.source,
        settings.fallback,
        settings.proxy.is_some()
    ));
    scrape_one(&client, &settings, movie_id, &code, force).await
}

#[tauri::command]
async fn scrape_library(
    app: tauri::AppHandle,
    library_id: Option<i64>,
    only_missing: bool,
    force: bool,
) -> Result<ScrapeBatchStats, String> {
    let (settings, targets) = {
        let conn = store::open_app()?;
        (
            scraper::pipeline::ScrapeSettings::from_conn(&conn)?,
            store::list_scrape_targets(&conn, library_id, only_missing)?,
        )
    };

    let client = settings.client()?;
    let total = targets.len();
    logger::info(&format!(
        "scrape batch start library={library_id:?} only_missing={only_missing} force={force} total={total} source={} fallback={}",
        settings.source, settings.fallback
    ));
    let mut stats = ScrapeBatchStats {
        total,
        ..ScrapeBatchStats::default()
    };

    for (index, target) in targets.iter().enumerate() {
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

        if index > 0 {
            settings.pause().await;
        }

        let (phase_message, error) =
            match scrape_one(&client, &settings, target.id, &target.code, force).await {
                Ok(outcome) => {
                    stats.succeeded += 1;
                    (
                        outcome.title.clone().unwrap_or_else(|| target.code.clone()),
                        None,
                    )
                }
                Err(error) => {
                    stats.failed += 1;
                    if stats.errors.len() < 8 {
                        stats.errors.push(format!("{}：{error}", target.code));
                    }
                    (error.clone(), Some(error))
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

    logger::info(&format!(
        "scrape batch done total={} succeeded={} failed={} errors={:?}",
        stats.total, stats.succeeded, stats.failed, stats.errors
    ));
    Ok(stats)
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
        .setup(|_app| {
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
                                    "scrape settings source={} fallback={} javbus={} javlibrary={} proxy={} cache_days={} delay_ms={} timeout_s={}",
                                    settings.scrape_source,
                                    settings.scrape_fallback,
                                    settings.scrape_base_javbus,
                                    settings.scrape_base_javlibrary,
                                    if settings.scrape_proxy.trim().is_empty() {
                                        "system".to_string()
                                    } else {
                                        settings.scrape_proxy.clone()
                                    },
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
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            greet,
            parse_video_code,
            scan_directory,
            probe_media_file,
            add_library,
            list_libraries,
            scan_library,
            add_video_files,
            list_movies,
            get_library_stats,
            get_movie_files,
            get_movie,
            open_movie,
            set_favorite,
            mark_watched,
            extract_movie_cover,
            set_movie_cover,
            generate_missing_covers,
            update_movie_meta,
            get_ui_settings,
            set_ui_setting,
            enable_window_backdrop,
            scrape_movie,
            scrape_library,
            log_frontend,
            log_file_path,
            open_log_folder,
            db_self_test
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

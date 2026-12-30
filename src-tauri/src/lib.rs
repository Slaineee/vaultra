mod artwork;
mod logger;
mod media;
mod player;
mod scanner;
mod scraper;
mod store;
mod webview_data;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{Emitter, Manager};
use tauri_plugin_opener::OpenerExt;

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

#[path = "commands/maintenance.rs"]
mod maintenance;
use maintenance::*;
#[path = "commands/backups.rs"]
mod backups;
use backups::*;
#[path = "commands/library.rs"]
mod library;
use library::*;
#[path = "commands/movies.rs"]
mod movies;
use movies::*;
#[path = "commands/covers.rs"]
mod covers;
use covers::*;
#[path = "commands/scraping.rs"]
mod scraping;
use scraping::*;
#[path = "commands/verification.rs"]
mod verification;
use verification::*;
#[path = "commands/settings.rs"]
mod settings;
use settings::*;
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
                            if let Err(err) = store::jobs::recover_interrupted(&conn) {
                                logger::warn(&format!("unable to recover scrape history: {err}"));
                            }
                            match store::get_ui_settings(&conn) {
                                Ok(settings) => logger::info(&format!(
                                    "scrape settings source={} javbus={} javlibrary={} proxy={} cache_days={} delay_ms={} timeout_s={} motion={}",
                                    settings.scrape_source,
                                    settings.scrape_base_javbus,
                                    settings.scrape_base_javlibrary,
                                    masked_proxy(&settings.scrape_proxy),
                                    settings.scrape_cache_days,
                                    settings.scrape_delay_ms,
                                    settings.scrape_timeout_secs,
                                    settings.motion_mode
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
                let allowed = || -> std::io::Result<PathBuf> {
                    fs::create_dir_all(&covers)?;
                    let canonical = fs::canonicalize(&covers)?;
                    if canonical != fs::canonicalize(&data_dir)?.join("covers") {
                        return Err(std::io::Error::other("封面目录不能指向外部位置"));
                    }
                    Ok(canonical)
                };
                if let Ok(canonical) = allowed().inspect_err(|e| logger::warn(&format!("cover scope unavailable: {e}"))) {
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
            pending_files,
            ignore_pending,
            preview_scan_rule,
            find_matches,
            assign_file,
            configure_file,
            check_library_files,
            relink_file,
            relocate_library,
            get_scan_rules,
            set_scan_rules,
            get_saved_filters,
            set_saved_filters,
            list_backups,
            create_backup,
            restore_backup,
            open_backup_folder,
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
            open_movie_file,
            open_movie_location,
            open_cover_file,
            delete_movies,
            set_movie_cover,
            set_movie_locks,
            read_cover_data_url,
            update_movie_meta,
            get_ui_settings,
            set_ui_setting,
            set_ui_settings,
            show_main_window,
            open_scrape_verification,
            reset_scrape_state,
            scrape_history,
            scrape_results,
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
}

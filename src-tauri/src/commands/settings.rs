use super::*;

#[tauri::command]
pub(crate) fn get_ui_settings() -> Result<store::UiSettings, String> {
    let conn = store::open_app()?;
    store::get_ui_settings(&conn)
}

#[tauri::command]
pub(crate) fn set_ui_setting(key: String, value: String) -> Result<(), String> {
    let conn = store::open_app()?;
    if key.starts_with("scrape_") {
        return Err("请在设置页一起保存来源和网络设置".into());
    }
    store::set_ui_setting(&conn, &key, &value)
}

/// Reveal the main window only after React has loaded the first library and
/// the stored UI settings, so users never see the default grid flip into the
/// saved view while the native frame is already visible.
#[tauri::command]
pub(crate) fn show_main_window(window: tauri::Window) -> Result<(), String> {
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
pub(crate) async fn db_self_test() -> Result<String, String> {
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
pub(crate) fn log_frontend(level: String, message: String) {
    let line = format!("webview {message}");
    match level.as_str() {
        "error" => logger::error(&line),
        "warn" => logger::warn(&line),
        _ => logger::info(&line),
    }
}

#[tauri::command]
pub(crate) fn log_file_path() -> Option<String> {
    logger::log_path().map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
pub(crate) fn open_log_folder() -> Result<String, String> {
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

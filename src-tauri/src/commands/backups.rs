use super::*;
use store::backups::{self, Snapshot};

#[tauri::command]
pub(crate) async fn list_backups() -> Result<Vec<Snapshot>, String> {
    tauri::async_runtime::spawn_blocking(|| backups::list(&store::app_data_dir()?))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn create_backup() -> Result<Snapshot, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let _guard = ScrapeRunGuard::acquire().map_err(|_| "请等待刮削结束后再备份")?;
        let info = store::exclusive(|conn, root| backups::create(conn, root, false))?;
        logger::info(&format!(
            "snapshot saved movies={} covers={}",
            info.movies, info.covers
        ));
        Ok(info)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn restore_backup(app: tauri::AppHandle, id: String) -> Result<Snapshot, String> {
    if app.get_webview_window(VERIFY_WINDOW_LABEL).is_some() {
        return Err("请先关闭验证窗口".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = ScrapeRunGuard::acquire().map_err(|_| "请等待刮削结束后再恢复")?;
        let safety = store::exclusive(|conn, root| backups::restore(conn, root, &id))?;
        logger::info(&format!("snapshot restored, safety snapshot={}", safety.id));
        Ok(safety)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) fn open_backup_folder(app: tauri::AppHandle) -> Result<(), String> {
    let dir = backups::folder(&store::app_data_dir()?)?;
    app.opener()
        .open_path(
            strip_verbatim_prefix(dir).to_string_lossy().into_owned(),
            None::<&str>,
        )
        .map_err(|e| e.to_string())
}

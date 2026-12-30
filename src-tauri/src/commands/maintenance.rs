use super::*;

#[tauri::command]
pub(crate) fn pending_files(library_id: i64) -> Result<Vec<store::PendingFile>, String> {
    let conn = store::open_app()?;
    store::pending_files(&conn, library_id)
}

#[tauri::command]
pub(crate) fn find_matches(code: String) -> Result<Vec<store::MatchChoice>, String> {
    let conn = store::open_app()?;
    store::find_matches(&conn, &code)
}

#[tauri::command]
pub(crate) fn assign_file(library_id: i64, assignment: store::Assignment) -> Result<i64, String> {
    let conn = store::open_app()?;
    let id = store::assign(&conn, library_id, assignment)?;
    logger::info(&format!("assigned library={library_id} movie={id}"));
    Ok(id)
}

#[tauri::command]
pub(crate) fn configure_file(
    library_id: i64,
    file_id: i64,
    label: String,
    preferred: bool,
) -> Result<(), String> {
    let conn = store::open_app()?;
    store::configure_file(&conn, library_id, file_id, &label, preferred)
}

#[tauri::command]
pub(crate) async fn check_library_files(
    library_id: i64,
) -> Result<Vec<store::MissingFile>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = store::open_app()?;
        store::check_files(&conn, library_id)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn relink_file(
    library_id: i64,
    file_id: i64,
    path: String,
    pending: bool,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = store::open_app()?;
        store::relink(&conn, library_id, file_id, &path, pending)?;
        logger::info(&format!(
            "relinked library={library_id} file={file_id} pending={pending}"
        ));
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn relocate_library(
    library_id: i64,
    path: String,
    commit: bool,
) -> Result<store::Relocation, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = canonical_library_path(&path)?;
        let conn = store::open_app()?;
        let result = store::relocate(&conn, library_id, &path, commit)?;
        if commit {
            logger::info(&format!(
                "relocated library={library_id} paths={} missing={}",
                result.affected, result.missing
            ));
        }
        Ok(result)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) fn get_scan_rules(library_id: i64) -> Result<scanner::ScanRules, String> {
    let conn = store::open_app()?;
    store::load_rules(&conn, library_id)
}

#[tauri::command]
pub(crate) fn set_scan_rules(library_id: i64, rules: scanner::ScanRules) -> Result<(), String> {
    let conn = store::open_app()?;
    store::save_rules(&conn, library_id, rules)
}

#[tauri::command]
pub(crate) fn get_saved_filters(library_id: i64) -> Result<serde_json::Value, String> {
    let conn = store::open_app()?;
    store::saved_filters(&conn, library_id)
}

#[tauri::command]
pub(crate) fn set_saved_filters(library_id: i64, filters: serde_json::Value) -> Result<(), String> {
    let conn = store::open_app()?;
    store::save_filters(&conn, library_id, filters)
}

#[tauri::command]
pub(crate) fn ignore_pending(library_id: i64, file_id: i64, ignored: bool) -> Result<(), String> {
    let conn = store::open_app()?;
    store::ignore_pending(&conn, library_id, file_id, ignored)
}

#[tauri::command]
pub(crate) fn preview_scan_rule(
    rules: scanner::ScanRules,
    sample: String,
) -> Result<String, String> {
    if sample.len() > 4096 {
        return Err("示例路径过长".into());
    }
    let matcher = rules.compile()?;
    let path = std::path::Path::new(sample.trim());
    if !scanner::is_video_path(path) {
        return Err("请填写含视频扩展名的路径".into());
    }
    if matcher.skip_file(path)
        || path
            .ancestors()
            .skip(1)
            .filter_map(|p| p.file_name())
            .any(|p| {
                rules
                    .exclude_folders
                    .iter()
                    .any(|s| s.trim().to_lowercase() == p.to_string_lossy().to_lowercase())
            })
    {
        return Ok("按规则排除".into());
    }
    Ok(match matcher.entry(path).code {
        Some(c) => match c.part {
            Some(p) => format!("{} · 第 {p} 部分", c.code),
            None => c.code,
        },
        None => "未识别番号，将进入待处理".to_owned(),
    })
}

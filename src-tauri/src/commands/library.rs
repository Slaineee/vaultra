use super::*;

/// Windows canonical paths carry a verbatim prefix (`\\?\`) that is useful for
/// the OS but noisy in the library UI. Keep the canonical path for uniqueness
/// checks while storing the friendly form.
pub(crate) fn strip_verbatim_prefix(path: PathBuf) -> PathBuf {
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
pub(crate) fn canonical_library_path(path: &str) -> Result<String, String> {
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

#[derive(Clone, serde::Serialize)]
struct ScanProgress {
    phase: String,
    current: usize,
    total: usize,
    message: String,
}

#[derive(serde::Serialize)]
pub(crate) struct ScanOutcome {
    #[serde(flatten)]
    stats: store::ImportStats,
    complete: bool,
    skipped_entries: usize,
    excluded: usize,
}

#[derive(serde::Serialize)]
pub(crate) struct LibraryDeleteSummary {
    name: String,
    movies_deleted: usize,
    files_deleted: usize,
}

// Only the commands the webview actually calls are registered: any other
// handler is reachable from the renderer and adds attack surface for nothing.
#[tauri::command]
pub(crate) fn add_library(name: String, path: String) -> Result<i64, String> {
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
pub(crate) fn list_libraries() -> Result<Vec<store::Library>, String> {
    let conn = store::open_app()?;
    store::list_libraries(&conn)
}

#[tauri::command]
pub(crate) fn rename_library(library_id: i64, name: String) -> Result<(), String> {
    let conn = store::open_app()?;
    store::rename_library(&conn, library_id, &name)?;
    logger::info(&format!("rename_library id={library_id}"));
    Ok(())
}

#[tauri::command]
pub(crate) fn reorder_libraries(library_ids: Vec<i64>) -> Result<(), String> {
    let conn = store::open_app()?;
    store::reorder_libraries(&conn, &library_ids)?;
    logger::info(&format!("reorder_libraries count={}", library_ids.len()));
    Ok(())
}

#[tauri::command]
pub(crate) async fn delete_library(library_id: i64) -> Result<LibraryDeleteSummary, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = store::open_app()?;
        let deleted = store::delete_library(&conn, library_id)?;
        let mut covers_removed = 0usize;
        for cover in &deleted.cover_paths {
            covers_removed += remove_cover_files(&conn,cover);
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
pub(crate) async fn validate_library_folder(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || canonical_library_path(&path))
        .await
        .map_err(|error| format!("检查文件夹任务异常结束：{error}"))?
}

/// Scanning only walks the folder tree, parses codes from file names and writes
/// to SQLite, so it runs on the blocking pool: as a synchronous command the walk
/// would still freeze the window.
#[tauri::command]
pub(crate) async fn scan_library(
    app: tauri::AppHandle,
    library_id: i64,
) -> Result<ScanOutcome, String> {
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
    let rules = store::load_rules(&conn, library_id)?.compile()?;
    let report = scanner::scan_with_rules(&library.path, &rules)?;
    if store::get_library(&conn, library_id)?.path != library.path {
        return Err("扫描期间目录已更改，请重新扫描".into());
    }
    let files = report.files;
    let total = files.len();
    let _ = app.emit(
        "scan-progress",
        ScanProgress {
            phase: "importing".to_string(),
            current: 0,
            total,
            message: "正在导入".to_string(),
        },
    );
    // Thousands of individual updates can overwhelm WebView2's event queue.
    let mut last_update = std::time::Instant::now();
    let stats = store::import_scan_with_progress(&conn, library_id, &files, |current, total| {
        if current != total && last_update.elapsed().as_millis() < 60 {
            return;
        }
        last_update = std::time::Instant::now();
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

    // Preserve links to unavailable media. Health checks can relink them
    // after a drive change, without discarding the user's metadata.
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
        "scan done library={library_id} complete={} skipped={} matched={} unmatched={} identified_movies={} movies_created={} files_inserted={} conflicts={}",
        report.complete,
        report.skipped_entries,
        stats.matched,
        stats.unmatched,
        stats.identified_movies,
        stats.movies_created,
        stats.files_inserted,
        stats.conflicts
    ));
    Ok(ScanOutcome {
        stats,
        complete: report.complete,
        skipped_entries: report.skipped_entries,
        excluded: report.excluded,
    })
}

#[tauri::command]
pub(crate) async fn add_video_files(
    library_id: i64,
    paths: Vec<String>,
) -> Result<ScanOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || add_video_files_blocking(library_id, &paths))
        .await
        .map_err(|error| format!("添加视频任务异常结束：{error}"))?
}

fn add_video_files_blocking(library_id: i64, paths: &[String]) -> Result<ScanOutcome, String> {
    let conn = store::open_app()?;
    logger::info(&format!(
        "add_video_files library={library_id} count={} first={:?}",
        paths.len(),
        paths.first()
    ));
    let result = import_selected(&conn, library_id, paths)?;
    logger::info(&format!(
        "add_video_files done matched={} unmatched={} files_inserted={} skipped={} conflicts={}",
        result.stats.matched,
        result.stats.unmatched,
        result.stats.files_inserted,
        result.skipped_entries,
        result.stats.conflicts
    ));
    Ok(result)
}

/// One non-video in a mixed Windows drop should not discard the valid files.
/// Keep the actionable error for a bad single path.
fn import_selected(
    conn: &rusqlite::Connection,
    library_id: i64,
    paths: &[String],
) -> Result<ScanOutcome, String> {
    let rules = store::load_rules(conn, library_id)?.compile()?;
    let mut files = Vec::with_capacity(paths.len());
    let mut first_error = None;
    let mut skipped_entries = 0;
    let mut seen = std::collections::HashSet::new();
    for path in paths {
        match scanner::scan_selected(path, &rules) {
            Ok(file) if seen.insert(file.path.to_lowercase()) => files.push(file),
            Ok(_) => {}
            Err(error) => {
                if skipped_entries < 8 {
                    logger::warn(&format!(
                        "import skipped library={library_id} path={path} error={error}"
                    ));
                }
                skipped_entries += 1;
                first_error.get_or_insert(error);
            }
        }
    }
    if files.is_empty() {
        return Err(first_error.unwrap_or_else(|| "请选择视频文件".into()));
    }
    Ok(ScanOutcome {
        stats: store::import_scan(conn, library_id, &files)?,
        complete: skipped_entries == 0,
        skipped_entries,
        excluded: 0,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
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
    fn accepts_valid_members_of_a_mixed_drop_once() {
        let root = store::TestRoot::create();
        let db = rusqlite::Connection::open_in_memory().unwrap();
        store::migrate(&db).unwrap();
        let library = store::add_library(&db, "Test", root.0.to_str().unwrap()).unwrap();
        let paths = ["ABC-001.mp4", "other.mkv", "notes.txt", "ABC-001.mp4"].map(|name| {
            let file = root.0.join(name);
            fs::write(&file, b"untouched").unwrap();
            file.to_str().unwrap().to_owned()
        });
        let result = import_selected(&db, library, &paths).unwrap();
        assert!(!result.complete);
        assert_eq!(
            (
                result.stats.matched,
                result.stats.unmatched,
                result.skipped_entries
            ),
            (1, 1, 1)
        );
        assert!(import_selected(&db, library, &paths[2..3]).is_err());
        for path in paths {
            assert_eq!(fs::read(path).unwrap(), b"untouched");
        }
    }
    #[test]
    fn serializes_scan_outcome_with_flat_import_stats() {
        let outcome = ScanOutcome {
            stats: store::ImportStats {
                matched: 2,
                unmatched: 1,
                movies_created: 1,
                files_inserted: 2,
                conflicts: 0,
                ignored: 0,
                identified_movies: 1,
            },
            complete: false,
            skipped_entries: 3,
            excluded: 2,
        };
        let json = serde_json::to_value(outcome).unwrap();

        assert_eq!(json["identified_movies"], 1);
        assert_eq!(json["matched"], 2);
        assert_eq!(json["complete"], false);
        assert_eq!(json["skipped_entries"], 3);
        assert_eq!(json["excluded"], 2);
    }
}

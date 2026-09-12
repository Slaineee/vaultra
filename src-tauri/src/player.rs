use std::path::Path;
use std::process::Command;

use crate::store;

/// Open a movie with the system default player.
///
/// This is an M1-level implementation: it opens the ordered local file paths
/// and records `watched_at`. A configurable player path can replace the
/// system-default `cmd /C start` command later without changing the Tauri
/// command signature.
pub fn open_movie(movie_id: i64) -> Result<String, String> {
    let conn = store::open_app()?;
    let files = store::get_movie_files(&conn, movie_id)?;
    if files.is_empty() {
        return Err("该影片没有已入库的视频文件".to_string());
    }

    let mut opened = 0;
    let mut missing = Vec::new();

    for file in &files {
        let path = Path::new(&file.path);
        if !path.exists() {
            missing.push(file.path.clone());
            continue;
        }

        Command::new("cmd")
            .args(["/C", "start", "", path.to_str().unwrap_or_default()])
            .spawn()
            .map_err(|error| format!("无法启动系统播放器：{error}"))?;
        opened += 1;
    }

    if opened == 0 {
        return Err(format!("以下文件不存在：{}", missing.join("、")));
    }

    store::mark_watched(&conn, movie_id)?;
    Ok(format!("已打开 {opened} 个文件"))
}

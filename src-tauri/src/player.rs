use crate::store;
use std::path::Path;
use tauri_plugin_opener::OpenerExt;

/// Open a movie with the system default player.
///
/// The files are handed to the shell through tauri-plugin-opener, not through
/// "cmd /C start": a path is data, and going through cmd.exe would let
/// characters such as "&" inside a file name break out of the command line.
pub fn open_movie(app: &tauri::AppHandle, movie_id: i64) -> Result<String, String> {
    let conn = store::open_app()?;
    let files = store::get_movie_files(&conn, movie_id)?;
    if files.is_empty() {
        return Err("该影片没有已入库的视频文件".to_string());
    }

    let mut opened = 0;
    let mut missing = Vec::new();
    let mut failed = Vec::new();

    for file in &files {
        let path = Path::new(&file.path);
        if !path.exists() {
            missing.push(file.path.clone());
            continue;
        }
        // The row comes from the database, so it is not trusted to be a video:
        // handing an arbitrary path to the shell would launch it as a program.
        if !crate::scanner::is_video_path(path) {
            crate::logger::warn(&format!(
                "refusing to open a path that is not a video: {}",
                file.path
            ));
            failed.push(file.path.clone());
            continue;
        }
        match app.opener().open_path(file.path.clone(), None::<&str>) {
            Ok(()) => opened += 1,
            Err(error) => {
                crate::logger::warn(&format!("opening the system player failed: {error}"));
                failed.push(file.path.clone());
            }
        }
    }

    if opened == 0 {
        if !missing.is_empty() {
            return Err(format!("以下文件不存在：{}", missing.join("、")));
        }
        return Err(format!("无法启动系统播放器：{}", failed.join("、")));
    }

    if !missing.is_empty() {
        crate::logger::warn(&format!(
            "{} file(s) of movie {movie_id} are missing",
            missing.len()
        ));
    }

    Ok(format!("已打开 {opened} 个文件"))
}

use crate::store;
use rusqlite::Connection;
use std::path::Path;
use tauri_plugin_opener::OpenerExt;

/// Open a movie with the system default player.
///
/// The files are handed to the shell through tauri-plugin-opener, not through
/// "cmd /C start": a path is data, and going through cmd.exe would let
/// characters such as "&" inside a file name break out of the command line.
pub fn open_movie(
    app: &tauri::AppHandle,
    movie_id: i64,
    library_id: i64,
) -> Result<String, String> {
    let conn = store::open_app()?;
    let files = store::get_movie_files(&conn, movie_id, library_id)?;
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

/// Open exactly one library-scoped file.
pub fn open_movie_file(
    app: &tauri::AppHandle,
    file_id: i64,
    library_id: i64,
) -> Result<String, String> {
    let conn = store::open_app()?;
    let path = resolve_playable_file(&conn, file_id, library_id)?;
    app.opener()
        .open_path(path.clone(), None::<&str>)
        .map_err(|error| format!("无法启动系统播放器：{error}"))?;
    crate::logger::info(&format!(
        "single movie file opened id={file_id} library={library_id}"
    ));
    Ok(path)
}

fn resolve_playable_file(
    conn: &Connection,
    file_id: i64,
    library_id: i64,
) -> Result<String, String> {
    let file = store::get_movie_file(conn, file_id, library_id)?
        .ok_or_else(|| "当前影片库中找不到该文件".to_string())?;
    let path = Path::new(&file.path);
    if !path.exists() {
        return Err(format!("文件不存在：{}", file.path));
    }
    if !crate::scanner::is_video_path(path) {
        crate::logger::warn(&format!(
            "refusing to open a path that is not a video: {}",
            file.path
        ));
        return Err(format!("不是受支持的视频文件：{}", file.path));
    }
    Ok(file.path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::params;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn resolves_only_the_requested_library_file_and_validates_it() {
        let conn = Connection::open_in_memory().unwrap();
        store::migrate(&conn).unwrap();
        let first = store::add_library(&conn, "First", r"E:\First").unwrap();
        let second = store::add_library(&conn, "Second", r"F:\Second").unwrap();
        let movie_id = {
            conn.execute("INSERT INTO movies (code) VALUES ('ABC-123')", [])
                .unwrap();
            conn.query_row("SELECT id FROM movies WHERE code = 'ABC-123'", [], |row| {
                row.get::<_, i64>(0)
            })
            .unwrap()
        };

        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir =
            std::env::temp_dir().join(format!("vaultra-player-{}-{stamp}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let valid = dir.join("ABC-123.mp4");
        let valid_second = dir.join("ABC-123-second.mp4");
        let not_video = dir.join("ABC-123.txt");
        let missing = dir.join("missing.mp4");
        std::fs::write(&valid, b"video").unwrap();
        std::fs::write(&valid_second, b"video").unwrap();
        std::fs::write(&not_video, b"text").unwrap();

        conn.execute(
            "INSERT INTO files (movie_id, library_id, path) VALUES
                (?1, ?2, ?3), (?1, ?2, ?4), (?1, ?2, ?5), (?1, ?6, ?7)",
            params![
                movie_id,
                first,
                valid.to_string_lossy(),
                not_video.to_string_lossy(),
                missing.to_string_lossy(),
                second,
                valid_second.to_string_lossy()
            ],
        )
        .unwrap();
        let file_id = |library_id: i64, path: &Path| {
            conn.query_row(
                "SELECT id FROM files WHERE library_id = ?1 AND path = ?2",
                params![library_id, path.to_string_lossy()],
                |row| row.get::<_, i64>(0),
            )
            .unwrap()
        };

        assert_eq!(
            resolve_playable_file(&conn, file_id(first, &valid), first).unwrap(),
            valid.to_string_lossy()
        );
        assert!(
            resolve_playable_file(&conn, file_id(first, &not_video), first)
                .unwrap_err()
                .contains("不是受支持的视频文件")
        );
        assert!(
            resolve_playable_file(&conn, file_id(first, &missing), first)
                .unwrap_err()
                .contains("文件不存在")
        );
        assert!(
            resolve_playable_file(&conn, file_id(second, &valid_second), first)
                .unwrap_err()
                .contains("找不到")
        );

        let _ = std::fs::remove_dir_all(&dir);
    }
}

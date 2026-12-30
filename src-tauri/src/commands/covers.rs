use super::*;

/// Delete a cover file.
///
/// Removal must not leave orphans behind in `data/covers`, but it must also
/// never touch anything outside that folder: the path is resolved and checked
/// against the covers directory first.
pub(crate) fn remove_cover_files(conn: &rusqlite::Connection, cover_path: &str) -> usize {
    let Ok(data_dir) = store::app_data_dir() else {
        return 0;
    };
    let Ok(resolved) = artwork::checked_file(&data_dir, cover_path) else {
        return 0;
    };
    // Legacy versions could share a single physical file after a code edit.
    let Some(key) = artwork::relative(cover_path) else {
        return 0;
    };
    let referenced = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM movies WHERE cover_portrait=?1 COLLATE NOCASE
            OR cover_landscape=?1 COLLATE NOCASE)",
            [&key],
            |r| r.get::<_, bool>(0),
        )
        .unwrap_or(true);
    if referenced {
        return 0;
    }
    if fs::remove_file(&resolved).is_ok() {
        1
    } else {
        0
    }
}

/// Stored cover path, or None when the slot is empty.
pub(crate) fn stored_cover_path(value: &Option<String>) -> Option<String> {
    value
        .as_deref()
        .map(str::trim)
        .filter(|path| !path.is_empty())
        .map(str::to_string)
}

/// True when the slot points at a file that is not on disk any more.
#[cfg(test)]
fn dead_cover_path(value: &Option<String>) -> bool {
    match stored_cover_path(value) {
        Some(path) => !artwork::exists(&path),
        None => false,
    }
}

/// A slot needs a download when it is empty or its file disappeared.
pub(crate) fn cover_slot_needs_download(value: &Option<String>) -> bool {
    match stored_cover_path(value) {
        Some(path) => !artwork::exists(&path),
        None => true,
    }
}

/// The previous cover file a successful scrape has to delete.
///
/// Only a slot that produced a *different* file may lose its old one: a scrape
/// that found the cover already filled, or that failed to download a
/// replacement, must never delete the file the database still points at.
pub(crate) fn replaced_cover_file<'a>(
    previous: Option<&'a str>,
    produced: Option<&'a str>,
) -> Option<&'a str> {
    match (previous, produced) {
        (Some(previous), Some(produced)) if previous != produced => Some(previous),
        _ => None,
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

/// Open one stored cover with the system image viewer.
#[tauri::command]
pub(crate) fn open_cover_file(
    app: tauri::AppHandle,
    movie_id: i64,
    kind: String,
) -> Result<String, String> {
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
    let resolved = artwork::checked_file(&store::app_data_dir()?, &path)
        .map_err(|e| format!("无法读取{label}封面。{e}"))?;
    let path = strip_verbatim_prefix(resolved)
        .to_string_lossy()
        .into_owned();
    app.opener()
        .open_path(path.clone(), None::<&str>)
        .map_err(|error| format!("无法打开封面：{error}"))?;
    logger::info(&format!(
        "cover opened kind={} movie={movie_id}",
        cover_kind.suffix()
    ));
    Ok(path)
}

#[tauri::command]
pub(crate) async fn set_movie_cover(
    movie_id: i64,
    kind: String,
    source_path: Option<String>,
) -> Result<Option<String>, String> {
    // Copying the cover and checking its dimensions touches the disk, so this
    // belongs on the blocking pool rather than the main thread.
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
    let staged = if let Some(source) = source_path.filter(|s| !s.trim().is_empty()) {
        let file = Path::new(&source);
        if !file.is_file() {
            return Err("图片不存在".into());
        }
        Some(artwork::Staged::from_bytes(
            &store::app_data_dir()?,
            movie_id,
            cover_kind,
            &media::read_cover(file)?,
        )?)
    } else {
        None
    };
    let key = staged.as_ref().map(|file| file.key().to_string());
    let old = store::write_manual_cover(&conn, movie_id, cover_kind, key.as_deref())?;
    if let Some(file) = staged {
        file.publish();
    }
    if let Some(old) = old {
        remove_cover_files(&conn, &old);
    }
    logger::info(&format!(
        "manual cover movie={movie_id} slot={kind} saved={}",
        key.is_some()
    ));
    Ok(artwork::for_view(key))
}

#[tauri::command]
pub(crate) fn set_movie_locks(movie_id: i64, fields: Vec<String>) -> Result<(), String> {
    let conn = store::open_app()?;
    store::set_locks(&conn, movie_id, &fields)
}

/// Serve a cover as an inline data URL.
///
/// The asset protocol is the fast path for the wall; this command is the
/// fallback for the (rare) case where the webview cannot load an asset URL.
/// The path is validated against `data/covers`, so it can never be used to
/// read arbitrary files.
#[tauri::command]
pub(crate) async fn read_cover_data_url(
    app: tauri::AppHandle,
    path: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || read_cover_data_url_blocking(&app, path))
        .await
        .map_err(|error| format!("读取封面任务异常结束：{error}"))?
}

fn read_cover_data_url_blocking(app: &tauri::AppHandle, path: String) -> Result<String, String> {
    let resolved = artwork::checked_file(&store::app_data_dir()?, &path)
        .map_err(|err| format!("无法读取封面。{err}"))?;
    let scope_allows = app.asset_protocol_scope().is_allowed(&resolved);
    logger::warn(&format!(
        "cover served inline path={} asset_scope_allowed={scope_allows}",
        resolved.display()
    ));

    let bytes = media::read_cover(&resolved)?;
    Ok(format!(
        "data:{};base64,{}",
        cover_mime(&resolved),
        base64_encode(&bytes)
    ))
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

        let root = store::TestRoot::create();
        let dir = root.0.join("covers");
        let file = dir.join("cover.jpg");
        std::fs::write(&file, b"image").unwrap();
        let present = Some(file.to_string_lossy().to_string());
        assert!(!dead_cover_path(&present));
        assert!(!cover_slot_needs_download(&present));
        assert_eq!(stored_cover_path(&present), present);
        let outside = root.0.join("outside.jpg");
        fs::write(&outside, b"synthetic").unwrap();
        assert!(!artwork::exists(outside.to_str().unwrap()));
    }
}

//! A complete snapshot is published by a directory rename. A restore stages
//! fresh immutable images before a single SQLite backup commit to the live DB.
use super::*;
use crate::{artwork, media};
use rusqlite::backup::{Backup, StepResult};

#[derive(Serialize, serde::Deserialize, Debug)]
pub struct Snapshot {
    pub id: String,
    pub created_at: i64,
    pub movies: i64,
    pub covers: usize,
    pub missing: usize,
    pub automatic: bool,
    pub schema: i64,
}

fn io_err(e: std::io::Error) -> String {
    format!("无法读写备份。{e}")
}

fn copy_db(from: &Connection, to: &mut Connection) -> Db<()> {
    let backup = Backup::new(from, to).map_err(db_err)?;
    match backup.step(-1).map_err(db_err)? {
        StepResult::Done => Ok(()),
        _ => Err("数据库忙，已取消备份或恢复".into()),
    }
}

pub fn folder(root: &Path) -> Db<PathBuf> {
    let base = root.join("backups");
    fs::create_dir_all(&base).map_err(io_err)?;
    let canonical = fs::canonicalize(root).map_err(io_err)?.join("backups");
    if fs::canonicalize(&base).map_err(io_err)? != canonical {
        return Err("备份目录指向外部位置".into());
    }
    Ok(canonical)
}

fn read_snapshot(base: &Path, id: &str) -> Db<Snapshot> {
    if !id.starts_with("snapshot-") || !id[9..].chars().all(|c| c.is_ascii_digit() || c == '-') {
        return Err("无效的备份编号".into());
    }
    let dir = base.join(id);
    for path in [dir.join("manifest.json"), dir.join("vaultra.db")] {
        if !path.is_file() || fs::canonicalize(&path).map_err(io_err)? != path {
            return Err("备份不完整或路径无效".into());
        }
    }
    let manifest = dir.join("manifest.json");
    if manifest.metadata().map_err(io_err)?.len() > 64 * 1024 {
        return Err("备份清单过大".into());
    }
    let info: Snapshot = serde_json::from_slice(&fs::read(manifest).map_err(io_err)?)
        .map_err(|_| "无法读取备份清单")?;
    if info.id != id {
        return Err("备份编号不一致".into());
    }
    Ok(info)
}

pub fn list(root: &Path) -> Db<Vec<Snapshot>> {
    let base = folder(root)?;
    let mut items = Vec::new();
    for entry in fs::read_dir(&base).map_err(io_err)? {
        let entry = entry.map_err(io_err)?;
        let id = entry.file_name();
        if let Ok(info) = read_snapshot(&base, &id.to_string_lossy()) {
            items.push(info);
        }
    }
    items.sort_by(|a, b| b.id.cmp(&a.id));
    Ok(items)
}

fn images(conn: &Connection) -> Db<Vec<(i64, CoverKind, String)>> {
    let mut result = vec![];
    let mut q = conn
        .prepare("SELECT id,cover_portrait,cover_landscape FROM movies ORDER BY id")
        .map_err(db_err)?;
    let mut rows = q.query([]).map_err(db_err)?;
    while let Some(row) = rows.next().map_err(db_err)? {
        for (i, kind) in [(1, CoverKind::Portrait), (2, CoverKind::Landscape)] {
            if let Some(value) = row.get::<_, Option<String>>(i).map_err(db_err)? {
                let key = artwork::relative(&value)
                    .filter(|s| s == &value)
                    .ok_or("备份中有无效的封面路径")?;
                result.push((row.get(0).map_err(db_err)?, kind, key));
            }
        }
    }
    Ok(result)
}

fn check(conn: &Connection) -> Db<i64> {
    let version = conn
        .pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
        .map_err(db_err)?;
    if version != SCHEMA_VERSION {
        return Err(format!("备份版本 v{version} 与当前版本不兼容"));
    }
    let ok: String = conn
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(db_err)?;
    if ok != "ok"
        || conn
            .prepare("PRAGMA foreign_key_check")
            .map_err(db_err)?
            .exists([])
            .map_err(db_err)?
    {
        return Err("备份未通过完整性校验".into());
    }
    // Reject foreign SQLite databases even if the version number matches.
    let expected = Connection::open_in_memory().map_err(db_err)?;
    migrate(&expected)?;
    for table in [
        "libraries",
        "movies",
        "files",
        "settings",
        "unmatched_files",
        "movie_tags",
        "movie_actors",
        "actors",
        "series",
        "studios",
        "tags",
        "images",
        "tasks",
        "task_items",
        "scrape_cache",
    ] {
        let columns = |db: &Connection| -> Db<Vec<String>> {
            let mut stmt = db
                .prepare("SELECT name FROM pragma_table_info(?1)")
                .map_err(db_err)?;
            let rows = stmt.query_map([table], |r| r.get(0)).map_err(db_err)?;
            rows.collect::<Result<_>>().map_err(db_err)
        };
        let present = columns(conn)?;
        if columns(&expected)?.iter().any(|c| !present.contains(c)) {
            return Err(format!("备份缺少数据表或字段。{table}"));
        }
    }
    if conn
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE type IN ('trigger','view')",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map_err(db_err)?
        != 0
    {
        return Err("备份含有不支持的数据库对象".into());
    }
    conn.query_row("SELECT count(*) FROM movies", [], |r| r.get(0))
        .map_err(db_err)
}

fn scrub(conn: &Connection) -> Db<()> {
    conn.execute_batch("DELETE FROM settings WHERE key IN ('scrape_cookie_javlibrary','scrape_cookie_javlibrary_at','scrape_proxy');
       DELETE FROM scrape_cache;
       UPDATE tasks SET status='interrupted' WHERE status='running';").map_err(db_err)
}

pub fn create(conn: &Connection, root: &Path, automatic: bool) -> Db<Snapshot> {
    let base = folder(root)?;
    let id = format!("snapshot-{}", unique_key());
    let tmp = base.join(format!(".partial-{id}"));
    let mut snapshot = Connection::open_in_memory().map_err(db_err)?;
    copy_db(conn, &mut snapshot)?;
    scrub(&snapshot)?;
    fs::create_dir(&tmp).map_err(io_err)?;
    let save = || -> Db<Snapshot> {
        fs::create_dir(tmp.join("covers")).map_err(io_err)?;
        let mut info = Snapshot {
            id: id.clone(),
            created_at: unix_seconds(),
            movies: check(&snapshot)?,
            covers: 0,
            missing: 0,
            automatic,
            schema: SCHEMA_VERSION,
        };
        for (movie, kind, key) in images(&snapshot)? {
            let mut saved = false;
            if root.join(&key).try_exists().map_err(io_err)? {
                let src = artwork::checked_file(root, &key)?;
                if src.metadata().map_err(io_err)?.len() <= media::MAX_COVER_BYTES {
                    let bytes = media::read_cover(&src)?;
                    if media::validate_cover(&bytes).is_ok() {
                        fs::write(tmp.join(&key), &bytes).map_err(io_err)?;
                        saved = true;
                    }
                }
            }
            if saved {
                info.covers += 1;
            } else {
                // Keep the live record intact. A missing or corrupt image
                // must not make the whole snapshot impossible to restore.
                info.missing += 1;
                write_manual_cover(&snapshot, movie, kind, None)?;
            }
        }
        snapshot
            .execute(
                "VACUUM INTO ?1",
                [tmp.join("vaultra.db").to_string_lossy().as_ref()],
            )
            .map_err(db_err)?;
        fs::write(
            tmp.join("manifest.json"),
            serde_json::to_vec_pretty(&info).map_err(|e| e.to_string())?,
        )
        .map_err(io_err)?;
        fs::rename(&tmp, base.join(&id)).map_err(io_err)?;
        Ok(info)
    };
    let result = save();
    if result.is_err() {
        let _ = fs::remove_dir_all(tmp);
    }
    result
}

pub fn restore(conn: &mut Connection, root: &Path, id: &str) -> Db<Snapshot> {
    let base = folder(root)?;
    let info = read_snapshot(&base, id)?;
    let dir = base.join(id);
    let source = Connection::open_with_flags(
        dir.join("vaultra.db"),
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .map_err(db_err)?;
    let mut staged = Connection::open_in_memory().map_err(db_err)?;
    copy_db(&source, &mut staged)?;
    let count = check(&staged)?;
    let keys = images(&staged)?;
    if count != info.movies || keys.len() != info.covers || info.schema != SCHEMA_VERSION {
        return Err("备份与清单不一致，已取消恢复".into());
    }
    scrub(&staged)?;
    let mut files = Vec::new();
    for (movie, kind, key) in keys {
        let path = artwork::checked_file(&dir, &key)?;
        let item = artwork::Staged::from_bytes(root, movie, kind, &media::read_cover(&path)?)?;
        set_movie_cover(&staged, movie, kind, Some(item.key()))?;
        files.push(item);
    }
    // Never overwrite the active library if its safety snapshot failed.
    let old = images(conn)?;
    let saved = create(conn, root, true)?;
    copy_db(&staged, conn)?;
    for file in files {
        file.publish();
    }
    for (_, _, key) in old {
        // Leave an unreadable original alone if the safety copy skipped it.
        if !base.join(&saved.id).join(&key).is_file() {
            continue;
        }
        if let Ok(path) = artwork::checked_file(root, &key) {
            let _ = fs::remove_file(path);
        }
    }
    Ok(saved)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unreadable_images_do_not_poison_a_snapshot_or_mutate_the_live_library() {
        let root = TestRoot::create();
        let mut db = Connection::open(root.0.join("vaultra.db")).unwrap();
        migrate(&db).unwrap();
        let id = new_movie(&db, "TEST-002", false).unwrap();
        let lost = "covers/missing.png";
        let broken = "covers/broken.jpg";
        fs::write(root.0.join(broken), b"incomplete").unwrap();
        write_manual_cover(&db, id, CoverKind::Portrait, Some(lost)).unwrap();
        write_manual_cover(&db, id, CoverKind::Landscape, Some(broken)).unwrap();
        let snapshot = create(&db, &root.0, false).unwrap();
        assert_eq!((snapshot.missing, snapshot.covers), (2, 0));
        let live = get_movie(&db, id).unwrap();
        assert_eq!(live.locked_fields.len(), 2);
        assert_eq!(live.cover_landscape.as_deref(), Some(broken));
        let safety = restore(&mut db, &root.0, &snapshot.id).unwrap();
        assert_eq!(safety.missing, 2);
        let restored = get_movie(&db, id).unwrap();
        assert!(restored.locked_fields.is_empty());
        assert!(restored.cover_portrait.is_none() && restored.cover_landscape.is_none());
        assert!(root.0.join(broken).is_file());
    }

    #[test]
    fn wal_snapshot_restores_portably_and_corruption_does_not_change_live_data() {
        let root = std::env::temp_dir().join(unique_key());
        fs::create_dir_all(&root).unwrap();
        let mut db = Connection::open(root.join("vaultra.db")).unwrap();
        migrate(&db).unwrap();
        let id = new_movie(&db, "TEST-005", false).unwrap();
        let mut buffer = std::io::Cursor::new(Vec::new());
        image::RgbImage::new(3, 4)
            .write_to(&mut buffer, image::ImageFormat::Png)
            .unwrap();
        let file =
            artwork::Staged::from_bytes(&root, id, CoverKind::Portrait, &buffer.into_inner())
                .unwrap();
        let original = file.key().to_owned();
        write_manual_cover(&db, id, CoverKind::Portrait, Some(&original)).unwrap();
        file.publish();
        save_scrape_cookie(&db, "synthetic secret").unwrap();
        set_ui_setting(&db, "scrape_proxy", "http://localhost:4321").unwrap();
        let info = create(&db, &root, false).unwrap();
        assert_eq!(info.covers, 1);
        assert_eq!(list(&root).unwrap().len(), 1);
        let snapshot = root.join("backups").join(&info.id);
        {
            let copy = Connection::open(snapshot.join("vaultra.db")).unwrap();
            let settings = get_ui_settings(&copy).unwrap();
            assert!(
                settings.scrape_cookie_javlibrary.is_empty() && settings.scrape_proxy.is_empty()
            );
        }
        new_movie(&db, "SECOND-002", false).unwrap();
        let safety = restore(&mut db, &root, &info.id).unwrap();
        assert_eq!(safety.movies, 2);
        assert_eq!(list_movies(&db, None, None).unwrap().len(), 1);
        let movie = get_movie(&db, id).unwrap();
        assert_eq!(movie.locked_fields, ["cover_portrait"]);
        let current = movie.cover_portrait.unwrap();
        assert_ne!(current, original);
        assert!(root.join(&current).is_file());
        assert!(!root.join(&original).exists());
        fs::write(snapshot.join(&original), b"corrupt").unwrap();
        assert!(restore(&mut db, &root, &info.id).is_err());
        assert!(restore(&mut db, &root, "../backups").is_err());
        assert!(root.join(current).is_file());
        restore(&mut db, &root, &safety.id).unwrap();
        assert_eq!(list_movies(&db, None, None).unwrap().len(), 2);
        drop(db);
        fs::remove_dir_all(root).unwrap();
    }
}

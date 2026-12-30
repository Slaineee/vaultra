use super::*;

const BASELINE: &str = include_str!("migrations/001_baseline.sql");

/// Schema version after migrating the rebuilt v1 baseline. Versions 2 through
/// 6 belonged to incompatible development builds before the baseline reset.
pub(crate) const CURRENT: i64 = 7;
pub(super) const SCHEMA_VERSION: i64 = CURRENT;

/// SQLite caps how many variables a single statement may carry; the selection
/// query batches well below that limit.
pub(super) const SQL_PARAMETER_CHUNK: usize = 400;

/// Pragmas that are scoped to one connection and therefore have to be applied
/// again on every open: "foreign_keys" resets per connection, and the busy
/// timeout is what turns a second writer into a short wait instead of an
/// immediate "database is locked".
pub(super) fn configure_connection(conn: &Connection) -> Result<()> {
    conn.busy_timeout(Duration::from_secs(5))?;
    conn.execute_batch("PRAGMA foreign_keys = ON;")?;
    Ok(())
}

/// Bring one database to SCHEMA_VERSION.
///
/// Databases that predate the rebuilt baseline are rejected before anything is
/// written, so an old file is never silently reused with the new schema.
pub fn migrate(conn: &Connection) -> std::result::Result<(), String> {
    // Gate before the schema batch and the WAL switch: an unsupported database
    // must be rejected without being modified.
    let previous: i64 = conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if !matches!(previous, 0 | 1 | SCHEMA_VERSION) {
        return Err(format!(
            "数据库版本不受支持：当前基线为 v{SCHEMA_VERSION}，数据文件为 v{previous}。\
             已保留原文件，请用对应版本打开或从兼容备份恢复。"
        ));
    }

    if previous == 1 {
        if let Some(path) = conn.path().filter(|p| !p.is_empty()) {
            let backup =
                Path::new(path).with_extension(format!("before-v{CURRENT}-{}.db", unique_key()));
            conn.execute("VACUUM INTO ?1", [backup.to_string_lossy().as_ref()])
                .map_err(|error| format!("升级前无法备份旧数据库，已取消升级。{error}"))?;
        }
    }
    apply_schema(conn, previous).map_err(|error| format!("升级资料库失败，已保留原数据。{error}"))
}

/// Apply the baseline schema and the connection pragmas.
///
/// WAL matters here because several commands can write at the same time (a
/// batch scrape runs on the async runtime while the UI saves metadata): with the
/// default rollback journal a writer blocks readers, and a second writer fails
/// outright. The journal mode lives in the database file, so this is a one-time
/// switch and a no-op afterwards.
fn apply_schema(conn: &Connection, previous: i64) -> Result<()> {
    configure_connection(conn)?;
    match conn.query_row("PRAGMA journal_mode = WAL", [], |row| {
        row.get::<_, String>(0)
    }) {
        Ok(mode) if mode.eq_ignore_ascii_case("wal") => {
            conn.execute_batch("PRAGMA synchronous = NORMAL;")?;
        }
        // In-memory databases keep their own journal mode.
        Ok(mode) if mode.eq_ignore_ascii_case("memory") => {}
        Ok(mode) => crate::logger::warn(&format!(
            "sqlite journal mode is {mode}, not wal; concurrent writes may fail"
        )),
        Err(error) => crate::logger::warn(&format!("enabling sqlite wal failed: {error}")),
    }

    if previous == SCHEMA_VERSION {
        return Ok(());
    }
    // SQLite requires FK enforcement disabled outside the transaction when
    // replacing a referenced table. Validate all references before committing.
    conn.pragma_update(None, "foreign_keys", false)?;
    let result = upgrade_baseline(conn);
    conn.pragma_update(None, "foreign_keys", true)?;
    result
}

fn upgrade_baseline(conn: &Connection) -> Result<()> {
    let tx = rusqlite::Transaction::new_unchecked(conn, rusqlite::TransactionBehavior::Immediate)?;
    if tx.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))? == CURRENT {
        return Ok(());
    }
    tx.execute_batch(BASELINE)?;
    tx.execute_batch(include_str!("migrations/007_library.sql"))?;
    for table in ["files", "unmatched_files"] {
        let rows = {
            let mut q = tx.prepare(&format!(
                "SELECT f.id, f.path, l.path FROM {table} f
                 LEFT JOIN libraries l ON f.library_id=l.id"
            ))?;
            let rows = q.query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?,
                ))
            })?;
            rows.collect::<Result<Vec<_>>>()?
        };
        let mut update = tx.prepare(&format!(
            "UPDATE {table} SET relative_path=?1,path_key=?2 WHERE id=?3"
        ))?;
        let mut part = tx.prepare("UPDATE files SET part=?1 WHERE id=?2")?;
        for (id, path, root) in rows {
            let relative = root.as_ref().and_then(|dir| relative_video(dir, &path));
            update.execute(params![relative, path_index(&path), id])?;
            if table == "files" {
                let name = path.rsplit(['\\', '/']).next().unwrap_or("");
                if let Some(n) = crate::scanner::parse_video_code(name).and_then(|c| c.part) {
                    part.execute(params![n, id])?;
                }
            }
        }
    }
    for column in ["cover_portrait", "cover_landscape"] {
        let mut statement = tx.prepare(&format!(
            "SELECT id,{column} FROM movies WHERE {column} IS NOT NULL"
        ))?;
        let pairs = statement
            .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?
            .collect::<Result<Vec<_>>>()?;
        for (id, old) in pairs {
            if let Some(relative) = crate::artwork::relative(&old) {
                // The old format did not record the provenance of covers.
                // Default to retaining them until the user unlocks the slot.
                let old: Option<String> =
                    tx.query_row("SELECT locked_fields FROM movies WHERE id=?1", [id], |r| {
                        r.get(0)
                    })?;
                let mut locks: Vec<String> = old
                    .as_deref()
                    .and_then(|raw| serde_json::from_str(raw).ok())
                    .unwrap_or_default();
                if !locks.iter().any(|k| k == column) {
                    locks.push(column.into());
                }
                tx.execute(
                    "UPDATE movies SET locked_fields=?1 WHERE id=?2",
                    params![serde_json::json!(locks).to_string(), id],
                )?;
                tx.execute(
                    &format!("UPDATE movies SET {column}=?1 WHERE id=?2"),
                    params![relative, id],
                )?;
            } else {
                tx.execute(
                    &format!("UPDATE movies SET {column}=NULL WHERE id=?1"),
                    [id],
                )?;
            }
        }
    }
    if tx.prepare("PRAGMA foreign_key_check")?.exists([])? {
        return Err(rusqlite::Error::InvalidQuery);
    }
    tx.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    tx.commit()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn upgrade_preserves_ids_joins_and_rebases_covers_with_a_private_safety_copy() {
        let root = std::env::temp_dir().join(unique_key());
        fs::create_dir_all(&root).unwrap();
        let conn = Connection::open(root.join("vaultra.db")).unwrap();
        conn.execute_batch(BASELINE).unwrap();
        conn.execute_batch(r"INSERT INTO libraries(id,name,path) VALUES(2,'test','E:\library');
        INSERT INTO movies(id,code,title,cover_portrait) VALUES(7,'ABC-007','fixture','D:\old\data\covers\ABC-007_portrait.jpg');
        INSERT INTO files(id,movie_id,library_id,path) VALUES(80,7,2,'E:\library\ABC-007-CD1.mp4');
        UPDATE sqlite_sequence SET seq=77 WHERE name='movies';
        INSERT INTO actors(id,name) VALUES(14,'fixture actor');
        INSERT INTO movie_actors(movie_id,actor_id) VALUES(7,14);
        PRAGMA user_version=1;").unwrap();
        migrate(&conn).unwrap();
        migrate(&conn).unwrap();
        let m = get_movie(&conn, 7).unwrap();
        assert_eq!(m.actors.as_deref(), Some("fixture actor"));
        assert_eq!(
            m.cover_portrait.as_deref(),
            Some("covers/ABC-007_portrait.jpg")
        );
        assert_eq!(get_movie_files(&conn, 7, 2).unwrap()[0].id, 80);
        assert!(m.locked_fields.iter().any(|key| key == "cover_portrait"));
        assert_eq!(get_movie_files(&conn, 7, 2).unwrap()[0].part, Some(1));
        assert_eq!(
            conn.query_row("SELECT relative_path FROM files WHERE id=80", [], |r| {
                r.get::<_, String>(0)
            })
            .unwrap(),
            "ABC-007-CD1.mp4"
        );
        assert!(new_movie(&conn, "ABC-007", false).unwrap() > 77);
        assert_eq!(find_matches(&conn, "abc-007").unwrap().len(), 2);
        assert!(conn
            .pragma_query_value(None, "foreign_keys", |row| row.get::<_, bool>(0))
            .unwrap());
        let copies = fs::read_dir(&root)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().contains("before-v"))
            .collect::<Vec<_>>();
        assert_eq!(copies.len(), 1);
        let original = Connection::open(copies[0].path()).unwrap();
        assert_eq!(
            original
                .pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
        drop(original);
        drop(conn);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn corrupt_v1_foreign_key_rolls_back_the_entire_upgrade() {
        let dir = TestRoot::create();
        let db = Connection::open(dir.0.join("vaultra.db")).unwrap();
        db.execute_batch("PRAGMA foreign_keys=OFF;").unwrap();
        // This test deliberately violates the v1 FK before migration.
        db.execute_batch(BASELINE).unwrap();
        db.execute_batch(
            "INSERT INTO movies (id,code) VALUES (3,'TEST-001');
       INSERT INTO movie_actors(movie_id,actor_id) VALUES (3,404);
       PRAGMA user_version=1;",
        )
        .unwrap();
        assert!(migrate(&db).is_err());
        assert_eq!(
            db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
        assert!(db
            .pragma_query_value(None, "foreign_keys", |r| r.get::<_, bool>(0))
            .unwrap());
        assert_eq!(
            db.query_row("SELECT code FROM movies WHERE id=3", [], |r| r
                .get::<_, String>(0))
                .unwrap(),
            "TEST-001"
        );
        assert_eq!(
            db.query_row(
                "SELECT actor_id FROM movie_actors WHERE movie_id=3",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            404
        );
        assert!(!db
            .prepare("SELECT 1 FROM sqlite_master WHERE name='task_items'")
            .unwrap()
            .exists([])
            .unwrap());
        assert!(db.prepare("SELECT local_only FROM movies").is_err());
        assert!(db
            .execute("INSERT INTO movies (code) VALUES ('TEST-001')", [])
            .is_err());
    }
}

//! Library-scoped file operations. Every mutation is an index edit only.
use super::*;
use crate::scanner;

#[derive(Serialize)]
pub struct PendingFile {
    id: i64,
    path: String,
    file_name: String,
    reason: String,
    ignored: bool,
    suggested_code: Option<String>,
}
pub fn pending_files(conn: &Connection, library: i64) -> Db<Vec<PendingFile>> {
    let mut q = conn
        .prepare(
            "SELECT id,path,file_name,reason,suggested_code,ignored
         FROM unmatched_files WHERE library_id=?1 ORDER BY file_name COLLATE NOCASE,id",
        )
        .map_err(db_err)?;
    let rows = q
        .query_map([library], |r| {
            Ok(PendingFile {
                id: r.get(0)?,
                path: r.get(1)?,
                file_name: r.get(2)?,
                reason: r.get(3)?,
                suggested_code: r.get(4)?,
                ignored: r.get(5)?,
            })
        })
        .map_err(db_err)?;
    rows.collect::<Result<_>>().map_err(db_err)
}

pub fn ignore_pending(conn: &Connection, library: i64, file: i64, ignored: bool) -> Db<()> {
    let changed = conn
        .execute(
            "UPDATE unmatched_files SET ignored=?3 WHERE id=?2 AND library_id=?1",
            params![library, file, ignored],
        )
        .map_err(db_err)?;
    if changed == 0 {
        return Err("待处理文件已变更，请刷新".into());
    }
    Ok(())
}

#[derive(Serialize)]
pub struct MatchChoice {
    pub id: i64,
    code: String,
    title: Option<String>,
    release_date: Option<String>,
    libraries: Option<String>,
    sample_path: Option<String>,
}
pub fn find_matches(conn: &Connection, code: &str) -> Db<Vec<MatchChoice>> {
    let sql = "SELECT m.id,m.code,m.title,m.release_date,
        (SELECT group_concat(DISTINCT l.name) FROM files f JOIN libraries l ON l.id=f.library_id WHERE f.movie_id=m.id),
        (SELECT path FROM files f WHERE f.movie_id=m.id ORDER BY is_primary DESC,id LIMIT 1)
        FROM movies m WHERE m.code=?1 COLLATE NOCASE AND local_only=0 ORDER BY m.id";
    let mut q = conn.prepare(sql).map_err(db_err)?;
    let rows = q
        .query_map([code.trim()], |r| {
            Ok(MatchChoice {
                id: r.get(0)?,
                code: r.get(1)?,
                title: r.get(2)?,
                release_date: r.get(3)?,
                libraries: r.get(4)?,
                sample_path: r.get(5)?,
            })
        })
        .map_err(db_err)?;
    rows.collect::<Result<_>>().map_err(db_err)
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Assignment {
    pub file_id: i64,
    pub pending: bool,
    pub code: String,
    pub existing_id: Option<i64>,
    pub local_only: bool,
}

pub fn assign(conn: &Connection, library: i64, a: Assignment) -> Db<i64> {
    let tx = conn.unchecked_transaction().map_err(db_err)?;
    let (path, old): (String, Option<i64>) = if a.pending {
        let path = tx
            .query_row(
                "SELECT path FROM unmatched_files WHERE id=?1 AND library_id=?2 AND ignored=0",
                params![a.file_id, library],
                |r| r.get(0),
            )
            .optional()
            .map_err(db_err)?
            .ok_or("待处理文件已变更，请刷新")?;
        (path, None)
    } else {
        let (path, movie): (String, i64) = tx
            .query_row(
                "SELECT path,movie_id FROM files WHERE id=?1 AND library_id=?2",
                params![a.file_id, library],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(db_err)?
            .ok_or("找不到要拆分的文件")?;
        let n: i64 = tx
            .query_row(
                "SELECT count(*) FROM files WHERE movie_id=?1",
                [movie],
                |r| r.get(0),
            )
            .map_err(db_err)?;
        if n < 2 {
            return Err("只有一个关联文件，请直接修改影片信息".into());
        }
        (path, Some(movie))
    };
    let file_path = Path::new(&path);
    if !scanner::is_video_path(file_path) {
        return Err("不支持此文件类型".into());
    }
    let name = file_path
        .file_name()
        .and_then(|v| v.to_str())
        .ok_or("文件名无效")?;
    let code = a.code.trim();
    let id = if a.local_only {
        new_movie(
            &tx,
            file_path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(name),
            true,
        )?
    } else if let Some(id) = a.existing_id {
        if Some(id) == old || !movie_ids(&tx, code)?.contains(&id) {
            return Err("目标作品已经变更，请重新选择".into());
        }
        id
    } else {
        new_movie(&tx, code, false)?
    };
    if let Some(old) = old {
        tx.execute(
            "UPDATE files SET movie_id=?1,is_primary=0,preferred=0 WHERE id=?2 AND library_id=?3",
            params![id, a.file_id, library],
        )
        .map_err(db_err)?;
        normalize_primary(&tx, old, library)?;
        normalize_primary(&tx, id, library)?;
    } else {
        let file = ScannedFile {
            file_name: name.to_string(),
            code: scanner::parse_video_code(name),
            path,
        };
        if !insert_file(&tx, library, id, &file)? {
            return Err("此文件已经匹配".into());
        }
    }
    tx.commit().map_err(db_err)?;
    Ok(id)
}

pub fn configure_file(
    conn: &Connection,
    library: i64,
    file: i64,
    label: &str,
    preferred: bool,
) -> Db<()> {
    let label = label.trim();
    if label.chars().count() > 60 {
        return Err("版本名称不能超过 60 个字符".into());
    }
    let tx = conn.unchecked_transaction().map_err(db_err)?;
    let id: i64 = tx
        .query_row(
            "SELECT movie_id FROM files WHERE library_id=?1 AND id=?2",
            params![library, file],
            |r| r.get(0),
        )
        .optional()
        .map_err(db_err)?
        .ok_or("文件已失效")?;
    tx.execute(
        "UPDATE files SET version_label=?1 WHERE id=?2",
        params![label, file],
    )
    .map_err(db_err)?;
    if preferred {
        tx.execute(
            "UPDATE files SET preferred=(id=?3), is_primary=(id=?3)
             WHERE library_id=?1 AND movie_id=?2",
            params![library, id, file],
        )
        .map_err(db_err)?;
    }
    tx.commit().map_err(db_err)
}

#[derive(Serialize)]
pub struct MissingFile {
    pub file_id: i64,
    pub movie_id: i64,
    pub path: String,
}
pub fn check_files(conn: &Connection, library: i64) -> Db<Vec<MissingFile>> {
    let mut q = conn
        .prepare("SELECT id,movie_id,path FROM files WHERE library_id=?1 ORDER BY movie_id,id")
        .map_err(db_err)?;
    let rows = q
        .query_map([library], |r| {
            Ok(MissingFile {
                file_id: r.get(0)?,
                movie_id: r.get(1)?,
                path: r.get(2)?,
            })
        })
        .map_err(db_err)?;
    let files = rows.collect::<Result<Vec<_>>>().map_err(db_err)?;
    Ok(files
        .into_iter()
        .filter(|f| !Path::new(&f.path).is_file())
        .collect())
}

pub fn relink(conn: &Connection, library: i64, id: i64, path: &str, pending: bool) -> Db<()> {
    let rules = load_rules(conn, library)?.compile()?;
    let valid = scanner::scan_selected(path, &rules)?;
    let tx = conn.unchecked_transaction().map_err(db_err)?;
    // A rescan after a move can queue the replacement as a same-code
    // candidate. An explicit relink can claim this library's pending row,
    // never a matched file or a path that belongs to a different library.
    if let Some((owner, movie)) = file_owner(&tx, &valid.path)? {
        if pending || owner != library || movie.is_some() {
            return Err("该路径已入库或在其他待处理记录中".into());
        }
        clear_pending(&tx, library, &valid.path)?;
    }
    if list_libraries(&tx)?
        .iter()
        .any(|l| l.id != library && path_key(&valid.path).starts_with(path_key(&l.path)))
    {
        return Err("所选视频位于其他资料库目录中".into());
    }
    let relative = relative_video(&get_library(&tx, library)?.path, &valid.path);
    let key = path_index(&valid.path);
    let changed = if pending {
        let suggestion = valid.code.as_ref().map(|c| &c.code);
        let reason = if suggestion.is_some() { "confirm" } else { "no_code" };
        tx.execute(
            "UPDATE unmatched_files SET path=?1, file_name=?4, relative_path=?5,
                 path_key=?6, suggested_code=?7, reason=?8
             WHERE id=?2 AND library_id=?3",
            params![valid.path, id, library, valid.file_name, relative, key, suggestion, reason],
        )
    } else {
        tx.execute(
            "UPDATE files SET path=?1,relative_path=?4,path_key=?5,part=?6 WHERE id=?2 AND library_id=?3",
            params![valid.path,id,library,relative,key,valid.code.and_then(|c|c.part)],
        )
    }
    .map_err(db_err)?;
    if changed == 0 {
        return Err("找不到原记录".into());
    }
    tx.commit().map_err(db_err)
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Relocation {
    pub affected: usize,
    pub missing: usize,
    pub external: usize,
    pub destination: String,
}

/// Preview and commit share all validations. No filesystem writes, ever.
pub fn relocate(
    conn: &Connection,
    library: i64,
    destination: &str,
    commit: bool,
) -> Db<Relocation> {
    let tx = conn.unchecked_transaction().map_err(db_err)?;
    let old = get_library(&tx, library)?.path;
    if path_key(&old) == path_key(destination) {
        return Err("已是当前目录".into());
    }
    check_root(&tx, Some(library), destination)?;
    let mut result = Relocation {
        affected: 0,
        missing: 0,
        external: 0,
        destination: destination.into(),
    };
    let mut unique = HashSet::new();
    for table in ["files", "unmatched_files"] {
        let rows = {
            let mut q = tx
                .prepare(&format!(
                    "SELECT id,path,relative_path FROM {table} WHERE library_id=?1"
                ))
                .map_err(db_err)?;
            let rows = q
                .query_map([library], |r| {
                    Ok((
                        r.get::<_, i64>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, Option<String>>(2)?,
                    ))
                })
                .map_err(db_err)?;
            rows.collect::<Result<Vec<_>>>().map_err(db_err)?
        };
        for (id, path, saved) in rows {
            if !path_key(&path).starts_with(path_key(&old)) {
                result.external += 1;
                continue;
            }
            let expected =
                relative_video(&old, &path).ok_or_else(|| format!("无法安全迁移 {path}"))?;
            if saved.as_deref().is_some_and(|s| s != expected) {
                return Err(format!("相对路径与原目录不一致，已取消迁移。{path}"));
            }
            let rest: PathBuf = expected.split('/').collect();
            let new = Path::new(destination).join(rest);
            let text = new.to_str().ok_or("目标路径无效")?;
            if !unique.insert(path_key(text)) || file_owner(&tx, text)?.is_some() {
                return Err(format!("目标路径冲突，已取消迁移。{text}"));
            }
            result.affected += 1;
            if !new.is_file() {
                result.missing += 1;
            }
            if commit {
                tx.execute(
                    &format!("UPDATE {table} SET path=?2,path_key=?3,relative_path=?4 WHERE id=?1"),
                    params![id, text, path_index(text), expected],
                )
                .map_err(db_err)?;
            }
        }
    }
    if commit {
        tx.execute(
            "UPDATE libraries SET path=?1 WHERE id=?2",
            params![destination, library],
        )
        .map_err(db_err)?;
        tx.commit().map_err(db_err)?;
    }
    Ok(result)
}

pub fn load_rules(conn: &Connection, id: i64) -> Db<scanner::ScanRules> {
    let raw: String = conn
        .query_row(
            "SELECT coalesce(scan_rules,'{}') FROM libraries WHERE id=?1",
            [id],
            |r| r.get(0),
        )
        .map_err(db_err)?;
    serde_json::from_str(&raw).map_err(|e| format!("扫描规则无效。{e}"))
}

pub fn save_rules(conn: &Connection, id: i64, rules: scanner::ScanRules) -> Db<()> {
    rules.compile()?;
    let raw = serde_json::to_string(&rules).map_err(|e| e.to_string())?;
    if raw.len() > 32768 {
        return Err("规则太长".into());
    }
    if conn
        .execute(
            "UPDATE libraries SET scan_rules=?1 WHERE id=?2",
            params![raw, id],
        )
        .map_err(db_err)?
        == 0
    {
        return Err("资料库不存在".into());
    }
    Ok(())
}

pub fn saved_filters(conn: &Connection, id: i64) -> Db<serde_json::Value> {
    let raw: String = conn
        .query_row(
            "SELECT coalesce(saved_filters,'[]') FROM libraries WHERE id=?1",
            [id],
            |r| r.get(0),
        )
        .map_err(db_err)?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

pub fn save_filters(conn: &Connection, id: i64, filters: serde_json::Value) -> Db<()> {
    let raw = filters.to_string();
    if raw.len() > 131072
        || filters.as_array().is_none_or(|v| {
            v.len() > 100
                || v.iter()
                    .any(|item| !item["name"].is_string() || !item["filter"].is_object())
        })
    {
        return Err("筛选方案无效，最多保存 100 组".into());
    }
    if conn
        .execute(
            "UPDATE libraries SET saved_filters=?1 WHERE id=?2",
            params![raw, id],
        )
        .map_err(db_err)?
        == 0
    {
        return Err("资料库不存在".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn setup() -> (Connection, i64, i64) {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let a = add_library(&conn, "A", "D:/A").unwrap();
        let b = add_library(&conn, "B", "D:/B").unwrap();
        (conn, a, b)
    }
    fn entry(path: &str) -> ScannedFile {
        scanner::ScanRules::default()
            .compile()
            .unwrap()
            .entry(Path::new(path))
    }
    fn assignment(file_id: i64, code: &str, existing_id: Option<i64>) -> Assignment {
        Assignment {
            file_id,
            code: code.to_string(),
            existing_id,
            pending: true,
            local_only: false,
        }
    }
    #[test]
    fn relink_after_rescan_claims_only_own_pending_row_and_preserves_version() {
        let root = TestRoot::create();
        let (conn, a, b) = setup();
        import_scan(&conn, a, &[entry("D:/A/TEST-021.mp4")]).unwrap();
        let movie = find_matches(&conn, "TEST-021").unwrap()[0].id;
        let file = get_movie_files(&conn, movie, a).unwrap()[0].id;
        configure_file(&conn, a, file, "Original", true).unwrap();
        let new_path = root.0.join("TEST-021.mkv");
        fs::write(&new_path, b"unchanged").unwrap();
        let path = new_path.to_str().unwrap();
        let found = scanner::scan_file(path).unwrap();
        assert_eq!(import_scan(&conn, a, &[found]).unwrap().unmatched, 1);
        assert!(relink(&conn, b, file, path, false).is_err());
        assert!(relink(&conn, a, file + 100, path, false).is_err());
        assert_eq!(pending_files(&conn, a).unwrap().len(), 1);
        relink(&conn, a, file, path, false).unwrap();
        assert!(pending_files(&conn, a).unwrap().is_empty());
        let files = get_movie_files(&conn, movie, a).unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].id, file);
        assert_eq!(files[0].version_label, "Original");
        assert!(files[0].is_primary);
        assert!(check_files(&conn, a).unwrap().is_empty());
        assert!(relink(&conn, a, file, path, false).is_err());
        assert_eq!(fs::read(&new_path).unwrap(), b"unchanged");
    }

    #[test]
    fn single_ownership_including_external_paths_and_unicode() {
        let (conn, a, b) = setup();
        assert!(add_library(&conn, "nested", "d:/a/nested").is_err());
        assert!(add_library(&conn, "ancestor", "D:/").is_err());
        let path = "D:/External/Ü/ABC-001.mp4";
        import_scan(&conn, a, &[entry(path)]).unwrap();
        let stats = import_scan(
            &conn,
            b,
            &[entry("D:/A/video.mp4"), entry("d:/external/ü/ABC-001.MP4")],
        )
        .unwrap();
        assert_eq!(stats.conflicts, 2);
        assert!(list_movies(&conn, Some(b), None).unwrap().is_empty());
        assert!(add_library(&conn, "taken", "D:/EXTERNAL").is_err());
        assert_eq!(file_owner(&conn, path).unwrap().unwrap().0, a);
    }
    #[test]
    fn manual_versions_and_independent_works_survive_rescans() {
        let (conn, a, b) = setup();
        let files = [entry("D:/A/ABC-001.mp4"), entry("D:/A/ABC-001.4k.mkv")];
        let stats = import_scan(&conn, a, &files).unwrap();
        assert_eq!((stats.matched, stats.unmatched), (1, 1));
        let id = find_matches(&conn, "ABC-001").unwrap()[0].id;
        let pending = pending_files(&conn, a).unwrap();
        let row = &pending[0];
        assert_eq!(row.reason, "same_code");
        assert!(assign(&conn, b, assignment(row.id, "ABC-001", Some(id))).is_err());
        assert!(assign(&conn, a, assignment(row.id, "WRONG-101", Some(id))).is_err());
        assert_eq!(
            assign(&conn, a, assignment(row.id, "ABC-001", Some(id))).unwrap(),
            id
        );
        assert!(pending_files(&conn, a).unwrap().is_empty());
        let second = get_movie_files(&conn, id, a)
            .unwrap()
            .into_iter()
            .find(|f| !f.is_primary)
            .unwrap();
        assert!(configure_file(&conn, b, second.id, "4K", true).is_err());
        configure_file(&conn, a, second.id, "4K", true).unwrap();
        assert_eq!(import_scan(&conn, a, &files).unwrap().files_inserted, 0);
        let current = get_movie_files(&conn, id, a).unwrap();
        assert_eq!(current[0].version_label, "4K");
        assert_eq!(current.iter().filter(|f| f.is_primary).count(), 1);
        let distinct = assign(
            &conn,
            a,
            Assignment {
                pending: false,
                ..assignment(second.id, "ABC-001", None)
            },
        )
        .unwrap();
        assert_ne!(id, distinct);
        assert_eq!(import_scan(&conn, a, &files).unwrap().identified_movies, 2);
        assert_eq!(find_matches(&conn, "ABC-001").unwrap().len(), 2);
        for movie in list_movies(&conn, Some(a), None).unwrap() {
            assert!(movie.duplicate_code);
            assert!(get_movie_files(&conn, movie.id, a).unwrap()[0].is_primary);
        }
        import_scan(&conn, b, &[entry("D:/B/ABC-001.mp4")]).unwrap();
        let row = pending_files(&conn, b).unwrap()[0].id;
        assert_eq!(
            assign(&conn, b, assignment(row, "abc-001", Some(distinct))).unwrap(),
            distinct
        );
        assert!(get_movie_files(&conn, distinct, b).unwrap()[0].is_primary);
    }
    #[test]
    fn ignored_paths_are_reversible_and_local_records_skip_network_targets() {
        let (conn, a, b) = setup();
        let sample = [entry("D:/A/my clip.mp4")];
        import_scan(&conn, a, &sample).unwrap();
        let id = pending_files(&conn, a).unwrap()[0].id;
        assert!(ignore_pending(&conn, b, id, true).is_err());
        ignore_pending(&conn, a, id, true).unwrap();
        assert_eq!(import_scan(&conn, a, &sample).unwrap().ignored, 1);
        assert!(assign(&conn, a, assignment(id, "TEST-123", None)).is_err());
        ignore_pending(&conn, a, id, false).unwrap();
        let movie = assign(
            &conn,
            a,
            Assignment {
                local_only: true,
                ..assignment(id, "", None)
            },
        )
        .unwrap();
        assert!(list_scrape_targets(&conn, Some(a), false)
            .unwrap()
            .is_empty());
        assert!(list_scrape_targets_by_ids(&conn, &[movie])
            .unwrap()
            .is_empty());
        assert_eq!(import_scan(&conn, a, &sample).unwrap().matched, 1);
        update_movie_meta(
            &conn,
            movie,
            Some("custom"),
            Some("TEST-123"),
            None,
            None,
            None,
            None,
            None,
            None,
            None,
            None,
            None,
        )
        .unwrap();
        assert!(!get_movie(&conn, movie).unwrap().local_only);
        assert_eq!(
            list_scrape_targets_by_ids(&conn, &[movie]).unwrap().len(),
            1
        );
    }
    #[test]
    fn relocation_is_atomic_and_preserves_ignored_and_external_files() {
        let (conn, a, _) = setup();
        import_scan(
            &conn,
            a,
            &[
                entry("D:/A/sub/ABC-001.mp4"),
                entry("D:/A/missing.mp4"),
                entry("E:/Outside/ABC-099.mp4"),
            ],
        )
        .unwrap();
        let preview = relocate(&conn, a, "F:/A", false).unwrap();
        assert_eq!(
            (preview.affected, preview.missing, preview.external),
            (2, 2, 1)
        );
        assert_eq!(get_library(&conn, a).unwrap().path, "D:/A");
        assert!(relocate(&conn, a, "d:/b/inner", true).is_err());
        conn.execute(
            "UPDATE unmatched_files SET relative_path='../wrong.mp4',ignored=1",
            [],
        )
        .unwrap();
        assert!(relocate(&conn, a, "F:/A", true).is_err());
        assert!(file_owner(&conn, "D:/A/sub/ABC-001.mp4").unwrap().is_some());
        conn.execute("UPDATE unmatched_files SET relative_path='missing.mp4'", [])
            .unwrap();
        assert_eq!(relocate(&conn, a, "F:/A", true).unwrap(), preview);
        assert!(file_owner(&conn, "F:/A/sub/ABC-001.mp4").unwrap().is_some());
        assert!(file_owner(&conn, "E:/Outside/ABC-099.mp4")
            .unwrap()
            .is_some());
        assert!(pending_files(&conn, a).unwrap()[0].ignored);
    }
    #[test]
    fn locked_manual_fields_survive_force_and_stale_scrapes_do_not_land() {
        let (conn, _, _) = setup();
        let id = new_movie(&conn, "ABC-123", false).unwrap();
        write_manual_cover(&conn, id, CoverKind::Portrait, Some("covers/old.jpg")).unwrap();
        update_movie_meta(
            &conn,
            id,
            Some("manual"),
            None,
            None,
            Some("custom"),
            None,
            None,
            None,
            Some(900),
            None,
            None,
            Some("A"),
        )
        .unwrap();
        let meta = ScrapedMeta {
            source: "test",
            source_url: "https://example.invalid/1",
            code: "ABC-123",
            title: Some("new"),
            duration_secs: Some(800),
            genres: &["Tag".into()],
            actors: &["B".into()],
            cover_portrait: Some("covers/new.jpg"),
            cover_landscape: None,
            release_date: None,
            series: None,
            studio: None,
            maker: None,
            director: Some("D"),
        };
        let result = apply_scraped_metadata(&conn, id, &meta, true).unwrap();
        assert!(result.saved_covers.is_empty());
        let movie = get_movie(&conn, id).unwrap();
        assert_eq!(movie.title.as_deref(), Some("manual"));
        assert_eq!(movie.category.as_deref(), Some("custom"));
        assert_eq!(movie.actors.as_deref(), Some("A"));
        assert_eq!(movie.duration, Some(900));
        assert_eq!(movie.director.as_deref(), Some("D"));
        assert_eq!(movie.cover_portrait.as_deref(), Some("covers/old.jpg"));
        assert!(set_locks(&conn, id, &["code".into()]).is_err());
        set_locks(&conn, id, &[]).unwrap();
        apply_scraped_metadata(&conn, id, &meta, true).unwrap();
        assert_eq!(get_movie(&conn, id).unwrap().title.as_deref(), Some("new"));
        assert_eq!(
            get_movie(&conn, id).unwrap().cover_portrait.as_deref(),
            Some("covers/new.jpg")
        );
        assert!(apply_scraped_metadata(
            &conn,
            id,
            &ScrapedMeta {
                code: "NEW-123",
                ..meta
            },
            true
        )
        .is_err());
    }
}

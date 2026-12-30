use super::*;

pub fn import_scan(
    conn: &Connection,
    library_id: i64,
    files: &[ScannedFile],
) -> std::result::Result<ImportStats, String> {
    import_scan_with_progress(conn, library_id, files, |_, _| {})
}

pub fn import_scan_with_progress<F>(
    conn: &Connection,
    library_id: i64,
    files: &[ScannedFile],
    mut on_progress: F,
) -> std::result::Result<ImportStats, String>
where
    F: FnMut(usize, usize),
{
    let mut stats = ImportStats::default();
    let mut identified = HashSet::new();
    let tx = rusqlite::Transaction::new_unchecked(conn, rusqlite::TransactionBehavior::Immediate)
        .map_err(db_err)?;
    let libraries = list_libraries(&tx)?;
    if !libraries.iter().any(|l| l.id == library_id) {
        return Err("资料库不存在".into());
    }
    let other_roots: Vec<_> = libraries
        .iter()
        .filter(|l| l.id != library_id)
        .map(|l| path_key(&l.path))
        .collect();
    for (index, file) in files.iter().enumerate() {
        let path = path_key(&file.path);
        let occupied = file_owner(&tx, &file.path)?;
        if let Some((owner, Some(movie))) = occupied.filter(|(owner, _)| *owner == library_id) {
            // File identity is stable across rescans, including manual choices,
            // version labels and a code corrected by hand.
            stats.matched += 1;
            identified.insert(movie);
            clear_pending(&tx, owner, &file.path)?;
        } else if occupied.is_some_and(|(owner, _)| owner != library_id)
            || other_roots.iter().any(|root| path.starts_with(root))
        {
            stats.conflicts += 1;
            crate::logger::warn(&format!(
                "scan skipped path owned by another library library={library_id} path={}",
                file.path
            ));
        } else if occupied.is_some() && is_ignored(&tx, library_id, &file.path)? {
            stats.ignored += 1;
        } else if let Some(code) = &file.code {
            let ids = movie_ids(&tx, &code.code)?;
            let target = match ids.as_slice() {
                [] => {
                    stats.movies_created += 1;
                    Some(new_movie(&tx, &code.code, false)?)
                }
                [id] if is_next_part(&tx, library_id, *id, file)? => Some(*id),
                _ => None,
            };
            if let Some(id) = target {
                insert_file(&tx, library_id, id, file)?;
                identified.insert(id);
                stats.matched += 1;
                stats.files_inserted += 1;
            } else {
                record_pending(&tx, library_id, file, "same_code")?;
                stats.unmatched += 1;
            }
        } else {
            record_pending(&tx, library_id, file, "no_code")?;
            stats.unmatched += 1;
        }
        on_progress(index + 1, files.len());
    }
    tx.commit().map_err(db_err)?;
    stats.identified_movies = identified.len();
    Ok(stats)
}

pub(super) fn movie_ids(conn: &Connection, code: &str) -> Db<Vec<i64>> {
    let mut q = conn
        .prepare_cached(
            "SELECT id FROM movies WHERE code=?1 COLLATE NOCASE AND local_only=0 ORDER BY id",
        )
        .map_err(db_err)?;
    let rows = q.query_map([code], |r| r.get(0)).map_err(db_err)?;
    rows.collect::<Result<Vec<_>>>().map_err(db_err)
}

pub(super) fn file_owner(conn: &Connection, path: &str) -> Db<Option<(i64, Option<i64>)>> {
    conn.prepare_cached(
        "SELECT coalesce(library_id,-1),movie_id FROM files WHERE path_key=?2 OR path=?1 COLLATE NOCASE
        UNION ALL SELECT library_id,NULL FROM unmatched_files WHERE path_key=?2 OR path=?1 COLLATE NOCASE LIMIT 1"
    ).map_err(db_err)?
    .query_row(params![path,path_index(path)], |r| Ok((r.get(0)?, r.get(1)?)))
    .optional()
    .map_err(db_err)
}

fn is_ignored(conn: &Connection, library: i64, path: &str) -> Db<bool> {
    conn.prepare_cached(
        "SELECT EXISTS(SELECT 1 FROM unmatched_files
         WHERE library_id=?1 AND ignored=1 AND (path_key=?2 OR path=?3 COLLATE NOCASE))",
    )
    .map_err(db_err)?
    .query_row(params![library, path_index(path), path], |r| r.get(0))
    .map_err(db_err)
}

fn is_next_part(conn: &Connection, library: i64, movie: i64, file: &ScannedFile) -> Db<bool> {
    let Some(part) = file.code.as_ref().and_then(|c| c.part) else {
        return Ok(false);
    };
    let existing = get_movie_files(conn, movie, library)?;
    Ok(!existing.is_empty()
        && existing.iter().all(|other| {
            other.part.is_some_and(|n| n != part)
                && Path::new(&other.path).parent() == Path::new(&file.path).parent()
        }))
}

pub(super) fn new_movie(conn: &Connection, code: &str, local: bool) -> Db<i64> {
    let code = code.trim();
    if code.is_empty() || (!local && code.chars().count() > 128) {
        return Err("请填写有效的番号".into());
    }
    conn.prepare_cached(
        "INSERT INTO movies(code,local_only,title) VALUES (?1,?2,CASE WHEN ?2 THEN ?1 END)",
    )
    .map_err(db_err)?
    .execute(params![code, local])
    .map_err(db_err)?;
    Ok(conn.last_insert_rowid())
}

#[cfg(test)]
pub(super) fn ensure_movie(conn: &Connection, code: &str) -> Db<(i64, bool)> {
    match movie_ids(conn, code)?.as_slice() {
        [] => Ok((new_movie(conn, code, false)?, true)),
        [id] => Ok((*id, false)),
        _ => Err("同番号有多部作品，请手动选择".into()),
    }
}

fn relative_for(conn: &Connection, library: i64, path: &str) -> Db<Option<String>> {
    let root: String = conn
        .prepare_cached("SELECT path FROM libraries WHERE id=?1")
        .map_err(db_err)?
        .query_row([library], |r| r.get(0))
        .map_err(db_err)?;
    Ok(relative_video(&root, path))
}
pub(super) fn insert_file(
    conn: &Connection,
    library_id: i64,
    movie_id: i64,
    file: &ScannedFile,
) -> Db<bool> {
    if let Some((owner, movie)) = file_owner(conn, &file.path)? {
        if owner != library_id || movie.is_some_and(|id| id != movie_id) {
            return Err("文件已属于其他作品或资料库".into());
        }
        if movie.is_some() {
            return Ok(false);
        }
    }
    let part = file.code.as_ref().and_then(|c| c.part);
    let relative = relative_for(conn, library_id, &file.path)?;
    let sql = "INSERT INTO files(movie_id,library_id,path,part,relative_path,path_key)
               VALUES(?1,?2,?3,?4,?5,?6)";
    conn.prepare_cached(sql)
        .map_err(db_err)?
        .execute(params![
            movie_id,
            library_id,
            file.path,
            part,
            relative,
            path_index(&file.path)
        ])
        .map_err(db_err)?;
    clear_pending(conn, library_id, &file.path)?;
    normalize_primary(conn, movie_id, library_id)?;
    Ok(true)
}

/// Respect a user-selected file on later imports. Otherwise prefer a first part.
pub(super) fn normalize_primary(conn: &Connection, movie: i64, library: i64) -> Db<()> {
    let sql = "SELECT id FROM files WHERE movie_id=?1 AND library_id=?2
               ORDER BY preferred DESC, coalesce(part=1,0) DESC, is_primary DESC,
                        coalesce(part,0), id LIMIT 1";
    let chosen: Option<i64> = conn
        .prepare_cached(sql)
        .map_err(db_err)?
        .query_row(params![movie, library], |r| r.get(0))
        .optional()
        .map_err(db_err)?;
    if let Some(id) = chosen {
        conn.prepare_cached(
            "UPDATE files SET is_primary=(id=?3) WHERE movie_id=?1 AND library_id=?2",
        )
        .map_err(db_err)?
        .execute(params![movie, library, id])
        .map_err(db_err)?;
    }
    Ok(())
}

pub(super) fn clear_pending(conn: &Connection, library: i64, path: &str) -> Db<()> {
    let sql = "DELETE FROM unmatched_files
             WHERE library_id=?1 AND (path=?2 COLLATE NOCASE OR path_key=?3)";
    conn.prepare_cached(sql)
        .map_err(db_err)?
        .execute(params![library, path, path_index(path)])
        .map_err(db_err)?;
    Ok(())
}

fn record_pending(conn: &Connection, library: i64, file: &ScannedFile, reason: &str) -> Db<()> {
    let code = file.code.as_ref().map(|c| c.code.as_str());
    let key = path_index(&file.path);
    if conn
        .execute(
            "UPDATE unmatched_files SET reason=?1,suggested_code=?2
                    WHERE library_id=?3 AND (path_key=?4 OR path=?5 COLLATE NOCASE)",
            params![reason, code, library, key, file.path],
        )
        .map_err(db_err)?
        == 0
    {
        let relative = relative_for(conn, library, &file.path)?;
        let sql = "INSERT INTO unmatched_files
            (library_id,path,file_name,reason,suggested_code,relative_path,path_key)
            VALUES (?1,?2,?3,?4,?5,?6,?7)";
        conn.prepare_cached(sql)
            .map_err(db_err)?
            .execute(params![
                library,
                file.path,
                file.file_name,
                reason,
                code,
                relative,
                key
            ])
            .map_err(db_err)?;
    }
    Ok(())
}

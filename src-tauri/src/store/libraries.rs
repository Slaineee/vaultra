use super::*;

pub(super) fn check_root(conn: &Connection, skip: Option<i64>, path: &str) -> Db<()> {
    let key = path_key(path);
    for library in list_libraries(conn)? {
        if skip == Some(library.id) {
            continue;
        }
        let other = path_key(&library.path);
        if key.starts_with(&other) || other.starts_with(&key) {
            return Err(format!(
                "所选目录与「{}」相同或互相包含，请选择独立目录。",
                library.name
            ));
        }
    }
    // An external file linked manually to another library may also live
    // under a proposed new root. Never make two libraries own it implicitly.
    let mut q = conn
        .prepare(
            "SELECT path FROM files WHERE library_id IS NOT ?1
         UNION ALL SELECT path FROM unmatched_files WHERE library_id IS NOT ?1",
        )
        .map_err(db_err)?;
    let rows = q
        .query_map([skip], |row| row.get::<_, String>(0))
        .map_err(db_err)?;
    for row in rows {
        let file = row.map_err(db_err)?;
        if path_key(&file).starts_with(&key) {
            return Err(format!("所选目录包含已归属其他资料库的文件。{file}"));
        }
    }
    Ok(())
}

pub fn add_library(conn: &Connection, name: &str, path: &str) -> std::result::Result<i64, String> {
    let transaction = conn
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;
    check_root(&transaction, None, path)?;
    let position: i64 = transaction
        .query_row(
            "SELECT COALESCE(MAX(position), -1) + 1 FROM libraries",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    transaction
        .execute(
            "INSERT INTO libraries (name, path, enabled, position)
         VALUES (?1, ?2, 1, ?3)",
            params![name, path, position],
        )
        .map_err(|error| error.to_string())?;

    let id = transaction
        .query_row("SELECT id FROM libraries WHERE path = ?1", [path], |row| {
            row.get(0)
        })
        .map_err(|error| error.to_string())?;
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(id)
}

pub fn list_libraries(conn: &Connection) -> std::result::Result<Vec<Library>, String> {
    let mut statement = conn
        .prepare(
            "SELECT l.id, l.name, l.path, l.enabled,
                    (SELECT COUNT(DISTINCT f.movie_id) FROM files f WHERE f.library_id = l.id)
             FROM libraries l
             ORDER BY l.position ASC, l.id ASC",
        )
        .map_err(|error| error.to_string())?;
    let libraries = statement
        .query_map([], |row| {
            Ok(Library {
                id: row.get(0)?,
                name: row.get(1)?,
                path: row.get(2)?,
                enabled: row.get::<_, i64>(3)? != 0,
                movie_count: row.get(4)?,
            })
        })
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>>>()
        .map_err(|error| error.to_string())?;
    Ok(libraries)
}

pub fn get_library(conn: &Connection, id: i64) -> std::result::Result<Library, String> {
    conn.query_row(
        "SELECT l.id, l.name, l.path, l.enabled,
                (SELECT COUNT(DISTINCT f.movie_id) FROM files f WHERE f.library_id = l.id)
         FROM libraries l
         WHERE l.id = ?1",
        [id],
        |row| {
            Ok(Library {
                id: row.get(0)?,
                name: row.get(1)?,
                path: row.get(2)?,
                enabled: row.get::<_, i64>(3)? != 0,
                movie_count: row.get(4)?,
            })
        },
    )
    .optional()
    .map_err(|error| error.to_string())?
    .ok_or_else(|| format!("找不到资料库：{id}"))
}

pub fn rename_library(conn: &Connection, id: i64, name: &str) -> std::result::Result<(), String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("影片库名称不能为空".to_string());
    }
    let changed = conn
        .execute(
            "UPDATE libraries SET name = ?1 WHERE id = ?2",
            params![name, id],
        )
        .map_err(|error| error.to_string())?;
    if changed == 0 {
        return Err(format!("找不到资料库：{id}"));
    }
    Ok(())
}

pub fn reorder_libraries(
    conn: &Connection,
    library_ids: &[i64],
) -> std::result::Result<(), String> {
    let mut unique = HashSet::new();
    if library_ids.iter().any(|id| !unique.insert(*id)) {
        return Err("排序列表中有重复的影片库".to_string());
    }

    let transaction = conn
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;
    let existing: i64 = transaction
        .query_row("SELECT COUNT(*) FROM libraries", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if existing != library_ids.len() as i64 {
        return Err("影片库列表已经变化，请重试".to_string());
    }

    for (position, id) in library_ids.iter().enumerate() {
        let changed = transaction
            .execute(
                "UPDATE libraries SET position = ?1 WHERE id = ?2",
                params![position as i64, id],
            )
            .map_err(|error| error.to_string())?;
        if changed == 0 {
            return Err(format!("找不到资料库：{id}"));
        }
    }
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(())
}

/// Remove one library and the movie records that only existed in it.
///
/// Video files are never touched. A movie that still has a file in another
/// library survives with that file; a movie with no remaining file is deleted
/// through the normal movie cleanup path.
pub fn delete_library(conn: &Connection, id: i64) -> std::result::Result<DeletedLibrary, String> {
    let library = get_library(conn, id)?;
    let transaction = conn
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;
    let files_deleted: usize = transaction
        .query_row(
            "SELECT COUNT(*) FROM files WHERE library_id = ?1",
            [id],
            |row| row.get::<_, i64>(0),
        )
        .map_err(|error| error.to_string())?
        .try_into()
        .map_err(|_| "文件数量超出支持范围".to_string())?;

    let cover_paths = {
        let mut statement = transaction
            .prepare(
                "SELECT m.cover_portrait, m.cover_landscape
                   FROM movies m
                  WHERE EXISTS (
                            SELECT 1 FROM files owned
                             WHERE owned.movie_id = m.id
                               AND owned.library_id = ?1)
                    AND NOT EXISTS (
                            SELECT 1 FROM files other
                             WHERE other.movie_id = m.id
                               AND (other.library_id IS NULL OR other.library_id <> ?1))",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([id], |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, Option<String>>(1)?,
                ))
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
            .into_iter()
            .flat_map(|(portrait, landscape)| [portrait, landscape])
            .flatten()
            .collect::<Vec<_>>()
    };

    // Delete movies owned only by this library first. Their remaining files,
    // tags and cast rows are removed by the existing foreign-key cascades.
    let movies_deleted = transaction
        .execute(
            "DELETE FROM movies
              WHERE id IN (SELECT movie_id FROM files WHERE library_id = ?1)
                AND NOT EXISTS (
                        SELECT 1 FROM files other
                         WHERE other.movie_id = movies.id
                           AND (other.library_id IS NULL OR other.library_id <> ?1))",
            [id],
        )
        .map_err(|error| error.to_string())?;

    // Shared movies survive above, so remove the rows that belonged to this
    // library only after the exclusive movies were handled.
    transaction
        .execute("DELETE FROM files WHERE library_id = ?1", [id])
        .map_err(|error| error.to_string())?;

    let removed = transaction
        .execute("DELETE FROM libraries WHERE id = ?1", [id])
        .map_err(|error| error.to_string())?;
    if removed == 0 {
        return Err(format!("找不到资料库：{id}"));
    }
    transaction.commit().map_err(|error| error.to_string())?;

    Ok(DeletedLibrary {
        name: library.name,
        movies_deleted,
        files_deleted,
        cover_paths,
    })
}

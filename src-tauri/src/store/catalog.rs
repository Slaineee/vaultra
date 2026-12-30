use super::*;

/// Escape LIKE wildcards in user input so that searching for "50%" does not
/// turn into "match everything".
fn escape_like(value: &str) -> String {
    let mut escaped = String::with_capacity(value.len());
    for character in value.chars() {
        if matches!(character, '!' | '%' | '_') {
            escaped.push('!');
        }
        escaped.push(character);
    }
    escaped
}

pub fn list_movies(
    conn: &Connection,
    library_id: Option<i64>,
    search: Option<&str>,
) -> std::result::Result<Vec<MovieSummary>, String> {
    query_movies(conn, library_id, search)
}

/// Search codes, metadata and file paths in SQLite. For shared movies, only
/// paths in the requested library participate in the match.
fn query_movies(
    conn: &Connection,
    library_id: Option<i64>,
    search: Option<&str>,
) -> std::result::Result<Vec<MovieSummary>, String> {
    let pattern = search
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| format!("%{}%", escape_like(value)));
    let mut statement = conn
        .prepare(
            "SELECT m.id, m.code, m.title, m.duration,
                    m.cover_portrait, m.cover_landscape,
                    m.created_at, s.name, st.name, m.maker,
                    m.scraped_at, m.scrape_error,
                    (SELECT COUNT(*)
                       FROM files f
                      WHERE f.movie_id = m.id
                        AND (?1 IS NULL OR f.library_id = ?1)),
                    (SELECT GROUP_CONCAT(a.name, ', ')
                       FROM movie_actors ma
                       JOIN actors a ON a.id = ma.actor_id
                      WHERE ma.movie_id = m.id),
                    m.local_only, m.release_date, m.director,
                    (SELECT GROUP_CONCAT(t.name, ', ') FROM movie_tags mt
                        JOIN tags t ON t.id=mt.tag_id WHERE mt.movie_id=m.id),
                    EXISTS (SELECT 1 FROM movies other WHERE other.code=m.code COLLATE NOCASE
                        AND other.id<>m.id AND other.local_only=0 AND m.local_only=0),
                    (SELECT f.path FROM files f
                     WHERE f.movie_id=m.id AND f.library_id=?1
                     ORDER BY f.is_primary DESC, f.path COLLATE NOCASE LIMIT 1)
             FROM movies m
             LEFT JOIN series s ON s.id = m.series_id
             LEFT JOIN studios st ON st.id = m.studio_id
             WHERE (?1 IS NULL OR EXISTS (
                        SELECT 1 FROM files scope
                         WHERE scope.movie_id = m.id AND scope.library_id = ?1))
               AND (?2 IS NULL
                    OR m.code LIKE ?2 ESCAPE '!'
                    OR IFNULL(m.title, '') LIKE ?2 ESCAPE '!'
                    OR IFNULL(m.maker,'') LIKE ?2 ESCAPE '!'
                    OR IFNULL(s.name,'') LIKE ?2 ESCAPE '!'
                    OR IFNULL(st.name,'') LIKE ?2 ESCAPE '!'
                    OR IFNULL(m.director,'') LIKE ?2 ESCAPE '!'
                    OR EXISTS(SELECT 1 FROM movie_actors ma JOIN actors a ON a.id=ma.actor_id WHERE ma.movie_id=m.id AND a.name LIKE ?2 ESCAPE '!')
                    OR EXISTS(SELECT 1 FROM movie_tags mt JOIN tags t ON t.id=mt.tag_id WHERE mt.movie_id=m.id AND t.name LIKE ?2 ESCAPE '!')
                    OR EXISTS(SELECT 1 FROM files f WHERE f.movie_id=m.id AND (?1 IS NULL OR f.library_id=?1) AND f.path LIKE ?2 ESCAPE '!'))
             ORDER BY m.created_at DESC, m.id DESC",
        )
        .map_err(|error| error.to_string())?;
    let movies = statement
        .query_map(params![library_id, pattern], map_movie_summary)
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>>>()
        .map_err(|error| error.to_string())?;
    Ok(movies)
}

fn map_movie_summary(row: &rusqlite::Row<'_>) -> Result<MovieSummary> {
    let mut movie = MovieSummary {
        id: row.get(0)?,
        code: row.get(1)?,
        title: row.get(2)?,
        duration: row.get(3)?,
        cover_portrait: row.get(4)?,
        cover_landscape: row.get(5)?,
        created_at: row.get(6)?,
        series: row.get(7)?,
        studio: row.get(8)?,
        maker: row.get(9)?,
        scraped_at: row.get(10)?,
        scrape_error: row.get(11)?,
        file_count: row.get(12)?,
        actors: row.get(13)?,
        needs_scrape: false,
        local_only: row.get(14)?,
        release_date: row.get(15)?,
        director: row.get(16)?,
        category: row.get(17)?,
        missing_portrait: false,
        missing_landscape: false,
        duplicate_code: row.get(18)?,
        primary_path: row.get(19)?,
    };
    movie.missing_portrait = movie
        .cover_portrait
        .as_deref()
        .is_none_or(|p| !crate::artwork::exists(p));
    movie.missing_landscape = movie
        .cover_landscape
        .as_deref()
        .is_none_or(|p| !crate::artwork::exists(p));
    movie.needs_scrape = !movie.local_only
        && needs_scrape(
            movie.scraped_at.as_deref(),
            movie.scrape_error.as_deref(),
            movie.title.as_deref(),
            movie.missing_portrait,
            movie.missing_landscape,
        );
    Ok(movie)
}

pub fn get_movie_files(
    conn: &Connection,
    movie_id: i64,
    library_id: i64,
) -> std::result::Result<Vec<MovieFile>, String> {
    let mut statement = conn
        .prepare(
            "SELECT id, path, is_primary, version_label,part
             FROM files
             WHERE movie_id = ?1 AND library_id = ?2
             ORDER BY is_primary DESC, path COLLATE NOCASE",
        )
        .map_err(|error| error.to_string())?;
    let files = statement
        .query_map(params![movie_id, library_id], |row| {
            Ok(MovieFile {
                id: row.get(0)?,
                path: row.get(1)?,
                is_primary: row.get::<_, i64>(2)? != 0,
                version_label: row.get(3)?,
                part: row.get(4)?,
            })
        })
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>>>()
        .map_err(|error| error.to_string())?;
    Ok(files)
}

pub fn get_movie_file(
    conn: &Connection,
    file_id: i64,
    library_id: i64,
) -> std::result::Result<Option<MovieFile>, String> {
    let file = conn
        .query_row(
            "SELECT id, path, is_primary, version_label,part
             FROM files
             WHERE id = ?1 AND library_id = ?2",
            params![file_id, library_id],
            |row| {
                Ok(MovieFile {
                    id: row.get(0)?,
                    path: row.get(1)?,
                    is_primary: row.get::<_, i64>(2)? != 0,
                    version_label: row.get(3)?,
                    part: row.get(4)?,
                })
            },
        )
        .optional()
        .map_err(|error| error.to_string())?;
    Ok(file)
}

pub fn get_movie(conn: &Connection, movie_id: i64) -> std::result::Result<MovieDetail, String> {
    conn.query_row(
        "SELECT m.id, m.code, m.title, m.description, m.duration,
                m.cover_portrait, m.cover_landscape,
                s.name, st.name, m.maker, m.release_date,
                (SELECT GROUP_CONCAT(t.name, ', ')
                   FROM movie_tags mt
                   JOIN tags t ON t.id = mt.tag_id
                  WHERE mt.movie_id = m.id),
                m.director, m.source, m.scraped_at, m.scrape_error,
                (SELECT GROUP_CONCAT(a.name, ', ')
                   FROM movie_actors ma
                   JOIN actors a ON a.id = ma.actor_id
                  WHERE ma.movie_id = m.id), m.local_only, m.locked_fields, m.source_url, (SELECT count(*) FROM files WHERE movie_id=m.id)
         FROM movies m
         LEFT JOIN series s ON s.id = m.series_id
         LEFT JOIN studios st ON st.id = m.studio_id
         WHERE m.id = ?1",
        [movie_id],
        |row| {
            Ok(MovieDetail {
                id: row.get(0)?,
                code: row.get(1)?,
                title: row.get(2)?,
                description: row.get(3)?,
                duration: row.get(4)?,
                cover_portrait: row.get(5)?,
                cover_landscape: row.get(6)?,
                series: row.get(7)?,
                studio: row.get(8)?,
                maker: row.get(9)?,
                release_date: row.get(10)?,
                category: row.get(11)?,
                director: row.get(12)?,
                source: row.get(13)?,
                scraped_at: row.get(14)?,
                scrape_error: row.get(15)?,
                actors: row.get(16)?,
                local_only: row.get(17)?,
                locked_fields: row
                    .get::<_, Option<String>>(18)?
                    .as_deref()
                    .and_then(|s| serde_json::from_str(s).ok())
                    .unwrap_or_default(),
                source_url: row.get(19)?,total_files:row.get(20)?,
            })
        },
    )
    .map_err(|error| error.to_string())
}

pub fn set_movie_cover(
    conn: &Connection,
    movie_id: i64,
    kind: CoverKind,
    cover: Option<&str>,
) -> std::result::Result<(), String> {
    let statement = format!("UPDATE movies SET {} = ?2 WHERE id = ?1", kind.column());
    let changed = conn
        .execute(&statement, params![movie_id, cover])
        .map_err(|error| error.to_string())?;
    if changed == 0 {
        return Err(format!("找不到影片：{movie_id}"));
    }
    Ok(())
}

/// Confirmed selections commit as one change. Only return cover paths for
/// cleanup after SQLite has committed every deletion in the selection.
pub fn delete_selection(
    conn: &Connection,
    library: i64,
    ids: &[i64],
) -> Db<Vec<(i64, DeletedMovie)>> {
    let tx = rusqlite::Transaction::new_unchecked(conn, rusqlite::TransactionBehavior::Immediate)
        .map_err(db_err)?;
    let mut removed = Vec::new();
    for &id in ids {
        if let Some(movie) = delete_movie(&tx, id, library)? {
            removed.push((id, movie));
        }
    }
    tx.commit().map_err(db_err)?;
    Ok(removed)
}

/// Remove one movie from one library.
///
/// Files are library-scoped while movie metadata is shared by explicit movie ID. The movie
/// row, its tags/cast and its cover files are removed only after the last file
/// reference disappears; video files are never touched.
fn delete_movie(
    transaction: &rusqlite::Transaction<'_>,
    movie_id: i64,
    library_id: i64,
) -> std::result::Result<Option<DeletedMovie>, String> {
    let movie = transaction
        .query_row(
            "SELECT code, cover_portrait, cover_landscape
               FROM movies
              WHERE id = ?1",
            [movie_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                ))
            },
        )
        .optional()
        .map_err(|error| error.to_string())?;
    let Some((code, cover_portrait, cover_landscape)) = movie else {
        return Ok(None);
    };

    let files_deleted = transaction
        .execute(
            "DELETE FROM files WHERE movie_id = ?1 AND library_id = ?2",
            params![movie_id, library_id],
        )
        .map_err(|error| error.to_string())?;
    if files_deleted == 0 {
        return Ok(None);
    }

    let remaining: i64 = transaction
        .query_row(
            "SELECT COUNT(*) FROM files WHERE movie_id = ?1",
            [movie_id],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    let movie_deleted = remaining == 0;
    if movie_deleted {
        transaction
            .execute("DELETE FROM movies WHERE id = ?1", [movie_id])
            .map_err(|error| error.to_string())?;
    }

    Ok(Some(DeletedMovie {
        code,
        files_deleted,
        movie_deleted,
        cover_paths: if movie_deleted {
            [cover_portrait, cover_landscape]
                .into_iter()
                .flatten()
                .collect()
        } else {
            Vec::new()
        },
    }))
}

use rusqlite::{params, Connection, OptionalExtension, Result};
use serde::Serialize;
use std::fs;
use std::path::PathBuf;

use crate::media;
use crate::scanner::ScannedFile;

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS libraries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    path TEXT NOT NULL UNIQUE,
    enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS movies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    title TEXT,
    orig_title TEXT,
    release_date TEXT,
    duration INTEGER,
    rating REAL,
    rating_count INTEGER,
    series_id INTEGER,
    studio_id INTEGER,
    director TEXT,
    description TEXT,
    cover_portrait TEXT,
    cover_landscape TEXT,
    thumb_sprite TEXT,
    source TEXT,
    scraped_at TEXT,
    locked_fields TEXT,
    favorite INTEGER NOT NULL DEFAULT 0,
    my_rating INTEGER,
    watched_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS actors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    aliases TEXT,
    avatar TEXT,
    birthday TEXT,
    height INTEGER,
    cup TEXT,
    source_url TEXT
);

CREATE TABLE IF NOT EXISTS movie_actors (
    movie_id INTEGER NOT NULL,
    actor_id INTEGER NOT NULL,
    role TEXT,
    PRIMARY KEY (movie_id, actor_id),
    FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE,
    FOREIGN KEY (actor_id) REFERENCES actors(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    category TEXT
);

CREATE TABLE IF NOT EXISTS movie_tags (
    movie_id INTEGER NOT NULL,
    tag_id INTEGER NOT NULL,
    PRIMARY KEY (movie_id, tag_id),
    FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS studios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS series (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    movie_id INTEGER NOT NULL,
    library_id INTEGER,
    path TEXT NOT NULL UNIQUE,
    size INTEGER,
    mtime TEXT,
    codec TEXT,
    width INTEGER,
    height INTEGER,
    bitrate INTEGER,
    duration INTEGER,
    is_primary INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS unmatched_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    library_id INTEGER NOT NULL,
    path TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    size INTEGER,
    mtime TEXT,
    reason TEXT NOT NULL DEFAULT 'no_code',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (library_id) REFERENCES libraries(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    movie_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    path TEXT,
    remote_url TEXT,
    FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS scrape_cache (
    code TEXT NOT NULL,
    source TEXT NOT NULL,
    payload_json TEXT,
    fetched_at TEXT,
    PRIMARY KEY (code, source)
);

CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    total INTEGER NOT NULL DEFAULT 0,
    done INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    payload TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_movies_watched_at ON movies(watched_at);
CREATE INDEX IF NOT EXISTS idx_movies_created_at ON movies(created_at);
CREATE INDEX IF NOT EXISTS idx_files_movie_id ON files(movie_id);
CREATE INDEX IF NOT EXISTS idx_files_library_id ON files(library_id);
CREATE INDEX IF NOT EXISTS idx_movie_actors_actor_id ON movie_actors(actor_id);
CREATE INDEX IF NOT EXISTS idx_unmatched_files_library_id ON unmatched_files(library_id);
"#;

const SCHEMA_VERSION: i64 = 2;

pub fn migrate(conn: &Connection) -> Result<()> {
    conn.execute_batch("PRAGMA foreign_keys = ON;")?;
    let previous: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    conn.execute_batch(SCHEMA)?;
    if previous < 2 {
        migrate_to_v2(conn)?;
    }
    if previous != SCHEMA_VERSION {
        conn.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    }
    Ok(())
}

/// v1 kept a single `cover` column. v2 splits covers into a portrait and a
/// landscape slot so the wall can switch aspect ratio without losing data.
fn migrate_to_v2(conn: &Connection) -> Result<()> {
    if !column_exists(conn, "movies", "cover_portrait")? {
        conn.execute_batch("ALTER TABLE movies ADD COLUMN cover_portrait TEXT;")?;
    }
    if !column_exists(conn, "movies", "cover_landscape")? {
        conn.execute_batch("ALTER TABLE movies ADD COLUMN cover_landscape TEXT;")?;
    }
    if column_exists(conn, "movies", "cover")? {
        conn.execute_batch(
            "UPDATE movies
                SET cover_landscape = cover
              WHERE cover IS NOT NULL
                AND cover <> ''
                AND (cover_landscape IS NULL OR cover_landscape = '');
             ALTER TABLE movies DROP COLUMN cover;",
        )?;
    }
    if !column_exists(conn, "files", "library_id")? {
        conn.execute_batch("ALTER TABLE files ADD COLUMN library_id INTEGER;")?;
        // Old rows are located by matching the library folder that owns the path.
        conn.execute_batch(
            "UPDATE files
                SET library_id = (
                    SELECT l.id
                      FROM libraries l
                     WHERE files.path LIKE l.path || '%'
                     ORDER BY LENGTH(l.path) DESC
                     LIMIT 1
                )
              WHERE library_id IS NULL;",
        )?;
    }
    Ok(())
}

fn column_exists(conn: &Connection, table: &str, column: &str) -> Result<bool> {
    let mut statement = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let mut rows = statement.query([])?;
    while let Some(row) = rows.next()? {
        let name: String = row.get(1)?;
        if name == column {
            return Ok(true);
        }
    }
    Ok(false)
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Library {
    pub id: i64,
    pub name: String,
    pub path: String,
    pub enabled: bool,
    pub movie_count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MovieSummary {
    pub id: i64,
    pub code: String,
    pub title: Option<String>,
    pub duration: Option<i64>,
    pub favorite: bool,
    pub watched_at: Option<String>,
    pub cover_portrait: Option<String>,
    pub cover_landscape: Option<String>,
    pub created_at: String,
    pub my_rating: Option<i64>,
    pub series: Option<String>,
    pub studio: Option<String>,
    pub file_count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MovieFile {
    pub id: i64,
    pub path: String,
    pub size: Option<i64>,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub duration: Option<i64>,
    pub is_primary: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MovieDetail {
    pub id: i64,
    pub code: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub duration: Option<i64>,
    pub favorite: bool,
    pub my_rating: Option<i64>,
    pub watched_at: Option<String>,
    pub cover_portrait: Option<String>,
    pub cover_landscape: Option<String>,
    pub release_date: Option<String>,
    pub series: Option<String>,
    pub studio: Option<String>,
    pub category: Option<String>,
}

/// Which cover slot a write targets.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CoverKind {
    Portrait,
    Landscape,
}

impl CoverKind {
    pub fn parse(value: &str) -> std::result::Result<Self, String> {
        match value {
            "portrait" => Ok(Self::Portrait),
            "landscape" => Ok(Self::Landscape),
            other => Err(format!("未知封面类型：{other}")),
        }
    }

    fn column(&self) -> &'static str {
        match self {
            Self::Portrait => "cover_portrait",
            Self::Landscape => "cover_landscape",
        }
    }

    pub fn suffix(&self) -> &'static str {
        match self {
            Self::Portrait => "portrait",
            Self::Landscape => "landscape",
        }
    }

    /// Wall thumbnails keep the cover aspect ratio, at a width that suits it.
    pub fn thumb_width(&self) -> u32 {
        match self {
            Self::Portrait => 180,
            Self::Landscape => 480,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct UiSettings {
    pub cover_mode: String,
    pub cover_size_portrait: i64,
    pub cover_size_landscape: i64,
    pub view_mode: String,
    pub sort_key: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct LibraryStats {
    pub total_movies: i64,
    pub favorite_movies: i64,
    pub watched_movies: i64,
    pub with_cover: i64,
    pub without_cover: i64,
    pub total_files: i64,
    pub total_duration: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ImportStats {
    pub matched: usize,
    pub unmatched: usize,
    pub movies_created: usize,
    pub files_inserted: usize,
}

pub fn app_data_dir() -> std::result::Result<PathBuf, String> {
    if let Some(custom) = std::env::var_os("VAULTRA_DATA_DIR") {
        return Ok(PathBuf::from(custom));
    }

    let executable = std::env::current_exe().map_err(|error| error.to_string())?;
    let install_dir = executable
        .parent()
        .ok_or_else(|| "无法确定程序安装目录".to_string())?;
    Ok(install_dir.join("data"))
}

pub fn database_path() -> std::result::Result<PathBuf, String> {
    Ok(app_data_dir()?.join("vaultra.db"))
}

pub fn open_app() -> std::result::Result<Connection, String> {
    let data_dir = app_data_dir()?;
    fs::create_dir_all(&data_dir).map_err(|error| error.to_string())?;
    let conn = Connection::open(database_path()?).map_err(|error| error.to_string())?;
    migrate(&conn).map_err(|error| error.to_string())?;
    Ok(conn)
}

pub fn add_library(conn: &Connection, name: &str, path: &str) -> std::result::Result<i64, String> {
    conn.execute(
        "INSERT INTO libraries (name, path, enabled)
         VALUES (?1, ?2, 1)
         ON CONFLICT(path) DO UPDATE SET name = excluded.name, enabled = 1",
        params![name, path],
    )
    .map_err(|error| error.to_string())?;

    conn.query_row("SELECT id FROM libraries WHERE path = ?1", [path], |row| {
        row.get(0)
    })
    .map_err(|error| error.to_string())
}

pub fn list_libraries(conn: &Connection) -> std::result::Result<Vec<Library>, String> {
    let mut statement = conn
        .prepare(
            "SELECT l.id, l.name, l.path, l.enabled,
                    (SELECT COUNT(DISTINCT f.movie_id) FROM files f WHERE f.library_id = l.id)
             FROM libraries l
             ORDER BY l.name COLLATE NOCASE",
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

pub fn import_scan(
    conn: &Connection,
    library_id: i64,
    files: &[ScannedFile],
    probe_media: bool,
) -> std::result::Result<ImportStats, String> {
    import_scan_with_progress(conn, library_id, files, probe_media, |_, _| {})
}

pub fn import_scan_with_progress<F>(
    conn: &Connection,
    library_id: i64,
    files: &[ScannedFile],
    probe_media: bool,
    mut on_progress: F,
) -> std::result::Result<ImportStats, String>
where
    F: FnMut(usize, usize),
{
    let mut stats = ImportStats {
        matched: 0,
        unmatched: 0,
        movies_created: 0,
        files_inserted: 0,
    };

    for (index, file) in files.iter().enumerate() {
        if let Some(code) = file.code.as_ref() {
            stats.matched += 1;
            let (movie_id, created) = ensure_movie(conn, &code.code)?;
            if created {
                stats.movies_created += 1;
            }

            let media_info = if probe_media {
                media::probe_file(&file.path).ok()
            } else {
                None
            };

            let inserted = insert_file(conn, library_id, movie_id, file, media_info.as_ref())?;
            if inserted {
                stats.files_inserted += 1;
            }
        } else {
            stats.unmatched += 1;
            insert_unmatched_file(conn, library_id, file)?;
        }

        on_progress(index + 1, files.len());
    }

    Ok(stats)
}

pub fn list_movies(
    conn: &Connection,
    library_id: Option<i64>,
) -> std::result::Result<Vec<MovieSummary>, String> {
    query_movies(conn, library_id, false)
}

pub fn list_movies_missing_cover(
    conn: &Connection,
    library_id: Option<i64>,
) -> std::result::Result<Vec<MovieSummary>, String> {
    query_movies(conn, library_id, true)
}

fn query_movies(
    conn: &Connection,
    library_id: Option<i64>,
    only_missing_landscape_cover: bool,
) -> std::result::Result<Vec<MovieSummary>, String> {
    let mut conditions = Vec::new();
    if only_missing_landscape_cover {
        conditions.push("(m.cover_landscape IS NULL OR m.cover_landscape = '')");
    }
    if library_id.is_some() {
        conditions.push("EXISTS (SELECT 1 FROM files f2 WHERE f2.movie_id = m.id AND f2.library_id = ?1)");
    }
    let where_clause = if conditions.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", conditions.join(" AND "))
    };
    let sql = format!(
        "SELECT m.id, m.code, m.title, m.duration, m.favorite,
                m.watched_at, m.cover_portrait, m.cover_landscape,
                m.created_at, m.my_rating, s.name, st.name, COUNT(f.id)
         FROM movies m
         LEFT JOIN series s ON s.id = m.series_id
         LEFT JOIN studios st ON st.id = m.studio_id
         LEFT JOIN files f ON f.movie_id = m.id
         {where_clause}
         GROUP BY m.id
         ORDER BY m.created_at DESC, m.id DESC"
    );
    let mut statement = conn
        .prepare(&sql)
        .map_err(|error| error.to_string())?;
    let rows = match library_id {
        Some(id) => statement.query_map([id], map_movie_summary),
        None => statement.query_map([], map_movie_summary),
    }
    .map_err(|error| error.to_string())?;
    let movies = rows
        .collect::<Result<Vec<_>>>()
        .map_err(|error| error.to_string())?;
    Ok(movies)
}

fn map_movie_summary(row: &rusqlite::Row<'_>) -> Result<MovieSummary> {
    Ok(MovieSummary {
        id: row.get(0)?,
        code: row.get(1)?,
        title: row.get(2)?,
        duration: row.get(3)?,
        favorite: row.get::<_, i64>(4)? != 0,
        watched_at: row.get(5)?,
        cover_portrait: row.get(6)?,
        cover_landscape: row.get(7)?,
        created_at: row.get(8)?,
        my_rating: row.get(9)?,
        series: row.get(10)?,
        studio: row.get(11)?,
        file_count: row.get(12)?,
    })
}

pub fn library_stats(
    conn: &Connection,
    library_id: Option<i64>,
) -> std::result::Result<LibraryStats, String> {
    let scope = if library_id.is_some() {
        "WHERE EXISTS (SELECT 1 FROM files scope
                        WHERE scope.movie_id = m.id AND scope.library_id = ?1)"
    } else {
        ""
    };
    let movies_sql = format!(
        "SELECT COUNT(*),
                    COALESCE(SUM(favorite), 0),
                    COALESCE(SUM(CASE WHEN watched_at IS NOT NULL THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(CASE
                        WHEN (cover_portrait IS NOT NULL AND cover_portrait <> '')
                          OR (cover_landscape IS NOT NULL AND cover_landscape <> '')
                        THEN 1 ELSE 0 END), 0),
                    COALESCE(SUM(duration), 0)
             FROM movies m
             {scope}"
    );
    let read_totals = |row: &rusqlite::Row<'_>| {
        Ok((
            row.get::<_, i64>(0)?,
            row.get::<_, i64>(1)?,
            row.get::<_, i64>(2)?,
            row.get::<_, i64>(3)?,
            row.get::<_, i64>(4)?,
        ))
    };
    let (total_movies, favorite_movies, watched_movies, with_cover, total_duration) =
        match library_id {
            Some(id) => conn
                .query_row(&movies_sql, [id], read_totals)
                .map_err(|error| error.to_string())?,
            None => conn
                .query_row(&movies_sql, [], read_totals)
                .map_err(|error| error.to_string())?,
        };

    let total_files = match library_id {
        Some(id) => conn
            .query_row("SELECT COUNT(*) FROM files WHERE library_id = ?1", [id], |row| {
                row.get::<_, i64>(0)
            })
            .map_err(|error| error.to_string())?,
        None => conn
            .query_row("SELECT COUNT(*) FROM files", [], |row| row.get::<_, i64>(0))
            .map_err(|error| error.to_string())?,
    };

    Ok(LibraryStats {
        total_movies,
        favorite_movies,
        watched_movies,
        with_cover,
        without_cover: total_movies - with_cover,
        total_files,
        total_duration,
    })
}

pub fn get_movie_files(
    conn: &Connection,
    movie_id: i64,
) -> std::result::Result<Vec<MovieFile>, String> {
    let mut statement = conn
        .prepare(
            "SELECT id, path, size, width, height, duration, is_primary
             FROM files
             WHERE movie_id = ?1
             ORDER BY is_primary DESC, path COLLATE NOCASE",
        )
        .map_err(|error| error.to_string())?;
    let files = statement
        .query_map([movie_id], |row| {
            Ok(MovieFile {
                id: row.get(0)?,
                path: row.get(1)?,
                size: row.get(2)?,
                width: row.get(3)?,
                height: row.get(4)?,
                duration: row.get(5)?,
                is_primary: row.get::<_, i64>(6)? != 0,
            })
        })
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>>>()
        .map_err(|error| error.to_string())?;
    Ok(files)
}

pub fn get_movie(conn: &Connection, movie_id: i64) -> std::result::Result<MovieDetail, String> {
    conn.query_row(
        "SELECT m.id, m.code, m.title, m.description, m.duration, m.favorite,
                m.my_rating, m.watched_at, m.cover_portrait, m.cover_landscape,
                m.release_date, s.name, st.name,
                (SELECT GROUP_CONCAT(t.name, ', ')
                   FROM movie_tags mt
                   JOIN tags t ON t.id = mt.tag_id
                  WHERE mt.movie_id = m.id)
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
                favorite: row.get::<_, i64>(5)? != 0,
                my_rating: row.get(6)?,
                watched_at: row.get(7)?,
                cover_portrait: row.get(8)?,
                cover_landscape: row.get(9)?,
                release_date: row.get(10)?,
                series: row.get(11)?,
                studio: row.get(12)?,
                category: row.get(13)?,
            })
        },
    )
    .map_err(|error| error.to_string())
}

pub fn mark_watched(conn: &Connection, movie_id: i64) -> std::result::Result<(), String> {
    conn.execute(
        "UPDATE movies SET watched_at = CURRENT_TIMESTAMP WHERE id = ?1",
        [movie_id],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

pub fn set_favorite(
    conn: &Connection,
    movie_id: i64,
    favorite: bool,
) -> std::result::Result<(), String> {
    conn.execute(
        "UPDATE movies SET favorite = ?2 WHERE id = ?1",
        params![movie_id, favorite as i64],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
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

/// Update the editable metadata shown in the movie detail panel.
///
/// Text arguments follow the same contract: `None` leaves the column untouched,
/// `Some("")` clears it and `Some(value)` stores the trimmed value.
/// `duration` and `my_rating` are always written, so `None` clears them.
#[allow(clippy::too_many_arguments)]
pub fn update_movie_meta(
    conn: &Connection,
    movie_id: i64,
    title: Option<&str>,
    code: Option<&str>,
    description: Option<&str>,
    category: Option<&str>,
    series: Option<&str>,
    studio: Option<&str>,
    release_date: Option<&str>,
    duration: Option<i64>,
    my_rating: Option<i64>,
) -> std::result::Result<(), String> {
    let exists: Option<i64> = conn
        .query_row("SELECT id FROM movies WHERE id = ?1", [movie_id], |row| {
            row.get(0)
        })
        .optional()
        .map_err(|error| error.to_string())?;
    if exists.is_none() {
        return Err(format!("找不到影片：{movie_id}"));
    }

    if let Some(raw_code) = code {
        let next_code = raw_code.trim();
        if next_code.is_empty() {
            return Err("番号不能为空".to_string());
        }
        let taken: Option<i64> = conn
            .query_row(
                "SELECT id FROM movies WHERE code = ?1 AND id <> ?2",
                params![next_code, movie_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        if taken.is_some() {
            return Err(format!("番号 {next_code} 已被其他影片占用"));
        }
        conn.execute(
            "UPDATE movies SET code = ?2 WHERE id = ?1",
            params![movie_id, next_code],
        )
        .map_err(|error| error.to_string())?;
    }

    apply_optional_text(conn, movie_id, "title", title)?;
    apply_optional_text(conn, movie_id, "description", description)?;
    apply_optional_text(conn, movie_id, "release_date", release_date)?;

    if let Some(raw_series) = series {
        let series_id = upsert_named(conn, "series", raw_series)?;
        set_movie_fk(conn, movie_id, "series_id", series_id)?;
    }
    if let Some(raw_studio) = studio {
        let studio_id = upsert_named(conn, "studios", raw_studio)?;
        set_movie_fk(conn, movie_id, "studio_id", studio_id)?;
    }
    if let Some(raw_category) = category {
        set_movie_category(conn, movie_id, raw_category)?;
    }

    conn.execute(
        "UPDATE movies SET duration = ?2, my_rating = ?3 WHERE id = ?1",
        params![movie_id, duration, my_rating],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

fn apply_optional_text(
    conn: &Connection,
    movie_id: i64,
    column: &str,
    value: Option<&str>,
) -> std::result::Result<(), String> {
    let Some(raw) = value else {
        return Ok(());
    };
    let trimmed = raw.trim();
    let stored: Option<&str> = if trimmed.is_empty() { None } else { Some(trimmed) };
    let statement = format!("UPDATE movies SET {column} = ?2 WHERE id = ?1");
    conn.execute(&statement, params![movie_id, stored])
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn upsert_named(
    conn: &Connection,
    table: &str,
    value: &str,
) -> std::result::Result<Option<i64>, String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    conn.execute(
        &format!("INSERT INTO {table} (name) VALUES (?1) ON CONFLICT(name) DO NOTHING"),
        [trimmed],
    )
    .map_err(|error| error.to_string())?;
    conn.query_row(
        &format!("SELECT id FROM {table} WHERE name = ?1"),
        [trimmed],
        |row| row.get(0),
    )
    .map(Some)
    .map_err(|error| error.to_string())
}

fn set_movie_fk(
    conn: &Connection,
    movie_id: i64,
    column: &str,
    value: Option<i64>,
) -> std::result::Result<(), String> {
    conn.execute(
        &format!("UPDATE movies SET {column} = ?2 WHERE id = ?1"),
        params![movie_id, value],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

fn set_movie_category(
    conn: &Connection,
    movie_id: i64,
    raw: &str,
) -> std::result::Result<(), String> {
    conn.execute("DELETE FROM movie_tags WHERE movie_id = ?1", [movie_id])
        .map_err(|error| error.to_string())?;

    for name in raw
        .split([',', '，', ';', '；'])
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        conn.execute(
            "INSERT INTO tags (name) VALUES (?1) ON CONFLICT(name) DO NOTHING",
            [name],
        )
        .map_err(|error| error.to_string())?;
        let tag_id: i64 = conn
            .query_row("SELECT id FROM tags WHERE name = ?1", [name], |row| {
                row.get(0)
            })
            .map_err(|error| error.to_string())?;
        conn.execute(
            "INSERT OR IGNORE INTO movie_tags (movie_id, tag_id) VALUES (?1, ?2)",
            params![movie_id, tag_id],
        )
        .map_err(|error| error.to_string())?;
    }
    Ok(())
}

const UI_SETTING_VALUES: [(&str, &[&str]); 5] = [
    ("cover_mode", &["portrait", "landscape"]),
    ("cover_size_portrait", &["0", "1", "2", "3"]),
    ("cover_size_landscape", &["0", "1", "2", "3"]),
    ("view_mode", &["grid", "list"]),
    ("sort_key", &["added", "code", "title"]),
];

pub fn get_ui_settings(conn: &Connection) -> std::result::Result<UiSettings, String> {
    let mut statement = conn
        .prepare("SELECT key, value FROM settings")
        .map_err(|error| error.to_string())?;
    let stored = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>>>()
        .map_err(|error| error.to_string())?;

    let lookup = |key: &str| {
        stored
            .iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value.clone())
    };

    let cover_size = |key: &str| {
        lookup(key)
            .and_then(|value| value.parse::<i64>().ok())
            .filter(|value| (0..=3).contains(value))
            .unwrap_or(1)
    };

    Ok(UiSettings {
        cover_mode: lookup("cover_mode").unwrap_or_else(|| "portrait".to_string()),
        cover_size_portrait: cover_size("cover_size_portrait"),
        cover_size_landscape: cover_size("cover_size_landscape"),
        view_mode: lookup("view_mode").unwrap_or_else(|| "grid".to_string()),
        sort_key: lookup("sort_key").unwrap_or_else(|| "added".to_string()),
    })
}

pub fn set_ui_setting(
    conn: &Connection,
    key: &str,
    value: &str,
) -> std::result::Result<(), String> {
    let allowed = UI_SETTING_VALUES
        .iter()
        .find(|(name, _)| *name == key)
        .ok_or_else(|| format!("不支持的设置项：{key}"))?;
    if !allowed.1.contains(&value) {
        return Err(format!("设置项 {key} 不接受取值：{value}"));
    }
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

fn ensure_movie(conn: &Connection, code: &str) -> std::result::Result<(i64, bool), String> {
    let inserted = conn
        .execute(
            "INSERT INTO movies (code) VALUES (?1)
             ON CONFLICT(code) DO NOTHING",
            [code],
        )
        .map_err(|error| error.to_string())?;
    let id = conn
        .query_row("SELECT id FROM movies WHERE code = ?1", [code], |row| {
            row.get(0)
        })
        .map_err(|error| error.to_string())?;
    Ok((id, inserted > 0))
}

fn insert_file(
    conn: &Connection,
    library_id: i64,
    movie_id: i64,
    file: &ScannedFile,
    media_info: Option<&media::MediaInfo>,
) -> std::result::Result<bool, String> {
    let part = file.code.as_ref().and_then(|code| code.part).unwrap_or(1);
    let is_primary = if part == 1 { 1 } else { 0 };
    let duration = media_info
        .and_then(|info| info.duration_secs)
        .map(|value| value as i64);
    let bitrate = media_info
        .and_then(|info| info.bit_rate)
        .map(|value| value as i64);

    let inserted = conn
        .execute(
            "INSERT INTO files (
                movie_id, library_id, path, size, mtime, codec, width, height,
                bitrate, duration, is_primary
             )
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(path) DO UPDATE SET
                library_id = excluded.library_id,
                size = excluded.size,
                mtime = excluded.mtime,
                codec = COALESCE(excluded.codec, files.codec),
                width = COALESCE(excluded.width, files.width),
                height = COALESCE(excluded.height, files.height),
                bitrate = COALESCE(excluded.bitrate, files.bitrate),
                duration = COALESCE(excluded.duration, files.duration)",
            params![
                movie_id,
                library_id,
                file.path,
                file.size as i64,
                file.modified.map(|value| value.to_string()),
                media_info
                    .and_then(|info| info.video_codec.as_deref())
                    .unwrap_or(""),
                media_info
                    .and_then(|info| info.width)
                    .map(|value| value as i64),
                media_info
                    .and_then(|info| info.height)
                    .map(|value| value as i64),
                bitrate,
                duration,
                is_primary,
            ],
        )
        .map_err(|error| error.to_string())?;
    Ok(inserted > 0)
}

fn insert_unmatched_file(
    conn: &Connection,
    library_id: i64,
    file: &ScannedFile,
) -> std::result::Result<(), String> {
    conn.execute(
        "INSERT INTO unmatched_files (library_id, path, file_name, size, mtime)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(path) DO UPDATE SET
            file_name = excluded.file_name,
            size = excluded.size,
            mtime = excluded.mtime",
        params![
            library_id,
            file.path,
            file.file_name,
            file.size as i64,
            file.modified.map(|value| value.to_string()),
        ],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

pub fn self_test() -> std::result::Result<String, String> {
    let conn = Connection::open_in_memory().map_err(|error| error.to_string())?;
    migrate(&conn).map_err(|error| error.to_string())?;

    conn.execute(
        "INSERT INTO libraries (name, path, enabled) VALUES (?1, ?2, 1)",
        params!["Test Library", r"D:\Videos"],
    )
    .map_err(|error| error.to_string())?;

    let library_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM libraries", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    let schema_version: i64 = conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;

    Ok(format!(
        "sqlite ok, schema_version={schema_version}, libraries={library_count}"
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_and_reads_back_data() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();

        conn.execute(
            "INSERT INTO libraries (name, path, enabled) VALUES (?1, ?2, 1)",
            params!["Main", r"E:\Movies"],
        )
        .unwrap();

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM libraries", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 1);

        let path: String = conn
            .query_row(
                "SELECT path FROM libraries WHERE name = 'Main'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(path, r"E:\Movies");
    }

    #[test]
    fn imports_scan_results_and_lists_movies() {
        use crate::scanner::VideoCode;

        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let library_id = add_library(&conn, "Main", r"E:\Movies").unwrap();

        let files = vec![
            ScannedFile {
                path: r"E:\Movies\ABC-123.mp4".to_string(),
                file_name: "ABC-123.mp4".to_string(),
                size: 123,
                modified: None,
                code: Some(VideoCode {
                    code: "ABC-123".to_string(),
                    confidence: 0.85,
                    part: None,
                }),
            },
            ScannedFile {
                path: r"E:\Movies\no_code.mp4".to_string(),
                file_name: "no_code.mp4".to_string(),
                size: 456,
                modified: None,
                code: None,
            },
        ];

        let stats = import_scan(&conn, library_id, &files, false).unwrap();
        assert_eq!(stats.matched, 1);
        assert_eq!(stats.unmatched, 1);
        assert_eq!(stats.movies_created, 1);
        assert_eq!(stats.files_inserted, 1);

        let movies = list_movies(&conn, None).unwrap();
        assert_eq!(movies.len(), 1);
        assert_eq!(movies[0].code, "ABC-123");
        assert_eq!(movies[0].file_count, 1);
    }

    #[test]
    fn updates_favorite_and_watched_state() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let (movie_id, _) = ensure_movie(&conn, "ABC-123").unwrap();

        set_favorite(&conn, movie_id, true).unwrap();
        mark_watched(&conn, movie_id).unwrap();

        let movie = get_movie(&conn, movie_id).unwrap();
        assert!(movie.favorite);
        assert!(movie.watched_at.is_some());
    }

    #[test]
    fn lists_movies_missing_cover() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let (with_cover_id, _) = ensure_movie(&conn, "ABC-123").unwrap();
        ensure_movie(&conn, "DEF-456").unwrap();
        set_movie_cover(
            &conn,
            with_cover_id,
            CoverKind::Landscape,
            Some("covers/abc-123_landscape.jpg"),
        )
        .unwrap();

        let missing = list_movies_missing_cover(&conn, None).unwrap();
        assert_eq!(missing.len(), 1);
        assert_eq!(missing[0].code, "DEF-456");
    }

    #[test]
    fn reports_import_progress() {
        use crate::scanner::VideoCode;

        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let library_id = add_library(&conn, "Main", r"E:\Movies").unwrap();
        let files = vec![
            ScannedFile {
                path: r"E:\Movies\ABC-123.mp4".to_string(),
                file_name: "ABC-123.mp4".to_string(),
                size: 1,
                modified: None,
                code: Some(VideoCode {
                    code: "ABC-123".to_string(),
                    confidence: 0.85,
                    part: None,
                }),
            },
            ScannedFile {
                path: r"E:\Movies\no_code.mp4".to_string(),
                file_name: "no_code.mp4".to_string(),
                size: 1,
                modified: None,
                code: None,
            },
        ];

        let mut events = Vec::new();
        import_scan_with_progress(&conn, library_id, &files, false, |current, total| {
            events.push((current, total));
        })
        .unwrap();

        assert_eq!(events, vec![(1, 2), (2, 2)]);
    }

    #[test]
    fn computes_library_stats() {
        use crate::scanner::VideoCode;

        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let library_id = add_library(&conn, "Main", r"E:\Movies").unwrap();
        let (first_id, _) = ensure_movie(&conn, "ABC-123").unwrap();
        let (second_id, _) = ensure_movie(&conn, "DEF-456").unwrap();
        set_favorite(&conn, first_id, true).unwrap();
        mark_watched(&conn, second_id).unwrap();
        set_movie_cover(
            &conn,
            second_id,
            CoverKind::Portrait,
            Some("covers/def-456_portrait.jpg"),
        )
        .unwrap();
        insert_file(
            &conn,
            library_id,
            first_id,
            &ScannedFile {
                path: r"E:\Movies\ABC-123.mp4".to_string(),
                file_name: "ABC-123.mp4".to_string(),
                size: 1,
                modified: None,
                code: Some(VideoCode {
                    code: "ABC-123".to_string(),
                    confidence: 0.85,
                    part: None,
                }),
            },
            None,
        )
        .unwrap();

        let stats = library_stats(&conn, None).unwrap();
        assert_eq!(stats.total_movies, 2);
        assert_eq!(stats.favorite_movies, 1);
        assert_eq!(stats.watched_movies, 1);
        assert_eq!(stats.with_cover, 1);
        assert_eq!(stats.without_cover, 1);
        assert_eq!(stats.total_files, 1);
        assert_eq!(stats.total_duration, 0);

        // Library scoping only counts movies that own a file in that folder.
        let scoped = library_stats(&conn, Some(library_id)).unwrap();
        assert_eq!(scoped.total_movies, 1);
        assert_eq!(scoped.favorite_movies, 1);
        assert_eq!(scoped.watched_movies, 0);
        assert_eq!(scoped.total_files, 1);

        let scoped_movies = list_movies(&conn, Some(library_id)).unwrap();
        assert_eq!(scoped_movies.len(), 1);
        assert_eq!(scoped_movies[0].code, "ABC-123");
    }

    fn v1_database() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE movies (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                code TEXT NOT NULL UNIQUE,
                title TEXT,
                release_date TEXT,
                duration INTEGER,
                series_id INTEGER,
                studio_id INTEGER,
                description TEXT,
                cover TEXT,
                favorite INTEGER NOT NULL DEFAULT 0,
                my_rating INTEGER,
                watched_at TEXT,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            INSERT INTO movies (code, title, cover) VALUES ('ABC-123', 'Legacy', 'covers/abc-123.jpg');
            PRAGMA user_version = 1;",
        )
        .unwrap();
        conn
    }

    #[test]
    fn migrates_v1_cover_into_landscape_slot() {
        let conn = v1_database();
        migrate(&conn).unwrap();

        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 2);
        assert!(!column_exists(&conn, "movies", "cover").unwrap());

        let movies = list_movies(&conn, None).unwrap();
        assert_eq!(movies.len(), 1);
        assert_eq!(
            movies[0].cover_landscape.as_deref(),
            Some("covers/abc-123.jpg")
        );
        assert_eq!(movies[0].cover_portrait, None);

        // The settings table is created by the same migration.
        set_ui_setting(&conn, "view_mode", "list").unwrap();
        assert_eq!(get_ui_settings(&conn).unwrap().view_mode, "list");
    }

    #[test]
    fn stores_and_validates_ui_settings() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();

        let defaults = get_ui_settings(&conn).unwrap();
        assert_eq!(defaults.cover_mode, "portrait");
        assert_eq!(defaults.cover_size_portrait, 1);
        assert_eq!(defaults.cover_size_landscape, 1);
        assert_eq!(defaults.view_mode, "grid");
        assert_eq!(defaults.sort_key, "added");

        set_ui_setting(&conn, "cover_mode", "landscape").unwrap();
        set_ui_setting(&conn, "cover_size_landscape", "3").unwrap();
        set_ui_setting(&conn, "sort_key", "code").unwrap();

        let stored = get_ui_settings(&conn).unwrap();
        assert_eq!(stored.cover_mode, "landscape");
        assert_eq!(stored.cover_size_landscape, 3);
        assert_eq!(stored.cover_size_portrait, 1);
        assert_eq!(stored.sort_key, "code");

        assert!(set_ui_setting(&conn, "cover_mode", "square").is_err());
        assert!(set_ui_setting(&conn, "cover_size_portrait", "9").is_err());
        assert!(set_ui_setting(&conn, "unknown_key", "value").is_err());
    }

    #[test]
    fn sets_and_clears_both_cover_slots() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let (movie_id, _) = ensure_movie(&conn, "ABC-123").unwrap();

        set_movie_cover(
            &conn,
            movie_id,
            CoverKind::Portrait,
            Some("covers/abc-123_portrait.jpg"),
        )
        .unwrap();
        set_movie_cover(
            &conn,
            movie_id,
            CoverKind::Landscape,
            Some("covers/abc-123_landscape.jpg"),
        )
        .unwrap();

        let summary = &list_movies(&conn, None).unwrap()[0];
        assert_eq!(
            summary.cover_portrait.as_deref(),
            Some("covers/abc-123_portrait.jpg")
        );
        assert_eq!(
            summary.cover_landscape.as_deref(),
            Some("covers/abc-123_landscape.jpg")
        );
        assert!(summary.my_rating.is_none());
        assert!(!summary.created_at.is_empty());

        set_movie_cover(&conn, movie_id, CoverKind::Portrait, None).unwrap();
        assert_eq!(list_movies(&conn, None).unwrap()[0].cover_portrait, None);
        assert!(set_movie_cover(&conn, 999, CoverKind::Portrait, None).is_err());
        assert!(CoverKind::parse("square").is_err());
    }

    #[test]
    fn updates_editable_movie_metadata() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let (movie_id, _) = ensure_movie(&conn, "ABC-123").unwrap();

        update_movie_meta(
            &conn,
            movie_id,
            Some("标题"),
            Some("ABC-124"),
            Some("简介"),
            Some("标签A, 标签B"),
            Some("系列X"),
            Some("片商Y"),
            Some("2024-05-01"),
            Some(5400),
            Some(9),
        )
        .unwrap();

        let movie = get_movie(&conn, movie_id).unwrap();
        assert_eq!(movie.code, "ABC-124");
        assert_eq!(movie.title.as_deref(), Some("标题"));
        assert_eq!(movie.description.as_deref(), Some("简介"));
        assert_eq!(movie.category.as_deref(), Some("标签A, 标签B"));
        assert_eq!(movie.series.as_deref(), Some("系列X"));
        assert_eq!(movie.studio.as_deref(), Some("片商Y"));
        assert_eq!(movie.release_date.as_deref(), Some("2024-05-01"));
        assert_eq!(movie.duration, Some(5400));
        assert_eq!(movie.my_rating, Some(9));

        // Empty strings clear text fields; untouched fields keep their value.
        update_movie_meta(
            &conn,
            movie_id,
            Some(""),
            None,
            None,
            Some(""),
            Some(""),
            None,
            None,
            None,
            None,
        )
        .unwrap();

        let cleared = get_movie(&conn, movie_id).unwrap();
        assert_eq!(cleared.title, None);
        assert_eq!(cleared.category, None);
        assert_eq!(cleared.series, None);
        assert_eq!(cleared.studio.as_deref(), Some("片商Y"));
        assert_eq!(cleared.duration, None);
        assert_eq!(cleared.my_rating, None);

        // Codes stay unique and non-empty.
        let (other_id, _) = ensure_movie(&conn, "DEF-456").unwrap();
        assert!(update_movie_meta(
            &conn,
            other_id,
            None,
            Some("ABC-124"),
            None,
            None,
            None,
            None,
            None,
            None,
            None,
        )
        .is_err());
        assert!(update_movie_meta(
            &conn,
            other_id,
            None,
            Some("  "),
            None,
            None,
            None,
            None,
            None,
            None,
            None,
        )
        .is_err());

        // Summaries expose the values the cover wall filters on.
        let summary = list_movies(&conn, None)
            .unwrap()
            .into_iter()
            .find(|movie| movie.id == movie_id)
            .unwrap();
        assert_eq!(summary.code, "ABC-124");
        assert_eq!(summary.studio.as_deref(), Some("片商Y"));
    }
}

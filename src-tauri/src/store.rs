use rusqlite::{params, params_from_iter, Connection, OptionalExtension, Result};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use crate::media;
use crate::scanner::ScannedFile;

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS libraries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    path TEXT NOT NULL UNIQUE,
    enabled INTEGER NOT NULL DEFAULT 1,
    position INTEGER NOT NULL DEFAULT 0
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
    maker TEXT,
    description TEXT,
    cover_portrait TEXT,
    cover_landscape TEXT,
    scrape_error TEXT,
    source TEXT,
    scraped_at TEXT,
    locked_fields TEXT,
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

CREATE INDEX IF NOT EXISTS idx_movies_created_at ON movies(created_at);
CREATE INDEX IF NOT EXISTS idx_files_movie_id ON files(movie_id);
CREATE INDEX IF NOT EXISTS idx_files_library_id ON files(library_id);
CREATE INDEX IF NOT EXISTS idx_movie_actors_actor_id ON movie_actors(actor_id);
CREATE INDEX IF NOT EXISTS idx_unmatched_files_library_id ON unmatched_files(library_id);
"#;

/// Current database baseline.
///
/// This is a rebuilt baseline: databases created before it are intentionally
/// not migrated. Advance this number only when a real migration is added on
/// top of the baseline.
const SCHEMA_VERSION: i64 = 1;

/// SQLite caps how many variables a single statement may carry; the selection
/// query batches well below that limit.
const SQL_PARAMETER_CHUNK: usize = 400;

/// Pragmas that are scoped to one connection and therefore have to be applied
/// again on every open: "foreign_keys" resets per connection, and the busy
/// timeout is what turns a second writer into a short wait instead of an
/// immediate "database is locked".
fn configure_connection(conn: &Connection) -> Result<()> {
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
    if previous != 0 && previous != SCHEMA_VERSION {
        return Err(format!(
            "数据库版本不受支持：当前基线为 v{SCHEMA_VERSION}，数据文件为 v{previous}。\
             请删除数据目录中的 vaultra.db、vaultra.db-wal 与 vaultra.db-shm 后重新启动。"
        ));
    }

    apply_schema(conn, previous).map_err(|error| error.to_string())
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

    conn.execute_batch(SCHEMA)?;
    if previous == 0 {
        conn.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    }
    // Future migrations go here, for example:
    // if previous < 2 { migrate_to_v2(conn)?; }
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Library {
    pub id: i64,
    pub name: String,
    pub path: String,
    pub enabled: bool,
    pub movie_count: i64,
}

/// Result of removing one library. Covers are returned so the command layer
/// can delete the files only after the database transaction has committed.
pub struct DeletedLibrary {
    pub name: String,
    pub movies_deleted: usize,
    pub files_deleted: usize,
    pub cover_paths: Vec<String>,
}

/// Result of removing one movie from one library.
///
/// Shared movie metadata and covers survive until the last library reference is
/// removed, so the command layer only deletes cover files when `movie_deleted`
/// is true.
pub struct DeletedMovie {
    pub code: String,
    pub files_deleted: usize,
    pub movie_deleted: bool,
    pub cover_paths: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MovieSummary {
    pub id: i64,
    pub code: String,
    pub title: Option<String>,
    pub duration: Option<i64>,
    pub cover_portrait: Option<String>,
    pub cover_landscape: Option<String>,
    pub created_at: String,
    pub series: Option<String>,
    pub studio: Option<String>,
    pub maker: Option<String>,
    pub actors: Option<String>,
    pub scraped_at: Option<String>,
    pub scrape_error: Option<String>,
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
    pub cover_portrait: Option<String>,
    pub cover_landscape: Option<String>,
    pub series: Option<String>,
    pub studio: Option<String>,
    pub maker: Option<String>,
    pub release_date: Option<String>,
    pub category: Option<String>,
    pub director: Option<String>,
    pub source: Option<String>,
    pub scraped_at: Option<String>,
    pub scrape_error: Option<String>,
    pub actors: Option<String>,
}

/// Metadata handed to [`apply_scraped_metadata`].
pub struct ScrapedMeta<'a> {
    pub source: &'a str,
    pub title: Option<&'a str>,
    pub release_date: Option<&'a str>,
    pub duration_secs: Option<i64>,
    pub director: Option<&'a str>,
    pub maker: Option<&'a str>,
    pub studio: Option<&'a str>,
    pub series: Option<&'a str>,
    pub genres: &'a [String],
    pub actors: &'a [String],
    pub cover_landscape: Option<&'a str>,
    pub cover_portrait: Option<&'a str>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct ApplySummary {
    pub filled: Vec<String>,
    pub skipped: Vec<String>,
    pub tags: usize,
    pub actors: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ScrapeTarget {
    pub id: i64,
    pub code: String,
    pub scraped_at: Option<String>,
    pub scrape_error: Option<String>,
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
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct UiSettings {
    pub cover_mode: String,
    pub cover_columns_portrait: i64,
    pub cover_columns_landscape: i64,
    pub view_mode: String,
    pub sort_key: String,
    pub motion_mode: String,
    pub scrape_source: String,
    pub scrape_base_javbus: String,
    pub scrape_base_javlibrary: String,
    /// Cloudflare clearance cookie for JavLibrary, captured from the app's
    /// verification window. Empty until the user passes the check once.
    pub scrape_cookie_javlibrary: String,
    /// Unix seconds of the last successful capture, 0 when never verified.
    pub scrape_cookie_javlibrary_at: i64,
    pub scrape_proxy: String,
    pub scrape_cache_days: i64,
    pub scrape_delay_ms: i64,
    pub scrape_timeout_secs: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ImportStats {
    pub matched: usize,
    pub unmatched: usize,
    pub movies_created: usize,
    pub files_inserted: usize,
    pub identified_movies: usize,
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

/// Data directory whose schema was already migrated by this process.
///
/// Every command opens its own connection, and re-running the schema batch plus
/// the WAL switch for each of them is pure overhead once the first call
/// succeeded.
static MIGRATED_DATA_DIR: Mutex<Option<PathBuf>> = Mutex::new(None);

pub fn open_app() -> std::result::Result<Connection, String> {
    let data_dir = app_data_dir()?;
    fs::create_dir_all(&data_dir).map_err(|error| error.to_string())?;
    let conn = Connection::open(database_path()?).map_err(|error| error.to_string())?;

    let migrated = MIGRATED_DATA_DIR
        .lock()
        .map(|guard| guard.as_deref() == Some(data_dir.as_path()))
        .unwrap_or(false);
    if migrated {
        configure_connection(&conn).map_err(|error| error.to_string())?;
    } else {
        migrate(&conn)?;
        if let Ok(mut guard) = MIGRATED_DATA_DIR.lock() {
            *guard = Some(data_dir);
        }
    }
    Ok(conn)
}

pub fn add_library(conn: &Connection, name: &str, path: &str) -> std::result::Result<i64, String> {
    let transaction = conn
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;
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
         VALUES (?1, ?2, 1, ?3)
         ON CONFLICT(path) DO UPDATE SET name = excluded.name, enabled = 1",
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
        identified_movies: 0,
    };
    let mut identified_movie_ids = HashSet::new();

    for (index, file) in files.iter().enumerate() {
        // A path that is already indexed keeps the movie it belongs to: an
        // edited code (or a parser change) must not create a second, file-less
        // movie while the existing one silently keeps the file.
        let existing = existing_file(conn, &file.path)?;

        if let Some(code) = file.code.as_ref() {
            stats.matched += 1;
            let (movie_id, created) = match existing.as_ref() {
                Some(found) => (found.movie_id, false),
                None => ensure_movie(conn, &code.code)?,
            };
            if created {
                stats.movies_created += 1;
            }
            identified_movie_ids.insert(movie_id);

            // Probing spawns ffprobe, so it runs before the transaction and only
            // for a file that actually changed; an unchanged file keeps the
            // media info that is already stored.
            let unchanged = existing
                .as_ref()
                .is_some_and(|found| found.is_unchanged(file));
            let media_info = if probe_media && !unchanged {
                media::probe_file(&file.path).ok()
            } else {
                None
            };

            // One transaction per file: the statements that belong together
            // commit together, and an import no longer performs a separate
            // fsync for each of them.
            let tx = conn
                .unchecked_transaction()
                .map_err(|error| error.to_string())?;
            let inserted = insert_file(&tx, library_id, movie_id, file, media_info.as_ref())?;
            tx.commit().map_err(|error| error.to_string())?;
            if inserted {
                stats.files_inserted += 1;
            }
        } else {
            stats.unmatched += 1;
            let tx = conn
                .unchecked_transaction()
                .map_err(|error| error.to_string())?;
            // The name no longer yields a code, so the row stops being a match.
            if existing.is_some() {
                tx.execute("DELETE FROM files WHERE path = ?1", [file.path.as_str()])
                    .map_err(|error| error.to_string())?;
            }
            insert_unmatched_file(&tx, library_id, file)?;
            tx.commit().map_err(|error| error.to_string())?;
        }

        on_progress(index + 1, files.len());
    }

    stats.identified_movies = identified_movie_ids.len();
    Ok(stats)
}

/// The index row an already-imported path points at.
struct IndexedFile {
    movie_id: i64,
    size: Option<i64>,
    mtime: Option<String>,
}

impl IndexedFile {
    /// Same size and timestamp: the file did not change, so probing it again
    /// would spawn ffprobe for nothing.
    fn is_unchanged(&self, file: &ScannedFile) -> bool {
        self.size == Some(file.size as i64)
            && self.mtime.as_deref() == file.modified.map(|value| value.to_string()).as_deref()
    }
}

fn existing_file(
    conn: &Connection,
    path: &str,
) -> std::result::Result<Option<IndexedFile>, String> {
    conn.query_row(
        "SELECT movie_id, size, mtime FROM files WHERE path = ?1",
        [path],
        |row| {
            Ok(IndexedFile {
                movie_id: row.get(0)?,
                size: row.get(1)?,
                mtime: row.get(2)?,
            })
        },
    )
    .optional()
    .map_err(|error| error.to_string())
}

/// Drop index rows whose file is gone from the disk.
///
/// Only the scanned library is considered, and only paths that are actually
/// missing: a file that was added by hand from outside the library folder still
/// exists, so a later scan of that folder must not drop it. The caller skips
/// this when the walk found nothing, which keeps an unplugged or unmounted
/// drive from emptying the library.
pub fn prune_missing_files(
    conn: &Connection,
    library_id: i64,
    seen: &HashSet<String>,
) -> std::result::Result<usize, String> {
    if seen.is_empty() {
        return Ok(0);
    }
    let paths = {
        let mut statement = conn
            .prepare("SELECT path FROM files WHERE library_id = ?1")
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([library_id], |row| row.get::<_, String>(0))
            .map_err(|error| error.to_string())?;
        rows.collect::<Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };

    let gone: Vec<String> = paths
        .into_iter()
        .filter(|path| !seen.contains(path) && !Path::new(path).exists())
        .collect();
    if gone.is_empty() {
        return Ok(0);
    }

    let tx = conn
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;
    let mut removed = 0usize;
    for path in &gone {
        removed += tx
            .execute("DELETE FROM files WHERE path = ?1", [path.as_str()])
            .map_err(|error| error.to_string())?;
    }
    tx.commit().map_err(|error| error.to_string())?;
    Ok(removed)
}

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

/// Movie summaries for one library, optionally filtered by a code/title search.
///
/// The match runs in SQLite instead of the webview: the wall only receives the
/// hits, and typing does not sort the whole library in JavaScript.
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
                      WHERE ma.movie_id = m.id)
             FROM movies m
             LEFT JOIN series s ON s.id = m.series_id
             LEFT JOIN studios st ON st.id = m.studio_id
             WHERE (?1 IS NULL OR EXISTS (
                        SELECT 1 FROM files scope
                         WHERE scope.movie_id = m.id AND scope.library_id = ?1))
               AND (?2 IS NULL
                    OR m.code LIKE ?2 ESCAPE '!'
                    OR IFNULL(m.title, '') LIKE ?2 ESCAPE '!')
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
    Ok(MovieSummary {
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
    })
}

pub fn get_movie_files(
    conn: &Connection,
    movie_id: i64,
    library_id: i64,
) -> std::result::Result<Vec<MovieFile>, String> {
    let mut statement = conn
        .prepare(
            "SELECT id, path, size, width, height, duration, is_primary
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

pub fn get_movie_file(
    conn: &Connection,
    file_id: i64,
    library_id: i64,
) -> std::result::Result<Option<MovieFile>, String> {
    let file = conn
        .query_row(
            "SELECT id, path, size, width, height, duration, is_primary
             FROM files
             WHERE id = ?1 AND library_id = ?2",
            params![file_id, library_id],
            |row| {
                Ok(MovieFile {
                    id: row.get(0)?,
                    path: row.get(1)?,
                    size: row.get(2)?,
                    width: row.get(3)?,
                    height: row.get(4)?,
                    duration: row.get(5)?,
                    is_primary: row.get::<_, i64>(6)? != 0,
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
                  WHERE ma.movie_id = m.id)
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

/// Update the editable metadata shown in the movie detail panel.
///
/// Text arguments follow the same contract: `None` leaves the column untouched,
/// `Some("")` clears it and `Some(value)` stores the trimmed value.
/// `duration` is always written, so `None` clears it.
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
    director: Option<&str>,
    maker: Option<&str>,
    actors: Option<&str>,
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

    // Every statement below belongs to one edit: it either lands completely or
    // not at all, instead of leaving half-filled metadata behind on an error.
    let tx = conn
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;

    if let Some(raw_code) = code {
        let next_code = raw_code.trim();
        if next_code.is_empty() {
            return Err("番号不能为空".to_string());
        }
        let taken: Option<i64> = tx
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
        tx.execute(
            "UPDATE movies SET code = ?2 WHERE id = ?1",
            params![movie_id, next_code],
        )
        .map_err(|error| error.to_string())?;
    }

    apply_optional_text(&tx, movie_id, "title", title)?;
    apply_optional_text(&tx, movie_id, "description", description)?;
    apply_optional_text(&tx, movie_id, "release_date", release_date)?;
    apply_optional_text(&tx, movie_id, "director", director)?;
    apply_optional_text(&tx, movie_id, "maker", maker)?;

    if let Some(raw_series) = series {
        let series_id = upsert_named(&tx, "series", raw_series)?;
        set_movie_fk(&tx, movie_id, "series_id", series_id)?;
    }
    if let Some(raw_studio) = studio {
        let studio_id = upsert_named(&tx, "studios", raw_studio)?;
        set_movie_fk(&tx, movie_id, "studio_id", studio_id)?;
    }
    if let Some(raw_category) = category {
        set_movie_category(&tx, movie_id, raw_category)?;
    }
    if let Some(raw_actors) = actors {
        set_movie_actors(&tx, movie_id, raw_actors)?;
    }

    tx.execute(
        "UPDATE movies SET duration = ?2 WHERE id = ?1",
        params![movie_id, duration],
    )
    .map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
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
    let stored: Option<&str> = if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    };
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
        // `actors` has no unique constraint on name, so guard with a subquery
        // instead of ON CONFLICT.
        &format!(
            "INSERT INTO {table} (name)
             SELECT ?1 WHERE NOT EXISTS (SELECT 1 FROM {table} WHERE name = ?1)"
        ),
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

/// Replace the cast list with the names typed in the detail panel.
///
/// `actors` has no unique constraint on `name`, so the shared `upsert_named`
/// helper is used instead of an `ON CONFLICT` clause.
fn set_movie_actors(
    conn: &Connection,
    movie_id: i64,
    raw: &str,
) -> std::result::Result<(), String> {
    conn.execute("DELETE FROM movie_actors WHERE movie_id = ?1", [movie_id])
        .map_err(|error| error.to_string())?;

    for name in raw
        .split([',', '，', '、', ';', '；'])
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        let Some(actor_id) = upsert_named(conn, "actors", name)? else {
            continue;
        };
        conn.execute(
            "INSERT OR IGNORE INTO movie_actors (movie_id, actor_id) VALUES (?1, ?2)",
            params![movie_id, actor_id],
        )
        .map_err(|error| error.to_string())?;
    }
    Ok(())
}

const ENUM_SETTING_VALUES: [(&str, &[&str]); 5] = [
    ("cover_mode", &["portrait", "landscape"]),
    ("view_mode", &["grid", "list"]),
    ("sort_key", &["added", "code", "title"]),
    ("motion_mode", &["system", "full", "reduced"]),
    ("scrape_source", &["javbus", "javlibrary"]),
];

const NUMBER_SETTING_RANGES: [(&str, i64, i64); 6] = [
    ("cover_columns_portrait", 2, 10),
    ("cover_columns_landscape", 2, 10),
    ("scrape_cache_days", 0, 365),
    ("scrape_delay_ms", 0, 10_000),
    ("scrape_timeout_secs", 5, 120),
    ("scrape_cookie_javlibrary_at", 0, 9_999_999_999),
];

const TEXT_SETTINGS: [&str; 4] = [
    "scrape_proxy",
    "scrape_base_javbus",
    "scrape_base_javlibrary",
    "scrape_cookie_javlibrary",
];

const MIN_WINDOW_WIDTH: u32 = 960;
const MIN_WINDOW_HEIGHT: u32 = 540;

/// Stored window size, if the user ever resized the window.
///
/// Only the size is persisted - the position intentionally stays out of the
/// database so Windows keeps deciding where the window opens.
pub fn get_window_size(conn: &Connection) -> Option<(u32, u32)> {
    let lookup = |key: &str| -> Option<i64> {
        conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
            row.get::<_, String>(0)
        })
        .optional()
        .ok()
        .flatten()
        .and_then(|value| value.parse().ok())
    };
    let width = lookup("window_width")?;
    let height = lookup("window_height")?;
    if width < MIN_WINDOW_WIDTH as i64 || height < MIN_WINDOW_HEIGHT as i64 {
        return None;
    }
    Some((width as u32, height as u32))
}

/// Remember the logical window size so the next start opens the same shape.
pub fn set_window_size(
    conn: &Connection,
    width: u32,
    height: u32,
) -> std::result::Result<(), String> {
    if width < MIN_WINDOW_WIDTH || height < MIN_WINDOW_HEIGHT {
        // Ignore impossible sizes instead of failing while the app closes.
        return Ok(());
    }
    for (key, value) in [("window_width", width), ("window_height", height)] {
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value.to_string()],
        )
        .map_err(|error| error.to_string())?;
    }
    Ok(())
}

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

    let number = |key: &str, fallback: i64| {
        lookup(key)
            .and_then(|value| value.parse::<i64>().ok())
            .unwrap_or(fallback)
    };
    let cover_columns = |key: &str, legacy_key: &str, legacy: [i64; 4], fallback: i64| {
        lookup(key)
            .and_then(|value| value.parse::<i64>().ok())
            .filter(|value| (2..=10).contains(value))
            .or_else(|| {
                lookup(legacy_key)
                    .and_then(|value| value.parse::<i64>().ok())
                    .map(|value| legacy[value.clamp(0, 3) as usize])
            })
            .unwrap_or(fallback)
    };
    let text = |key: &str, fallback: &str| {
        lookup(key)
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty() || fallback.is_empty())
            .unwrap_or_else(|| fallback.to_string())
    };

    Ok(UiSettings {
        cover_mode: lookup("cover_mode").unwrap_or_else(|| "portrait".to_string()),
        cover_columns_portrait: cover_columns(
            "cover_columns_portrait",
            "cover_size_portrait",
            [8, 6, 5, 4],
            6,
        ),
        cover_columns_landscape: cover_columns(
            "cover_columns_landscape",
            "cover_size_landscape",
            [4, 3, 2, 2],
            3,
        ),
        view_mode: lookup("view_mode").unwrap_or_else(|| "grid".to_string()),
        sort_key: lookup("sort_key").unwrap_or_else(|| "added".to_string()),
        motion_mode: lookup("motion_mode")
            .filter(|value| matches!(value.as_str(), "system" | "full" | "reduced"))
            .unwrap_or_else(|| "system".to_string()),
        scrape_source: lookup("scrape_source").unwrap_or_else(|| "javbus".to_string()),
        scrape_base_javbus: text("scrape_base_javbus", "https://www.javbus.com"),
        scrape_base_javlibrary: text("scrape_base_javlibrary", "https://www.javlibrary.com"),
        scrape_cookie_javlibrary: lookup("scrape_cookie_javlibrary").unwrap_or_default(),
        scrape_cookie_javlibrary_at: number("scrape_cookie_javlibrary_at", 0),
        scrape_proxy: lookup("scrape_proxy").unwrap_or_default(),
        scrape_cache_days: number("scrape_cache_days", 7).clamp(0, 365),
        scrape_delay_ms: number("scrape_delay_ms", 1200).clamp(0, 10_000),
        scrape_timeout_secs: number("scrape_timeout_secs", 20).clamp(5, 120),
    })
}

/// Store the Cloudflare clearance cookie the verification window captured.
pub fn save_scrape_cookie(conn: &Connection, cookie: &str) -> std::result::Result<(), String> {
    let trimmed = cookie.trim();
    if trimmed.is_empty() {
        return Err("验证窗口没有捕获到任何凭证".to_string());
    }
    set_ui_setting(conn, "scrape_cookie_javlibrary", trimmed)?;
    set_ui_setting(
        conn,
        "scrape_cookie_javlibrary_at",
        &crate::store::unix_seconds().to_string(),
    )
}

/// Drop the stored cookie once Cloudflare rejects it (or the user re-verifies).
pub fn clear_scrape_cookie(conn: &Connection) -> std::result::Result<(), String> {
    set_ui_setting(conn, "scrape_cookie_javlibrary", "")?;
    set_ui_setting(conn, "scrape_cookie_javlibrary_at", "0")
}

/// Drop every cached provider payload.
///
/// The cache is only a fetch cache: metadata that was already applied lives in
/// `movies`/`tags`/`cast` and is deliberately left alone.
pub fn clear_scrape_cache(conn: &Connection) -> std::result::Result<usize, String> {
    conn.execute("DELETE FROM scrape_cache", [])
        .map_err(|error| error.to_string())
}

/// Wall-clock seconds since the Unix epoch, used for cookie timestamps.
pub fn unix_seconds() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or_default()
}

pub fn set_ui_setting(
    conn: &Connection,
    key: &str,
    value: &str,
) -> std::result::Result<(), String> {
    if let Some((_, allowed)) = ENUM_SETTING_VALUES.iter().find(|(name, _)| *name == key) {
        if !allowed.contains(&value) {
            return Err(format!("设置项 {key} 不接受取值：{value}"));
        }
    } else if let Some((_, min, max)) = NUMBER_SETTING_RANGES
        .iter()
        .find(|(name, _, _)| *name == key)
    {
        let parsed: i64 = value
            .trim()
            .parse()
            .map_err(|_| format!("设置项 {key} 需要整数"))?;
        if parsed < *min || parsed > *max {
            return Err(format!("设置项 {key} 需在 {min}-{max} 之间"));
        }
    } else if TEXT_SETTINGS.contains(&key) {
        let trimmed = value.trim();
        // A clearance cookie is a long opaque blob, not a URL.
        let limit = if key == "scrape_cookie_javlibrary" {
            2000
        } else {
            300
        };
        if trimmed.chars().count() > limit {
            return Err(format!("设置项 {key} 过长"));
        }
        if !matches!(key, "scrape_proxy" | "scrape_cookie_javlibrary")
            && !trimmed.is_empty()
            && !(trimmed.starts_with("http://") || trimmed.starts_with("https://"))
        {
            return Err(format!("设置项 {key} 需要以 http:// 或 https:// 开头"));
        }
    } else {
        return Err(format!("不支持的设置项：{key}"));
    }
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

/// Cached provider payload, only when it is younger than `max_age_days`.
pub fn scrape_cache_get(
    conn: &Connection,
    code: &str,
    source: &str,
    max_age_days: i64,
) -> std::result::Result<Option<String>, String> {
    if max_age_days <= 0 {
        return Ok(None);
    }
    conn.query_row(
        "SELECT payload_json
           FROM scrape_cache
          WHERE code = ?1
            AND source = ?2
            AND payload_json IS NOT NULL
            AND fetched_at IS NOT NULL
            AND (julianday('now') - julianday(fetched_at)) <= ?3",
        params![code, source, max_age_days as f64],
        |row| row.get::<_, String>(0),
    )
    .optional()
    .map_err(|error| error.to_string())
}

pub fn scrape_cache_put(
    conn: &Connection,
    code: &str,
    source: &str,
    payload_json: &str,
) -> std::result::Result<(), String> {
    conn.execute(
        "INSERT INTO scrape_cache (code, source, payload_json, fetched_at)
         VALUES (?1, ?2, ?3, CURRENT_TIMESTAMP)
         ON CONFLICT(code, source) DO UPDATE SET
            payload_json = excluded.payload_json,
            fetched_at = CURRENT_TIMESTAMP",
        params![code, source, payload_json],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

pub fn mark_scrape_failure(
    conn: &Connection,
    movie_id: i64,
    message: &str,
) -> std::result::Result<(), String> {
    conn.execute(
        "UPDATE movies SET scrape_error = ?2 WHERE id = ?1",
        params![movie_id, message],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

/// Movies worth scraping: everything in the library, or only never-scraped ones.
/// "Missing" also covers a movie whose last scrape failed or that still has an
/// empty title/cover slot, so a batch run can repair an incomplete library.
pub fn list_scrape_targets(
    conn: &Connection,
    library_id: Option<i64>,
    only_missing: bool,
) -> std::result::Result<Vec<ScrapeTarget>, String> {
    let mut statement = conn
        .prepare(
            "SELECT m.id, m.code, m.scraped_at, m.scrape_error
               FROM movies m
              WHERE (?1 IS NULL OR EXISTS (
                        SELECT 1 FROM files f
                         WHERE f.movie_id = m.id AND f.library_id = ?1))
                AND (?2 = 0
                     OR m.scraped_at IS NULL
                     OR m.scrape_error IS NOT NULL
                     OR m.title IS NULL
                     OR m.title = ''
                     OR m.cover_landscape IS NULL
                     OR m.cover_landscape = ''
                     OR m.cover_portrait IS NULL
                     OR m.cover_portrait = '')
              ORDER BY m.created_at DESC, m.id DESC",
        )
        .map_err(|error| error.to_string())?;
    let targets = statement
        .query_map(params![library_id, only_missing as i64], |row| {
            Ok(ScrapeTarget {
                id: row.get(0)?,
                code: row.get(1)?,
                scraped_at: row.get(2)?,
                scrape_error: row.get(3)?,
            })
        })
        .map_err(|error| error.to_string())?
        .collect::<Result<Vec<_>>>()
        .map_err(|error| error.to_string())?;
    Ok(targets)
}

/// Scrape targets for an explicit selection (batch-select mode).
pub fn list_scrape_targets_by_ids(
    conn: &Connection,
    movie_ids: &[i64],
) -> std::result::Result<Vec<ScrapeTarget>, String> {
    if movie_ids.is_empty() {
        return Ok(Vec::new());
    }

    let mut found: HashMap<i64, ScrapeTarget> = HashMap::new();
    // One query per batch instead of one query per id: a batch selection can be
    // thousands of movies long, and N round trips are measurable.
    for chunk in movie_ids.chunks(SQL_PARAMETER_CHUNK) {
        let placeholders = vec!["?"; chunk.len()].join(",");
        let sql = format!(
            "SELECT id, code, scraped_at, scrape_error FROM movies WHERE id IN ({placeholders})"
        );
        let mut statement = conn.prepare(&sql).map_err(|error| error.to_string())?;
        let rows = statement
            .query_map(params_from_iter(chunk.iter()), |row| {
                Ok(ScrapeTarget {
                    id: row.get(0)?,
                    code: row.get(1)?,
                    scraped_at: row.get(2)?,
                    scrape_error: row.get(3)?,
                })
            })
            .map_err(|error| error.to_string())?;
        for target in rows {
            let target = target.map_err(|error| error.to_string())?;
            found.insert(target.id, target);
        }
    }

    // Keep the caller's order - the batch loop reports progress in it - and skip
    // ids that no longer exist.
    let mut targets = Vec::new();
    for movie_id in movie_ids {
        if let Some(target) = found.remove(movie_id) {
            targets.push(target);
        }
    }
    Ok(targets)
}

/// Remove one movie from one library.
///
/// Files are library-scoped while movie metadata is shared by code. The movie
/// row, its tags/cast and its cover files are removed only after the last file
/// reference disappears; video files are never touched.
pub fn delete_movie(
    conn: &Connection,
    movie_id: i64,
    library_id: i64,
) -> std::result::Result<Option<DeletedMovie>, String> {
    let movie = conn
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

    let transaction = conn
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;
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
    transaction.commit().map_err(|error| error.to_string())?;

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

fn fill_text_column(
    conn: &Connection,
    movie_id: i64,
    column: &str,
    value: Option<&str>,
    force: bool,
    label: &str,
    summary: &mut ApplySummary,
) -> std::result::Result<(), String> {
    let Some(value) = value.map(str::trim).filter(|item| !item.is_empty()) else {
        return Ok(());
    };
    let statement = format!(
        "UPDATE movies
            SET {column} = ?2
          WHERE id = ?1
            AND (?3 = 1 OR {column} IS NULL OR {column} = '')"
    );
    let changed = conn
        .execute(&statement, params![movie_id, value, force as i64])
        .map_err(|error| error.to_string())?;
    if changed > 0 {
        summary.filled.push(label.to_string());
    } else {
        summary.skipped.push(format!("{label}·已有内容"));
    }
    Ok(())
}

fn fill_number_column(
    conn: &Connection,
    movie_id: i64,
    column: &str,
    value: Option<i64>,
    force: bool,
    label: &str,
    summary: &mut ApplySummary,
) -> std::result::Result<(), String> {
    let Some(value) = value.filter(|item| *item > 0) else {
        return Ok(());
    };
    let statement = format!(
        "UPDATE movies
            SET {column} = ?2
          WHERE id = ?1
            AND (?3 = 1 OR {column} IS NULL OR {column} = 0)"
    );
    let changed = conn
        .execute(&statement, params![movie_id, value, force as i64])
        .map_err(|error| error.to_string())?;
    if changed > 0 {
        summary.filled.push(label.to_string());
    } else {
        summary.skipped.push(format!("{label}·已有内容"));
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn fill_named_fk(
    conn: &Connection,
    movie_id: i64,
    column: &str,
    table: &str,
    value: Option<&str>,
    force: bool,
    label: &str,
    summary: &mut ApplySummary,
) -> std::result::Result<(), String> {
    let Some(value) = value.map(str::trim).filter(|item| !item.is_empty()) else {
        return Ok(());
    };
    let needs_write: i64 = conn
        .query_row(
            &format!("SELECT CASE WHEN ?2 = 1 OR {column} IS NULL THEN 1 ELSE 0 END FROM movies WHERE id = ?1"),
            params![movie_id, force as i64],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if needs_write == 0 {
        summary.skipped.push(format!("{label}·已有内容"));
        return Ok(());
    }
    let id = upsert_named(conn, table, value)?;
    conn.execute(
        &format!("UPDATE movies SET {column} = ?2 WHERE id = ?1"),
        params![movie_id, id],
    )
    .map_err(|error| error.to_string())?;
    summary.filled.push(label.to_string());
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn fill_relation(
    conn: &Connection,
    movie_id: i64,
    relation_table: &str,
    relation_column: &str,
    parent_table: &str,
    names: &[String],
    force: bool,
    label: &str,
    summary: &mut ApplySummary,
) -> std::result::Result<usize, String> {
    if names.is_empty() {
        return Ok(0);
    }
    let existing: i64 = conn
        .query_row(
            &format!("SELECT COUNT(*) FROM {relation_table} WHERE movie_id = ?1"),
            [movie_id],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if existing > 0 && !force {
        summary.skipped.push(format!("{label}·已有内容"));
        return Ok(0);
    }

    conn.execute(
        &format!("DELETE FROM {relation_table} WHERE movie_id = ?1"),
        [movie_id],
    )
    .map_err(|error| error.to_string())?;

    let mut written = 0;
    for name in names {
        let Some(parent_id) = upsert_named(conn, parent_table, name)? else {
            continue;
        };
        conn.execute(
            &format!(
                "INSERT OR IGNORE INTO {relation_table} (movie_id, {relation_column})
                 VALUES (?1, ?2)"
            ),
            params![movie_id, parent_id],
        )
        .map_err(|error| error.to_string())?;
        written += 1;
    }
    summary.filled.push(format!("{label}×{written}"));
    Ok(written)
}

/// Write scraped metadata into the database.
///
/// Default policy: fill empty fields only, so hand-edited values survive a
/// re-scrape. `force` overwrites everything the source provides.
pub fn apply_scraped_metadata(
    conn: &Connection,
    movie_id: i64,
    meta: &ScrapedMeta<'_>,
    force: bool,
) -> std::result::Result<ApplySummary, String> {
    let exists: Option<i64> = conn
        .query_row("SELECT id FROM movies WHERE id = ?1", [movie_id], |row| {
            row.get(0)
        })
        .optional()
        .map_err(|error| error.to_string())?;
    if exists.is_none() {
        return Err(format!("找不到影片：{movie_id}"));
    }

    // Scraped metadata lands as one transaction: a failure halfway through
    // must not leave a movie with half of the new fields applied.
    let tx = conn
        .unchecked_transaction()
        .map_err(|error| error.to_string())?;
    let mut summary = ApplySummary::default();

    // The code is the user's identity for the file: never rewrite it here.
    fill_text_column(
        &tx,
        movie_id,
        "title",
        meta.title,
        force,
        "标题",
        &mut summary,
    )?;
    fill_text_column(
        &tx,
        movie_id,
        "release_date",
        meta.release_date,
        force,
        "发行日期",
        &mut summary,
    )?;
    fill_text_column(
        &tx,
        movie_id,
        "director",
        meta.director,
        force,
        "导演",
        &mut summary,
    )?;
    fill_text_column(
        &tx,
        movie_id,
        "maker",
        meta.maker,
        force,
        "制作商",
        &mut summary,
    )?;
    fill_number_column(
        &tx,
        movie_id,
        "duration",
        meta.duration_secs,
        force,
        "时长",
        &mut summary,
    )?;
    fill_named_fk(
        &tx,
        movie_id,
        "studio_id",
        "studios",
        meta.studio,
        force,
        "发行商",
        &mut summary,
    )?;
    fill_named_fk(
        &tx,
        movie_id,
        "series_id",
        "series",
        meta.series,
        force,
        "系列",
        &mut summary,
    )?;

    summary.tags = fill_relation(
        &tx,
        movie_id,
        "movie_tags",
        "tag_id",
        "tags",
        meta.genres,
        force,
        "类别",
        &mut summary,
    )?;
    summary.actors = fill_relation(
        &tx,
        movie_id,
        "movie_actors",
        "actor_id",
        "actors",
        meta.actors,
        force,
        "演员",
        &mut summary,
    )?;

    for (kind, cover, label) in [
        (CoverKind::Portrait, meta.cover_portrait, "竖版封面"),
        (CoverKind::Landscape, meta.cover_landscape, "横版封面"),
    ] {
        let Some(cover) = cover.filter(|value| !value.trim().is_empty()) else {
            continue;
        };
        let needs_cover: i64 = tx
            .query_row(
                &format!(
                    "SELECT CASE WHEN ?2 = 1 OR {column} IS NULL OR {column} = '' THEN 1 ELSE 0 END
                       FROM movies WHERE id = ?1",
                    column = kind.column()
                ),
                params![movie_id, force as i64],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if needs_cover == 1 {
            set_movie_cover(&tx, movie_id, kind, Some(cover))?;
            summary.filled.push(label.to_string());
        } else {
            summary.skipped.push(format!("{label}·已有内容"));
        }
    }

    tx.execute(
        "UPDATE movies
            SET source = ?2, scraped_at = CURRENT_TIMESTAMP, scrape_error = NULL
          WHERE id = ?1",
        params![movie_id, meta.source],
    )
    .map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;

    Ok(summary)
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

fn has_primary_file(
    conn: &Connection,
    movie_id: i64,
    library_id: i64,
    path: &str,
) -> std::result::Result<bool, String> {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM files
              WHERE movie_id = ?1
                AND library_id = ?2
                AND path <> ?3
                AND is_primary = 1",
            params![movie_id, library_id, path],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    Ok(count > 0)
}

fn insert_file(
    conn: &Connection,
    library_id: i64,
    movie_id: i64,
    file: &ScannedFile,
    media_info: Option<&media::MediaInfo>,
) -> std::result::Result<bool, String> {
    let part = file.code.as_ref().and_then(|code| code.part);
    // Exactly one file per movie carries the primary flag: an explicit first
    // part always takes it over, a file with no part marker only claims it when
    // nobody has it yet. Before the part marker was parsed case-insensitively,
    // "abc-123-cd1.mp4" and "abc-123-cd2.mp4" were both stored as primary.
    let takes_primary = part == Some(1)
        || (part.is_none() && !has_primary_file(conn, movie_id, library_id, &file.path)?);
    let is_primary = if takes_primary { 1 } else { 0 };
    if is_primary == 1 {
        conn.execute(
            "UPDATE files
                SET is_primary = 0
              WHERE movie_id = ?1 AND library_id = ?2 AND path <> ?3",
            params![movie_id, library_id, file.path],
        )
        .map_err(|error| error.to_string())?;
    }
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
                duration = COALESCE(excluded.duration, files.duration),
                is_primary = excluded.is_primary",
            params![
                movie_id,
                library_id,
                file.path,
                file.size as i64,
                file.modified.map(|value| value.to_string()),
                // NULL (not an empty string) so a rescan that skipped the
                // probe keeps the codec that is already stored.
                media_info.and_then(|info| info.video_codec.as_deref()),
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

/// Key used by the health check's write probe. It is reserved for this purpose
/// so the check can never collide with a real setting.
const HEALTHCHECK_KEY: &str = "__vaultra_healthcheck__";

/// Check the real application database: open and migrate it first (so a
/// first-run database is usable), then verify the schema, integrity, foreign
/// keys and a real committed write cycle.
pub fn self_test() -> std::result::Result<String, String> {
    let conn = open_app()?;
    database_health_check(&conn)
}

/// Run the health checks against an already configured connection.
///
/// Keeping this separate from [`self_test`] lets tests point it at temporary
/// files and exercise failure modes without touching the real data directory.
fn database_health_check(conn: &Connection) -> std::result::Result<String, String> {
    let schema_version: i64 = conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|error| format!("读取 schema 版本失败：{error}"))?;
    if schema_version != SCHEMA_VERSION {
        return Err(format!(
            "schema 版本不匹配：期望 {SCHEMA_VERSION}，实际 {schema_version}"
        ));
    }

    // `quick_check(1)` caps the number of reported problems, not the amount of
    // data it inspects. A healthy database yields one row containing "ok".
    let mut quick_check = conn
        .prepare("PRAGMA quick_check(1)")
        .map_err(|error| format!("数据库完整性检查失败：{error}"))?;
    let quick_rows = quick_check
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| format!("数据库完整性检查失败：{error}"))?
        .collect::<Result<Vec<_>>>()
        .map_err(|error| format!("数据库完整性检查失败：{error}"))?;
    drop(quick_check);
    if quick_rows.len() != 1 || quick_rows[0] != "ok" {
        return Err(format!(
            "数据库完整性检查未通过：{}",
            if quick_rows.is_empty() {
                "没有返回结果".to_string()
            } else {
                quick_rows.join("; ")
            }
        ));
    }

    let library_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM libraries", [], |row| row.get(0))
        .map_err(|error| format!("基础读取失败：{error}"))?;

    let foreign_key_problem = conn
        .query_row("PRAGMA foreign_key_check", [], |row| {
            row.get::<_, String>(0)
        })
        .optional()
        .map_err(|error| format!("外键检查失败：{error}"))?;
    if let Some(problem) = foreign_key_problem {
        return Err(format!("外键检查未通过：{problem}"));
    }

    // A real write transaction proves the database accepts writes (not
    // read-only), can take a write lock, and can commit through WAL to disk.
    // The probe is removed before commit, so a healthy database is left
    // unchanged.
    let transaction = conn
        .unchecked_transaction()
        .map_err(|error| format!("开启写入测试事务失败：{error}"))?;
    transaction
        .execute(
            "INSERT INTO settings (key, value) VALUES (?1, '1')",
            params![HEALTHCHECK_KEY],
        )
        .map_err(|error| format!("写入测试失败：{error}"))?;
    let read_back: Option<String> = transaction
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![HEALTHCHECK_KEY],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| format!("写入测试读取失败：{error}"))?;
    if read_back.as_deref() != Some("1") {
        return Err("写入测试读取值不一致".to_string());
    }
    transaction
        .execute(
            "DELETE FROM settings WHERE key = ?1",
            params![HEALTHCHECK_KEY],
        )
        .map_err(|error| format!("写入测试清理失败：{error}"))?;
    let leftover: Option<String> = transaction
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![HEALTHCHECK_KEY],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| format!("写入测试清理校验失败：{error}"))?;
    if leftover.is_some() {
        return Err("写入测试清理后仍有残留".to_string());
    }
    transaction
        .commit()
        .map_err(|error| format!("写入测试提交失败：{error}"))?;

    let committed_leftover: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![HEALTHCHECK_KEY],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| format!("写入测试提交校验失败：{error}"))?;
    if committed_leftover.is_some() {
        return Err("写入测试提交后仍有残留".to_string());
    }

    Ok(format!(
        "database ok, schema_version={schema_version}, libraries={library_count}, quick_check=ok, writable=true"
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Diagnostic: replay the scan → import chain against a *copy* of a real
    /// portable database. Never touches the original file.
    #[test]
    #[ignore = "diagnostic: needs a real database copy"]
    fn diagnose_real_library_import() {
        let source = std::path::PathBuf::from(r"F:\AVLIBRARY\dist-portable\data\vaultra.db");
        if !source.exists() {
            println!("skip: no portable database at {}", source.display());
            return;
        }
        let dir = std::env::temp_dir().join(format!("vaultra-diag-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::copy(&source, dir.join("vaultra.db")).unwrap();
        std::env::set_var("VAULTRA_DATA_DIR", &dir);

        let conn = match open_app() {
            Ok(conn) => conn,
            Err(error) => {
                println!("open_app FAILED: {error}");
                return;
            }
        };
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        let libraries = list_libraries(&conn).unwrap();
        println!("user_version={version} libraries={}", libraries.len());
        for library in &libraries {
            println!(
                "  id={} name_len={} path_len={} movies={}",
                library.id,
                library.name.chars().count(),
                library.path.chars().count(),
                library.movie_count
            );
        }

        let folder = r"F:\测试影片库";
        match crate::scanner::scan_directory(folder) {
            Ok(report) => {
                let files = report.files;
                println!(
                    "scan_dir ok: files={} with_code={} complete={} skipped={}",
                    files.len(),
                    files.iter().filter(|file| file.code.is_some()).count(),
                    report.complete,
                    report.skipped_entries
                );
                if let Some(library) = libraries.first() {
                    match import_scan(&conn, library.id, &files, true) {
                        Ok(stats) => println!(
                            "import ok: matched={} unmatched={} movies_created={} files_inserted={} identified_movies={}",
                            stats.matched,
                            stats.unmatched,
                            stats.movies_created,
                            stats.files_inserted,
                            stats.identified_movies
                        ),
                        Err(error) => println!("import FAILED: {error}"),
                    }
                    let movies = list_movies(&conn, Some(library.id), None).unwrap();
                    println!("movies_in_library={}", movies.len());
                }
            }
            Err(error) => println!("scan_directory FAILED: {error}"),
        }

        drop(conn);
        let _ = fs::remove_dir_all(&dir);
    }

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

    fn temporary_database_path(name: &str) -> PathBuf {
        use std::sync::atomic::{AtomicU64, Ordering};

        static NEXT_ID: AtomicU64 = AtomicU64::new(0);
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        std::env::temp_dir().join(format!("vaultra-health-{name}-{}-{id}", std::process::id()))
    }

    fn count_settings(conn: &Connection) -> i64 {
        conn.query_row("SELECT COUNT(*) FROM settings", [], |row| row.get(0))
            .unwrap()
    }

    #[test]
    fn health_check_passes_on_migrated_database_without_residue() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let before = count_settings(&conn);

        let report = database_health_check(&conn).unwrap();

        assert!(report.contains(&format!("schema_version={SCHEMA_VERSION}")));
        assert!(report.contains("libraries=0"));
        assert!(report.contains("quick_check=ok"));
        assert!(report.contains("writable=true"));
        assert_eq!(count_settings(&conn), before, "health check left a setting");
    }

    #[test]
    fn health_check_fails_when_connection_is_read_only() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        conn.pragma_update(None, "query_only", true).unwrap();

        let error = database_health_check(&conn).unwrap_err();

        assert!(
            error.contains("写入测试") || error.contains("readonly"),
            "unexpected error: {error}"
        );
        assert!(
            conn.query_row(
                "SELECT COUNT(*) FROM settings WHERE key = ?1",
                params![HEALTHCHECK_KEY],
                |row| row.get::<_, i64>(0),
            )
            .unwrap()
                == 0,
            "read-only probe left residue"
        );
    }

    #[test]
    fn health_check_fails_when_schema_version_is_wrong() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        conn.execute_batch("PRAGMA user_version = 0;").unwrap();

        let error = database_health_check(&conn).unwrap_err();

        assert!(
            error.contains("schema 版本不匹配"),
            "unexpected error: {error}"
        );
    }

    #[test]
    fn health_check_fails_on_corrupt_database_file() {
        let path = temporary_database_path("corrupt.db");
        fs::write(&path, b"this is not a sqlite database").unwrap();

        let error = match Connection::open(&path) {
            Ok(conn) => {
                // A mislabelled corrupted file may carry a bogus user_version;
                // pin it so this test reaches the integrity check itself.
                if let Err(error) =
                    conn.execute_batch(&format!("PRAGMA user_version = {SCHEMA_VERSION};"))
                {
                    error.to_string()
                } else {
                    database_health_check(&conn).unwrap_err()
                }
            }
            Err(error) => error.to_string(),
        };

        assert!(
            error.contains("完整性检查")
                || error.contains("not a database")
                || error.contains("malformed"),
            "corruption went unreported: {error}"
        );
        let _ = fs::remove_file(&path);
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
        assert_eq!(stats.identified_movies, 1);

        let movies = list_movies(&conn, None, None).unwrap();
        assert_eq!(movies.len(), 1);
        assert_eq!(movies[0].code, "ABC-123");
        assert_eq!(movies[0].file_count, 1);
    }

    #[test]
    fn counts_multipart_files_as_one_identified_movie() {
        use crate::scanner::VideoCode;

        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let library_id = add_library(&conn, "Main", r"E:\Movies").unwrap();

        let files = vec![
            ScannedFile {
                path: r"E:\Movies\ABC-123-CD1.mp4".to_string(),
                file_name: "ABC-123-CD1.mp4".to_string(),
                size: 1,
                modified: None,
                code: Some(VideoCode {
                    code: "ABC-123".to_string(),
                    confidence: 0.85,
                    part: Some(1),
                }),
            },
            ScannedFile {
                path: r"E:\Movies\ABC-123-CD2.mp4".to_string(),
                file_name: "ABC-123-CD2.mp4".to_string(),
                size: 1,
                modified: None,
                code: Some(VideoCode {
                    code: "ABC-123".to_string(),
                    confidence: 0.85,
                    part: Some(2),
                }),
            },
        ];

        let stats = import_scan(&conn, library_id, &files, false).unwrap();
        assert_eq!(stats.matched, 2);
        assert_eq!(stats.unmatched, 0);
        assert_eq!(stats.movies_created, 1);
        assert_eq!(stats.files_inserted, 2);
        assert_eq!(stats.identified_movies, 1);

        let movies = list_movies(&conn, None, None).unwrap();
        assert_eq!(movies.len(), 1);
        assert_eq!(movies[0].file_count, 2);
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

    fn table_columns(conn: &Connection, table: &str) -> Vec<String> {
        let mut statement = conn
            .prepare(&format!("PRAGMA table_info({table})"))
            .unwrap();
        statement
            .query_map([], |row| row.get::<_, String>(1))
            .unwrap()
            .collect::<Result<Vec<_>>>()
            .unwrap()
    }

    #[test]
    fn creates_the_rebuilt_baseline_without_thumb_sprite() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();

        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, SCHEMA_VERSION);

        let columns = table_columns(&conn, "movies");
        for expected in ["cover_portrait", "cover_landscape", "scrape_error", "maker"] {
            assert!(
                columns.iter().any(|column| column == expected),
                "missing column {expected}"
            );
        }
        for removed in [
            "thumb_sprite",
            "cover",
            "favorite",
            "my_rating",
            "watched_at",
        ] {
            assert!(
                !columns.iter().any(|column| column == removed),
                "unexpected column {removed}"
            );
        }

        // The baseline still creates the tables the app reads on first run.
        set_ui_setting(&conn, "view_mode", "list").unwrap();
        assert_eq!(get_ui_settings(&conn).unwrap().view_mode, "list");
    }

    #[test]
    fn rejects_a_pre_baseline_database_without_touching_it() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE movies (id INTEGER PRIMARY KEY, thumb_sprite TEXT);
             PRAGMA user_version = 6;",
        )
        .unwrap();

        let error = migrate(&conn).unwrap_err();

        assert!(
            error.to_string().contains("v6"),
            "unexpected error: {error}"
        );
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 6, "rejected database must be left untouched");
        let settings_tables: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master
                  WHERE type = 'table' AND name = 'settings'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(settings_tables, 0, "rejected database must not gain tables");
    }

    #[test]
    fn stores_and_validates_ui_settings() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();

        // A "missing metadata" batch must also repair movies that were scraped
        // before but never got a title or both covers.
        let (complete, _) = ensure_movie(&conn, "AAA-001").unwrap();
        let (no_cover, _) = ensure_movie(&conn, "BBB-002").unwrap();
        ensure_movie(&conn, "CCC-003").unwrap();
        conn.execute(
            "UPDATE movies
                SET title = '标题', scraped_at = CURRENT_TIMESTAMP,
                    cover_landscape = 'covers/aaa-001_landscape.jpg',
                    cover_portrait = 'covers/aaa-001_portrait.jpg'
              WHERE id = ?1",
            [complete],
        )
        .unwrap();
        conn.execute(
            "UPDATE movies SET title = '标题', scraped_at = CURRENT_TIMESTAMP WHERE id = ?1",
            [no_cover],
        )
        .unwrap();

        let everything = list_scrape_targets(&conn, None, false).unwrap();
        assert_eq!(everything.len(), 3);
        let missing = list_scrape_targets(&conn, None, true).unwrap();
        let codes: Vec<&str> = missing.iter().map(|target| target.code.as_str()).collect();
        assert!(codes.contains(&"BBB-002"), "cover-less movie is missing");
        assert!(codes.contains(&"CCC-003"), "never-scraped movie is missing");
        assert!(!codes.contains(&"AAA-001"), "complete movie is skipped");

        let defaults = get_ui_settings(&conn).unwrap();
        assert_eq!(defaults.cover_mode, "portrait");
        assert_eq!(defaults.cover_columns_portrait, 6);
        assert_eq!(defaults.cover_columns_landscape, 3);
        assert_eq!(defaults.view_mode, "grid");
        assert_eq!(defaults.sort_key, "added");
        assert_eq!(defaults.motion_mode, "system");

        set_ui_setting(&conn, "motion_mode", "full").unwrap();
        assert_eq!(get_ui_settings(&conn).unwrap().motion_mode, "full");
        set_ui_setting(&conn, "motion_mode", "reduced").unwrap();
        assert_eq!(get_ui_settings(&conn).unwrap().motion_mode, "reduced");
        assert!(set_ui_setting(&conn, "motion_mode", "always").is_err());

        // A hand-edited invalid value must never leak into the UI.
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('motion_mode', 'always')
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [],
        )
        .unwrap();
        assert_eq!(get_ui_settings(&conn).unwrap().motion_mode, "system");

        set_ui_setting(&conn, "cover_mode", "landscape").unwrap();
        set_ui_setting(&conn, "cover_columns_landscape", "3").unwrap();
        set_ui_setting(&conn, "sort_key", "code").unwrap();

        let stored = get_ui_settings(&conn).unwrap();
        assert_eq!(stored.cover_mode, "landscape");
        assert_eq!(stored.cover_columns_landscape, 3);
        assert_eq!(stored.cover_columns_portrait, 6);
        assert_eq!(stored.sort_key, "code");

        assert!(set_ui_setting(&conn, "cover_mode", "square").is_err());
        assert!(set_ui_setting(&conn, "cover_columns_portrait", "1").is_err());
        assert!(set_ui_setting(&conn, "cover_columns_portrait", "11").is_err());
        assert!(set_ui_setting(&conn, "cover_size_portrait", "3").is_err());
        assert!(set_ui_setting(&conn, "unknown_key", "value").is_err());
        // The scrape source is exactly one of the two providers.
        set_ui_setting(&conn, "scrape_source", "javlibrary").unwrap();
        assert_eq!(get_ui_settings(&conn).unwrap().scrape_source, "javlibrary");
        assert!(set_ui_setting(&conn, "scrape_source", "auto").is_err());
        assert!(set_ui_setting(&conn, "scrape_fallback", "1").is_err());
    }

    #[test]
    fn migrates_legacy_cover_size_settings_to_columns() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('cover_size_portrait', '3')",
            [],
        )
        .unwrap();

        let settings = get_ui_settings(&conn).unwrap();
        assert_eq!(settings.cover_columns_portrait, 4);
        assert_eq!(settings.cover_columns_landscape, 3);

        // Migration is read-only: the old key remains for rollback, and the
        // new key is not created until the user actually changes the setting.
        let legacy: String = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'cover_size_portrait'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(legacy, "3");
        let migrated_rows: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM settings WHERE key = 'cover_columns_portrait'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(migrated_rows, 0);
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

        let summary = &list_movies(&conn, None, None).unwrap()[0];
        assert_eq!(
            summary.cover_portrait.as_deref(),
            Some("covers/abc-123_portrait.jpg")
        );
        assert_eq!(
            summary.cover_landscape.as_deref(),
            Some("covers/abc-123_landscape.jpg")
        );
        assert!(!summary.created_at.is_empty());

        set_movie_cover(&conn, movie_id, CoverKind::Portrait, None).unwrap();
        assert_eq!(
            list_movies(&conn, None, None).unwrap()[0].cover_portrait,
            None
        );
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
            Some("发行商Y"),
            Some("2024-05-01"),
            Some(5400),
            Some("导演Z"),
            Some("制作商M"),
            Some("演员甲, 演员乙"),
        )
        .unwrap();

        let movie = get_movie(&conn, movie_id).unwrap();
        assert_eq!(movie.code, "ABC-124");
        assert_eq!(movie.title.as_deref(), Some("标题"));
        assert_eq!(movie.description.as_deref(), Some("简介"));
        assert_eq!(movie.category.as_deref(), Some("标签A, 标签B"));
        assert_eq!(movie.series.as_deref(), Some("系列X"));
        assert_eq!(movie.studio.as_deref(), Some("发行商Y"));
        assert_eq!(movie.director.as_deref(), Some("导演Z"));
        assert_eq!(movie.maker.as_deref(), Some("制作商M"));
        assert_eq!(movie.release_date.as_deref(), Some("2024-05-01"));
        assert_eq!(movie.duration, Some(5400));
        let actors = movie.actors.clone().unwrap_or_default();
        assert!(actors.contains("演员甲") && actors.contains("演员乙"));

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
            Some(""),
            Some(""),
            Some(""),
        )
        .unwrap();

        let cleared = get_movie(&conn, movie_id).unwrap();
        assert_eq!(cleared.title, None);
        assert_eq!(cleared.category, None);
        assert_eq!(cleared.series, None);
        assert_eq!(cleared.studio.as_deref(), Some("发行商Y"));
        assert_eq!(cleared.director, None);
        assert_eq!(cleared.maker, None);
        assert_eq!(cleared.actors, None);
        assert_eq!(cleared.duration, None);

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
            None,
            None,
        )
        .is_err());

        // Summaries expose the values the cover wall filters on.
        let summary = list_movies(&conn, None, None)
            .unwrap()
            .into_iter()
            .find(|movie| movie.id == movie_id)
            .unwrap();
        assert_eq!(summary.code, "ABC-124");
        assert_eq!(summary.studio.as_deref(), Some("发行商Y"));
        assert_eq!(summary.maker.as_deref(), None);
    }

    #[test]
    fn deletes_a_movie_with_its_scraped_relations() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let library_id = add_library(&conn, "Main", r"E:\Movies").unwrap();
        let (movie_id, _) = ensure_movie(&conn, "ABC-123").unwrap();
        set_movie_cover(
            &conn,
            movie_id,
            CoverKind::Landscape,
            Some("covers/abc-123_landscape.jpg"),
        )
        .unwrap();
        update_movie_meta(
            &conn,
            movie_id,
            Some("标题"),
            None,
            None,
            Some("标签A"),
            None,
            None,
            None,
            None,
            None,
            None,
            Some("演员甲"),
        )
        .unwrap();
        conn.execute(
            "INSERT INTO files (movie_id, library_id, path)
             VALUES (?1, ?2, 'E:\\Movies\\ABC-123.mp4')",
            params![movie_id, library_id],
        )
        .unwrap();

        let deleted = delete_movie(&conn, movie_id, library_id).unwrap().unwrap();
        assert_eq!(deleted.code, "ABC-123");
        assert_eq!(deleted.files_deleted, 1);
        assert!(deleted.movie_deleted);
        assert!(list_movies(&conn, None, None).unwrap().is_empty());
        let tags: i64 = conn
            .query_row("SELECT COUNT(*) FROM movie_tags", [], |row| row.get(0))
            .unwrap();
        assert_eq!(tags, 0, "tags of the deleted movie are gone");
        let cast: i64 = conn
            .query_row("SELECT COUNT(*) FROM movie_actors", [], |row| row.get(0))
            .unwrap();
        assert_eq!(cast, 0, "cast rows of the deleted movie are gone");
        // Deleting an unknown movie reports nothing instead of failing.
        assert!(delete_movie(&conn, movie_id, library_id).unwrap().is_none());
    }

    #[test]
    fn scopes_files_and_file_counts_to_the_current_library() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let first = add_library(&conn, "First", r"E:\First").unwrap();
        let second = add_library(&conn, "Second", r"F:\Second").unwrap();
        let (movie_id, _) = ensure_movie(&conn, "SHR-001").unwrap();
        conn.execute(
            "INSERT INTO files (movie_id, library_id, path, is_primary) VALUES
                (?1, ?2, 'E:\\First\\SHR-001.mp4', 1),
                (?1, ?3, 'F:\\Second\\SHR-001.mp4', 1)",
            params![movie_id, first, second],
        )
        .unwrap();

        let first_files = get_movie_files(&conn, movie_id, first).unwrap();
        assert_eq!(first_files.len(), 1);
        assert_eq!(first_files[0].path, r"E:\First\SHR-001.mp4");
        let second_files = get_movie_files(&conn, movie_id, second).unwrap();
        assert_eq!(second_files.len(), 1);
        assert_eq!(second_files[0].path, r"F:\Second\SHR-001.mp4");

        assert_eq!(
            list_movies(&conn, Some(first), None).unwrap()[0].file_count,
            1
        );
        assert_eq!(
            list_movies(&conn, Some(second), None).unwrap()[0].file_count,
            1
        );
        assert_eq!(list_movies(&conn, None, None).unwrap()[0].file_count, 2);
    }

    #[test]
    fn keeps_one_primary_file_per_movie() {
        use crate::scanner::VideoCode;

        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let library_id = add_library(&conn, "Main", r"E:\Movies").unwrap();
        let (movie_id, _) = ensure_movie(&conn, "ABC-123").unwrap();

        let scanned = |name: &str, part: Option<u8>| ScannedFile {
            path: format!(r"E:\Movies\{name}"),
            file_name: name.to_string(),
            size: 1,
            modified: None,
            code: Some(VideoCode {
                code: "ABC-123".to_string(),
                confidence: 1.0,
                part,
            }),
        };

        // The second part is imported first and must not become the primary
        // file once the first part shows up.
        insert_file(
            &conn,
            library_id,
            movie_id,
            &scanned("ABC-123-CD2.mp4", Some(2)),
            None,
        )
        .unwrap();
        insert_file(
            &conn,
            library_id,
            movie_id,
            &scanned("ABC-123-CD1.mp4", Some(1)),
            None,
        )
        .unwrap();

        let primaries: Vec<String> = conn
            .prepare("SELECT path FROM files WHERE is_primary = 1 ORDER BY path")
            .unwrap()
            .query_map([], |row| row.get::<_, String>(0))
            .unwrap()
            .collect::<Result<Vec<_>>>()
            .unwrap();
        assert_eq!(primaries, vec![r"E:\Movies\ABC-123-CD1.mp4".to_string()]);

        // Re-importing the same rows keeps the answer stable.
        insert_file(
            &conn,
            library_id,
            movie_id,
            &scanned("ABC-123-CD2.mp4", Some(2)),
            None,
        )
        .unwrap();
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM files WHERE is_primary = 1",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(count, 1);
    }

    #[test]
    fn keeps_primary_files_independent_between_libraries() {
        use crate::scanner::VideoCode;

        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let first = add_library(&conn, "First", r"E:\First").unwrap();
        let second = add_library(&conn, "Second", r"F:\Second").unwrap();
        let (movie_id, _) = ensure_movie(&conn, "SHR-001").unwrap();
        let scanned = |library: &str, part: Option<u8>| ScannedFile {
            path: format!(r"{library}\SHR-001-CD{}.mp4", part.unwrap_or(1)),
            file_name: format!("SHR-001-CD{}.mp4", part.unwrap_or(1)),
            size: 1,
            modified: None,
            code: Some(VideoCode {
                code: "SHR-001".to_string(),
                confidence: 1.0,
                part,
            }),
        };

        insert_file(&conn, first, movie_id, &scanned(r"E:\First", Some(1)), None).unwrap();
        insert_file(
            &conn,
            second,
            movie_id,
            &scanned(r"F:\Second", Some(1)),
            None,
        )
        .unwrap();

        let primaries: Vec<(i64, String)> = conn
            .prepare("SELECT library_id, path FROM files WHERE is_primary = 1 ORDER BY library_id")
            .unwrap()
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .unwrap()
            .collect::<Result<Vec<_>>>()
            .unwrap();
        assert_eq!(primaries.len(), 2);
        assert!(primaries
            .iter()
            .any(|(id, path)| { *id == first && path == r"E:\First\SHR-001-CD1.mp4" }));
        assert!(primaries
            .iter()
            .any(|(id, path)| { *id == second && path == r"F:\Second\SHR-001-CD1.mp4" }));
    }

    #[test]
    fn deleting_from_one_library_keeps_shared_movie_until_the_last_reference() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let first = add_library(&conn, "First", r"E:\First").unwrap();
        let second = add_library(&conn, "Second", r"F:\Second").unwrap();
        let (movie_id, _) = ensure_movie(&conn, "SHR-001").unwrap();
        set_movie_cover(
            &conn,
            movie_id,
            CoverKind::Landscape,
            Some("covers/shr-001_landscape.jpg"),
        )
        .unwrap();
        conn.execute(
            "INSERT INTO files (movie_id, library_id, path) VALUES
                (?1, ?2, 'E:\\First\\SHR-001.mp4'),
                (?1, ?3, 'F:\\Second\\SHR-001.mp4')",
            params![movie_id, first, second],
        )
        .unwrap();

        let removed_first = delete_movie(&conn, movie_id, first).unwrap().unwrap();
        assert_eq!(removed_first.files_deleted, 1);
        assert!(!removed_first.movie_deleted);
        assert!(removed_first.cover_paths.is_empty());
        assert!(get_movie(&conn, movie_id).is_ok());
        assert!(list_movies(&conn, Some(first), None).unwrap().is_empty());
        assert_eq!(list_movies(&conn, Some(second), None).unwrap().len(), 1);
        let stored = get_movie(&conn, movie_id).unwrap();
        assert_eq!(
            stored.cover_landscape.as_deref(),
            Some("covers/shr-001_landscape.jpg")
        );

        let removed_last = delete_movie(&conn, movie_id, second).unwrap().unwrap();
        assert_eq!(removed_last.files_deleted, 1);
        assert!(removed_last.movie_deleted);
        assert_eq!(
            removed_last.cover_paths,
            vec!["covers/shr-001_landscape.jpg".to_string()]
        );
        assert!(get_movie(&conn, movie_id).is_err());
    }

    #[test]
    fn lists_scrape_targets_for_a_selection() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let (first, _) = ensure_movie(&conn, "AAA-001").unwrap();
        let (second, _) = ensure_movie(&conn, "BBB-002").unwrap();

        let targets = list_scrape_targets_by_ids(&conn, &[second, first, 999]).unwrap();
        assert_eq!(targets.len(), 2, "unknown ids are skipped");
        assert_eq!(targets[0].id, second);
        assert_eq!(targets[0].code, "BBB-002");
        assert_eq!(targets[1].id, first);
    }

    #[test]
    fn stores_and_clears_the_javlibrary_clearance_cookie() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();

        // Nothing stored yet.
        let settings = get_ui_settings(&conn).unwrap();
        assert!(settings.scrape_cookie_javlibrary.is_empty());
        assert_eq!(settings.scrape_cookie_javlibrary_at, 0);

        save_scrape_cookie(&conn, "  cf_clearance=abc123  ").unwrap();
        let settings = get_ui_settings(&conn).unwrap();
        assert_eq!(settings.scrape_cookie_javlibrary, "cf_clearance=abc123");
        assert!(settings.scrape_cookie_javlibrary_at > 0);

        // A long opaque cookie is accepted (the URL rule does not apply to it).
        let long = format!("cf_clearance={}", "a".repeat(900));
        save_scrape_cookie(&conn, &long).unwrap();
        assert_eq!(
            get_ui_settings(&conn).unwrap().scrape_cookie_javlibrary,
            long
        );

        // Clearing resets both the value and the timestamp.
        clear_scrape_cookie(&conn).unwrap();
        let settings = get_ui_settings(&conn).unwrap();
        assert!(settings.scrape_cookie_javlibrary.is_empty());
        assert_eq!(settings.scrape_cookie_javlibrary_at, 0);

        // An empty capture is a failure, not a silent wipe.
        assert!(save_scrape_cookie(&conn, "   ").is_err());
    }

    #[test]
    fn clears_the_scrape_cache_but_keeps_applied_metadata() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let (id, _) = ensure_movie(&conn, "AAA-001").unwrap();
        conn.execute("UPDATE movies SET title = '标题' WHERE id = ?1", [id])
            .unwrap();
        scrape_cache_put(&conn, "AAA-001", "javbus", "{}").unwrap();
        scrape_cache_put(&conn, "AAA-001", "javlibrary", "{}").unwrap();
        assert!(scrape_cache_get(&conn, "AAA-001", "javbus", 7)
            .unwrap()
            .is_some());

        assert_eq!(clear_scrape_cache(&conn).unwrap(), 2);

        assert!(scrape_cache_get(&conn, "AAA-001", "javbus", 7)
            .unwrap()
            .is_none());
        // Applied metadata is not part of the cache.
        assert_eq!(get_movie(&conn, id).unwrap().title.as_deref(), Some("标题"));
    }

    #[test]
    fn stores_the_window_size_without_position() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        assert_eq!(get_window_size(&conn), None);

        set_window_size(&conn, 1440, 900).unwrap();
        assert_eq!(get_window_size(&conn), Some((1440, 900)));

        // A later resize overwrites both numbers.
        set_window_size(&conn, 1280, 720).unwrap();
        assert_eq!(get_window_size(&conn), Some((1280, 720)));

        // Sizes below the configured minimum (960x540) are refused, and no
        // position key is ever written.
        set_window_size(&conn, 320, 200).unwrap();
        assert_eq!(get_window_size(&conn), Some((1280, 720)));
        let keys: Vec<String> = conn
            .prepare("SELECT key FROM settings ORDER BY key")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<Result<Vec<_>>>()
            .unwrap();
        assert_eq!(keys, vec!["window_height", "window_width"]);
    }

    #[test]
    fn renames_reorders_and_deletes_libraries_without_orphans() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let first = add_library(&conn, "First", r"E:\First").unwrap();
        let second = add_library(&conn, "Second", r"E:\Second").unwrap();
        let third = add_library(&conn, "Third", r"E:\Third").unwrap();

        rename_library(&conn, second, "Renamed").unwrap();
        reorder_libraries(&conn, &[third, first, second]).unwrap();
        let libraries = list_libraries(&conn).unwrap();
        assert_eq!(
            libraries
                .iter()
                .map(|library| library.name.as_str())
                .collect::<Vec<_>>(),
            vec!["Third", "First", "Renamed"]
        );
        assert!(reorder_libraries(&conn, &[first, first]).is_err());

        let (shared_movie, _) = ensure_movie(&conn, "SHR-001").unwrap();
        let (removed_movie, _) = ensure_movie(&conn, "DEL-001").unwrap();
        set_movie_cover(
            &conn,
            removed_movie,
            CoverKind::Landscape,
            Some("covers/del-001_landscape.jpg"),
        )
        .unwrap();
        conn.execute(
            "INSERT INTO files (movie_id, library_id, path) VALUES
                (?1, ?2, 'E:\\First\\SHR-001.mp4'),
                (?1, ?3, 'E:\\Third\\SHR-001.mp4'),
                (?4, ?3, 'E:\\Third\\DEL-001.mp4')",
            params![shared_movie, first, third, removed_movie],
        )
        .unwrap();

        let third_summary = delete_library(&conn, third).unwrap();
        assert_eq!(third_summary.files_deleted, 2);
        assert_eq!(third_summary.movies_deleted, 1);
        assert_eq!(
            third_summary.cover_paths,
            vec!["covers/del-001_landscape.jpg".to_string()]
        );
        let remaining = list_movies(&conn, None, None).unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, shared_movie);
        assert_eq!(remaining[0].file_count, 1);

        let first_summary = delete_library(&conn, first).unwrap();
        assert_eq!(first_summary.files_deleted, 1);
        assert_eq!(first_summary.movies_deleted, 1);
        assert!(list_movies(&conn, None, None).unwrap().is_empty());
        let remaining_libraries = list_libraries(&conn).unwrap();
        assert_eq!(remaining_libraries.len(), 1);
        assert_eq!(remaining_libraries[0].name, "Renamed");
    }

    #[test]
    fn searches_movies_by_code_and_title() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let (first, _) = ensure_movie(&conn, "ABC-123").unwrap();
        let (second, _) = ensure_movie(&conn, "DEF-456").unwrap();
        conn.execute(
            "UPDATE movies SET title = '海边的第七天' WHERE id = ?1",
            [second],
        )
        .unwrap();

        let by_code = list_movies(&conn, None, Some("abc")).unwrap();
        assert_eq!(by_code.len(), 1);
        assert_eq!(by_code[0].id, first);

        let by_title = list_movies(&conn, None, Some("第七天")).unwrap();
        assert_eq!(by_title.len(), 1);
        assert_eq!(by_title[0].id, second);

        // LIKE wildcards in the user input are data, not syntax.
        assert!(list_movies(&conn, None, Some("%")).unwrap().is_empty());
        assert!(list_movies(&conn, None, Some("_")).unwrap().is_empty());
        // Whitespace only means "no filter".
        assert_eq!(list_movies(&conn, None, Some("   ")).unwrap().len(), 2);
        assert_eq!(list_movies(&conn, None, None).unwrap().len(), 2);
    }

    #[test]
    fn keeps_a_file_with_its_movie_after_a_code_edit() {
        use crate::scanner::VideoCode;

        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let library_id = add_library(&conn, "Main", r"E:\Movies").unwrap();
        let scanned = |path: &str| ScannedFile {
            path: path.to_string(),
            file_name: "ABC-123.mp4".to_string(),
            size: 1,
            modified: None,
            code: Some(VideoCode {
                code: "ABC-123".to_string(),
                confidence: 1.0,
                part: None,
            }),
        };

        let first = import_scan(
            &conn,
            library_id,
            &[scanned(r"E:\Movies\ABC-123.mp4")],
            false,
        )
        .unwrap();
        assert_eq!(first.movies_created, 1);

        // The user fixes the code by hand, then the folder is scanned again.
        let movie_id = list_movies(&conn, None, None).unwrap()[0].id;
        update_movie_meta(
            &conn,
            movie_id,
            None,
            Some("ABC-999"),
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

        let second = import_scan(
            &conn,
            library_id,
            &[scanned(r"E:\Movies\ABC-123.mp4")],
            false,
        )
        .unwrap();
        assert_eq!(second.movies_created, 0, "no file-less duplicate movie");

        let movies = list_movies(&conn, None, None).unwrap();
        assert_eq!(movies.len(), 1);
        assert_eq!(movies[0].id, movie_id);
        assert_eq!(movies[0].code, "ABC-999", "the hand-edited code survives");
        assert_eq!(movies[0].file_count, 1, "the file stays with its movie");
    }

    #[test]
    fn prunes_only_files_that_are_missing_from_disk() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let library_id = add_library(&conn, "Main", r"E:\Movies").unwrap();

        let dir = std::env::temp_dir().join(format!("vaultra-prune-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let present = dir.join("ABC-123.mp4");
        let outside = dir.join("outside.mp4");
        fs::write(&present, b"video").unwrap();
        fs::write(&outside, b"video").unwrap();
        let present_text = present.to_string_lossy().to_string();
        let outside_text = outside.to_string_lossy().to_string();
        let gone_text = dir.join("gone.mp4").to_string_lossy().to_string();

        let (movie_id, _) = ensure_movie(&conn, "ABC-123").unwrap();
        conn.execute(
            "INSERT INTO files (movie_id, library_id, path, size) VALUES
                (?1, ?2, ?3, 1), (?1, ?2, ?4, 1), (?1, ?2, ?5, 1)",
            params![movie_id, library_id, present_text, outside_text, gone_text],
        )
        .unwrap();

        // The walk only knows about the present file. The hand-added file lives
        // outside that folder but still exists, so it must survive; only the
        // path whose file is gone is dropped.
        let seen = HashSet::from([present_text.clone()]);
        assert_eq!(prune_missing_files(&conn, library_id, &seen).unwrap(), 1);

        let mut statement = conn
            .prepare("SELECT path FROM files ORDER BY path")
            .unwrap();
        let remaining = statement
            .query_map([], |row| row.get::<_, String>(0))
            .unwrap()
            .collect::<Result<Vec<_>>>()
            .unwrap();
        assert_eq!(remaining.len(), 2);
        assert!(remaining.contains(&present_text));
        assert!(remaining.contains(&outside_text));
        assert!(!remaining.contains(&gone_text));

        // An empty walk (unplugged drive) prunes nothing.
        assert_eq!(
            prune_missing_files(&conn, library_id, &HashSet::new()).unwrap(),
            0
        );

        let _ = fs::remove_dir_all(&dir);
    }
}

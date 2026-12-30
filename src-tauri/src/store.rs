use rusqlite::{params, params_from_iter, Connection, OptionalExtension, Result};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use crate::scanner::ScannedFile;

type Db<T> = std::result::Result<T, String>;
fn db_err(err: rusqlite::Error) -> String {
    err.to_string()
}

fn path_index(path: &str) -> String {
    path.replace('\\', "/").to_lowercase()
}
fn relative_video(root: &str, path: &str) -> Option<String> {
    let root = root.replace('\\', "/");
    let path = path.replace('\\', "/");
    let prefix = root.trim_end_matches('/');
    let rest = path
        .split('/')
        .skip(prefix.split('/').count())
        .collect::<Vec<_>>()
        .join("/");
    if !path_key(&path).starts_with(path_key(&root))
        || rest.is_empty()
        || rest
            .split('/')
            .any(|p| matches!(p, "" | ".." | ".") || p.contains(':'))
        || !crate::scanner::is_video_path(Path::new(&rest))
    {
        return None;
    }
    Some(rest)
}
fn path_key(path: &str) -> PathBuf {
    PathBuf::from(path_index(path))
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
    pub primary_path: Option<String>,
    pub needs_scrape: bool,
    pub local_only: bool,
    pub release_date: Option<String>,
    pub category: Option<String>,
    pub director: Option<String>,
    pub missing_portrait: bool,
    pub missing_landscape: bool,
    pub duplicate_code: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MovieFile {
    pub id: i64,
    pub path: String,
    pub is_primary: bool,
    pub version_label: String,
    pub part: Option<u8>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MovieDetail {
    pub total_files: i64,
    pub local_only: bool,
    pub locked_fields: Vec<String>,
    pub source_url: Option<String>,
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
    pub source_url: &'a str,
    pub code: &'a str,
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
    #[serde(skip)]
    pub saved_covers: Vec<String>,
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

    pub(crate) fn column(&self) -> &'static str {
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

// The verification cookie never crosses IPC. Only the backend uses it to
// talk to its configured source.
fn serialize_verified<S: serde::Serializer>(value: &str, serializer: S) -> Result<S::Ok, S::Error> {
    serializer.serialize_bool(!value.trim().is_empty())
}

#[derive(Clone, PartialEq, Serialize)]
pub struct UiSettings {
    pub cover_mode: String,
    pub cover_columns_portrait: i64,
    pub cover_columns_landscape: i64,
    pub view_mode: String,
    pub sort_key: String,
    pub motion_mode: String,
    pub material_mode: String,
    pub ambient_color: bool,
    pub remember_sidebar: bool,
    pub sidebar_collapsed: bool,
    pub scrape_source: String,
    pub scrape_base_javbus: String,
    pub scrape_base_javdb: String,
    pub scrape_base_jav321: String,
    pub scrape_base_javlibrary: String,
    /// Cloudflare clearance cookie for JavLibrary, captured from the app's
    /// verification window. Empty until the user passes the check once.
    #[serde(
        rename = "scrape_verified_javlibrary",
        serialize_with = "serialize_verified"
    )]
    pub scrape_cookie_javlibrary: String,
    /// Unix seconds of the last successful capture, 0 when never verified.
    pub scrape_cookie_javlibrary_at: i64,
    pub scrape_proxy: String,
    pub scrape_cache_days: i64,
    pub scrape_delay_ms: i64,
    pub scrape_timeout_secs: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct ImportStats {
    pub matched: usize,
    pub unmatched: usize,
    pub movies_created: usize,
    pub files_inserted: usize,
    pub conflicts: usize,
    pub ignored: usize,
    pub identified_movies: usize,
}

pub(crate) fn unique_key() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    format!(
        "{}-{}-{}",
        now.as_nanos(),
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    )
}

#[cfg(test)]
thread_local! {
    static TEST_ROOT: std::cell::RefCell<Option<PathBuf>> = const { std::cell::RefCell::new(None) };
}
#[cfg(test)]
pub(crate) struct TestRoot(pub PathBuf);
#[cfg(test)]
impl TestRoot {
    pub fn create() -> Self {
        let root = std::env::temp_dir().join(format!("vaultra-{}", unique_key()));
        fs::create_dir_all(root.join("covers")).unwrap();
        TEST_ROOT.with(|slot| assert!(slot.replace(Some(root.clone())).is_none()));
        Self(root)
    }
}
#[cfg(test)]
impl Drop for TestRoot {
    fn drop(&mut self) {
        TEST_ROOT.with(|slot| slot.take());
        // No process-global environment override. Release only this test's
        // directory lease before removing its temporary files on Windows.
        if let Ok(mut active) = MIGRATED_DATA_DIR.lock() {
            if active.as_ref().is_some_and(|dir| dir.path == self.0) {
                active.take();
            }
        }
        let _ = fs::remove_dir_all(&self.0);
    }
}

pub fn app_data_dir() -> Db<PathBuf> {
    #[cfg(test)]
    if let Some(dir) = TEST_ROOT.with(|slot| slot.borrow().clone()) {
        return Ok(dir);
    }
    if let Some(custom) = std::env::var_os("VAULTRA_DATA_DIR").filter(|s| !s.is_empty()) {
        return std::path::absolute(custom).map_err(|e| e.to_string());
    }
    static DEFAULT: std::sync::OnceLock<Db<PathBuf>> = std::sync::OnceLock::new();
    DEFAULT
        .get_or_init(|| {
            let executable = std::env::current_exe().map_err(|error| error.to_string())?;
            let install_dir = executable
                .parent()
                .ok_or_else(|| "无法确定程序安装目录".to_string())?;
            Ok(install_dir.join("data"))
        })
        .clone()
}

pub fn database_path() -> std::result::Result<PathBuf, String> {
    Ok(app_data_dir()?.join("vaultra.db"))
}

/// Data directory whose schema was already migrated by this process.
///
/// Every command opens its own connection, and re-running the schema batch plus
/// the WAL switch for each of them is pure overhead once the first call
/// succeeded.
struct ActiveDirectory {
    path: PathBuf,
    _lease: fs::File,
}

static MIGRATED_DATA_DIR: Mutex<Option<ActiveDirectory>> = Mutex::new(None);

/// SQLite serializes writes to the database alone. A second process must not
/// restore a snapshot while another still holds old movie IDs and cover keys.
/// The OS releases this lease on process exit, including abnormal termination.
fn lock_directory(path: &Path) -> Db<fs::File> {
    let file = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(path.join("vaultra.lock"))
        .map_err(|e| format!("无法打开资料目录。{e}"))?;
    file.try_lock().map_err(|e| match e {
        fs::TryLockError::WouldBlock => {
            "另一个 Vaultra 窗口正在使用这个资料目录，请关闭它后重新读取。".to_string()
        }
        fs::TryLockError::Error(err) => format!("无法锁定资料目录。{err}"),
    })?;
    Ok(file)
}

// Exclusivity covers the DB plus lifecycle of its file-backed covers. Never
// block a UI thread on a long snapshot or let an old connection write after restore.
static ACCESS: std::sync::RwLock<()> = std::sync::RwLock::new(());
pub struct AppDb {
    conn: Connection,
    _guard: std::sync::RwLockReadGuard<'static, ()>,
}
impl std::ops::Deref for AppDb {
    type Target = Connection;
    fn deref(&self) -> &Connection {
        &self.conn
    }
}
pub fn open_app() -> Db<AppDb> {
    let guard = ACCESS
        .try_read()
        .map_err(|_| "正在备份或恢复，请稍后再试")?;
    Ok(AppDb {
        conn: connect()?,
        _guard: guard,
    })
}

pub fn exclusive<T>(work: impl FnOnce(&mut Connection, &Path) -> Db<T>) -> Db<T> {
    let _guard = ACCESS
        .try_write()
        .map_err(|_| "资料库正在使用，请稍后再试")?;
    work(&mut connect()?, &app_data_dir()?)
}

fn connect() -> Db<Connection> {
    let data_dir = app_data_dir()?;
    fs::create_dir_all(&data_dir).map_err(|error| error.to_string())?;
    let mut migrated = MIGRATED_DATA_DIR.lock().map_err(|_| "数据库初始化锁异常")?;
    let ready = migrated
        .as_ref()
        .is_some_and(|active| active.path == data_dir);
    let lease = if ready {
        None
    } else {
        Some(lock_directory(&data_dir)?)
    };
    let conn = Connection::open(database_path()?).map_err(db_err)?;
    if let Some(lease) = lease {
        migrate(&conn)?;
        *migrated = Some(ActiveDirectory {
            path: data_dir,
            _lease: lease,
        });
    } else {
        configure_connection(&conn).map_err(db_err)?;
    }
    Ok(conn)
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

mod schema;
pub use schema::migrate;
use schema::*;
pub mod backups;
pub mod jobs;
mod maintenance;
pub use maintenance::*;
mod libraries;
pub use libraries::*;
mod ingest;
pub use ingest::*;
mod catalog;
pub use catalog::*;
mod metadata;
pub use metadata::*;
mod settings;
pub use settings::*;
mod scrapes;
pub use scrapes::*;

#[cfg(test)]
mod tests;

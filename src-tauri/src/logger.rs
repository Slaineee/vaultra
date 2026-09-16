//! Minimal, dependency-free file logger for portable real-machine testing.
//!
//! Everything is appended to `<data dir>/logs/vaultra.log`. Only operational
//! facts are written (paths, statuses, counters, error text) - never scraped
//! titles, cast names, or file contents.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_LOG_BYTES: u64 = 4 * 1024 * 1024;

static LOG_FILE: Mutex<Option<PathBuf>> = Mutex::new(None);
static LOCAL_OFFSET: AtomicI64 = AtomicI64::new(0);

/// Point the logger at `<data_dir>/logs/vaultra.log` and return that path.
pub fn init(data_dir: &Path) -> Option<PathBuf> {
    let directory = data_dir.join("logs");
    fs::create_dir_all(&directory).ok()?;
    let path = directory.join("vaultra.log");
    rotate_if_needed(&path);
    LOCAL_OFFSET.store(local_offset_seconds(), Ordering::Relaxed);
    if let Ok(mut guard) = LOG_FILE.lock() {
        *guard = Some(path.clone());
    }
    Some(path)
}

pub fn log_path() -> Option<PathBuf> {
    LOG_FILE.lock().ok().and_then(|guard| guard.clone())
}

pub fn info(message: &str) {
    write("INFO", message);
}

pub fn warn(message: &str) {
    write("WARN", message);
}

pub fn error(message: &str) {
    write("ERROR", message);
}

fn write(level: &str, message: &str) {
    let line = format!("[{}] [{level}] {message}\n", timestamp());
    let Ok(guard) = LOG_FILE.lock() else {
        return;
    };
    let Some(path) = guard.as_ref() else {
        return;
    };
    // Rotation must also happen during a long-running session; doing it only
    // in `init` lets the log grow past its ceiling until the next restart.
    rotate_if_needed(path);
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = file.write_all(line.as_bytes());
    }
}

fn rotate_if_needed(path: &Path) {
    let Ok(metadata) = fs::metadata(path) else {
        return;
    };
    if metadata.len() < MAX_LOG_BYTES {
        return;
    }
    let previous = path.with_extension("log.1");
    let _ = fs::remove_file(&previous);
    let _ = fs::rename(path, previous);
}

/// `YYYY-MM-DD HH:MM:SS` in local time, without pulling in a date crate.
fn timestamp() -> String {
    let utc = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_secs() as i64)
        .unwrap_or(0);
    civil_from_unix(utc + LOCAL_OFFSET.load(Ordering::Relaxed))
}

/// Ask SQLite for the machine's UTC offset so log lines read in local time
/// without pulling in a date/time crate.
fn local_offset_seconds() -> i64 {
    rusqlite::Connection::open_in_memory()
        .and_then(|conn| {
            conn.query_row(
                // Local wall-clock parsed as UTC minus the real UTC epoch
                // gives the offset to add back (e.g. +28800 for UTC+8).
                "SELECT CAST(strftime('%s', datetime('now','localtime')) AS INTEGER)
                      - CAST(strftime('%s','now') AS INTEGER)",
                [],
                |row| row.get::<_, i64>(0),
            )
        })
        .unwrap_or(0)
}

fn civil_from_unix(seconds: i64) -> String {
    let days = seconds.div_euclid(86_400);
    let seconds_of_day = seconds.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    let hours = seconds_of_day / 3600;
    let minutes = (seconds_of_day % 3600) / 60;
    let secs = seconds_of_day % 60;
    format!("{year:04}-{month:02}-{day:02} {hours:02}:{minutes:02}:{secs:02}")
}

/// Howard Hinnant's `civil_from_days` (days since 1970-01-01).
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let day_of_era = (z - era * 146_097) as u64;
    let year_of_era =
        (day_of_era - day_of_era / 1460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era as i64 + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let mp = (5 * day_of_year + 2) / 153;
    let day = (day_of_year - (153 * mp + 2) / 5 + 1) as u32;
    let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if month <= 2 { year + 1 } else { year }, month, day)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_known_timestamps() {
        assert_eq!(civil_from_unix(0), "1970-01-01 00:00:00");
        assert_eq!(civil_from_unix(86_399), "1970-01-01 23:59:59");
        // Well-known anchors: 2000-01-01 and 2023-11-14T22:13:20Z.
        assert_eq!(civil_from_unix(946_684_800), "2000-01-01 00:00:00");
        assert_eq!(civil_from_unix(1_700_000_000), "2023-11-14 22:13:20");
    }

    #[test]
    fn writes_into_the_data_directory() {
        let dir = std::env::temp_dir().join(format!("vaultra-log-{}", std::process::id()));
        let path = init(&dir).unwrap();
        info("test line");
        let contents = fs::read_to_string(&path).unwrap();
        assert!(contents.contains("[INFO] test line"));
        assert!(!contents.contains("1970"));
        assert!(path.to_string_lossy().ends_with("logs\\vaultra.log"));
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn rotates_an_oversized_log_on_demand() {
        let dir = std::env::temp_dir().join(format!("vaultra-log-rotate-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("vaultra.log");
        let file = fs::File::create(&path).unwrap();
        file.set_len(MAX_LOG_BYTES).unwrap();
        drop(file);

        rotate_if_needed(&path);

        assert!(!path.exists());
        assert!(path.with_extension("log.1").exists());
        fs::remove_dir_all(&dir).ok();
    }
}

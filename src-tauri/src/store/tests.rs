use super::*;

/// Reproducible upper-bound check. No private database or real media required.
#[test]
fn two_thousand_movies_rescan_search_and_selection() {
    use std::time::Instant;
    let root = TestRoot::create();
    let db = Connection::open(root.0.join("vaultra.db")).unwrap();
    migrate(&db).unwrap();
    let library = add_library(&db, "测试", r"V:\Videos").unwrap();
    let matcher = crate::scanner::ScanRules::default().compile().unwrap();
    let files = (1..=2000)
        .map(|i| matcher.entry(Path::new(&format!(r"V:\Videos\SYN-{i:04}.mp4"))))
        .collect::<Vec<_>>();
    let start = Instant::now();
    let stats = import_scan(&db, library, &files).unwrap();
    assert_eq!(
        (stats.matched, stats.files_inserted, stats.movies_created),
        (2000, 2000, 2000)
    );
    let imported = start.elapsed();
    let start = Instant::now();
    let second = import_scan(&db, library, &files).unwrap();
    assert_eq!(
        (second.matched, second.files_inserted, second.unmatched),
        (2000, 0, 0)
    );
    let rescanned = start.elapsed();
    let start = Instant::now();
    let all = list_movies(&db, Some(library), None).unwrap();
    let listed = start.elapsed();
    assert_eq!(all.len(), 2000);
    let start = Instant::now();
    let results = list_movies(&db, Some(library), Some("syn-1987")).unwrap();
    let searched = start.elapsed();
    assert_eq!(results.len(), 1);
    assert_eq!(results[0].code, "SYN-1987");
    let ids = all.iter().map(|m| m.id).collect::<Vec<_>>();
    let batch = list_scrape_targets_by_ids(&db, &ids).unwrap();
    assert_eq!(batch.len(), 2000);
    assert!(batch.iter().zip(ids).all(|(item, id)| item.id == id));
    println!("2000 synthetic records: import={imported:?} rescan={rescanned:?} list={listed:?} search={searched:?}");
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
            code: Some(VideoCode {
                code: "ABC-123".to_string(),
                confidence: 0.85,
                part: None,
            }),
        },
        ScannedFile {
            path: r"E:\Movies\no_code.mp4".to_string(),
            file_name: "no_code.mp4".to_string(),
            code: None,
        },
    ];

    let stats = import_scan(&conn, library_id, &files).unwrap();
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
            code: Some(VideoCode {
                code: "ABC-123".to_string(),
                confidence: 0.85,
                part: Some(1),
            }),
        },
        ScannedFile {
            path: r"E:\Movies\ABC-123-CD2.mp4".to_string(),
            file_name: "ABC-123-CD2.mp4".to_string(),
            code: Some(VideoCode {
                code: "ABC-123".to_string(),
                confidence: 0.85,
                part: Some(2),
            }),
        },
    ];

    let stats = import_scan(&conn, library_id, &files).unwrap();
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
            code: Some(VideoCode {
                code: "ABC-123".to_string(),
                confidence: 0.85,
                part: None,
            }),
        },
        ScannedFile {
            path: r"E:\Movies\no_code.mp4".to_string(),
            file_name: "no_code.mp4".to_string(),
            code: None,
        },
    ];

    let mut events = Vec::new();
    import_scan_with_progress(&conn, library_id, &files, |current, total| {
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
fn baseline_drops_video_technical_columns() {
    let conn = Connection::open_in_memory().unwrap();
    migrate(&conn).unwrap();

    let version: i64 = conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .unwrap();
    assert_eq!(version, SCHEMA_VERSION);

    let files = table_columns(&conn, "files");
    for expected in ["id", "movie_id", "library_id", "path", "is_primary"] {
        assert!(
            files.iter().any(|column| column == expected),
            "files missing column {expected}"
        );
    }
    for removed in [
        "size", "mtime", "codec", "width", "height", "bitrate", "duration",
    ] {
        assert!(
            !files.iter().any(|column| column == removed),
            "files kept video column {removed}"
        );
    }

    let unmatched = table_columns(&conn, "unmatched_files");
    for expected in [
        "id",
        "library_id",
        "path",
        "file_name",
        "reason",
        "created_at",
    ] {
        assert!(
            unmatched.iter().any(|column| column == expected),
            "unmatched_files missing column {expected}"
        );
    }
    for removed in ["size", "mtime"] {
        assert!(
            !unmatched.iter().any(|column| column == removed),
            "unmatched_files kept column {removed}"
        );
    }
}

#[test]
fn rejects_a_pre_baseline_database_without_touching_it() {
    let conn = Connection::open_in_memory().unwrap();
    // A database from the older migration chain stored video technical
    // columns on `files`; it is a different baseline and is not migrated.
    conn.execute_batch(
        "CREATE TABLE files (
                 id INTEGER PRIMARY KEY,
                 path TEXT,
                 size INTEGER,
                 mtime TEXT,
                 width INTEGER,
                 height INTEGER
             );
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
    assert!(
        table_columns(&conn, "files")
            .iter()
            .any(|column| column == "size"),
        "the old files table must not be rebuilt"
    );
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
fn settings_forms_roll_back_on_error_and_invalidate_bound_credentials() {
    let conn = Connection::open_in_memory().unwrap();
    migrate(&conn).unwrap();
    save_scrape_cookie(&conn, "cf_clearance=synthetic").unwrap();
    let invalid = HashMap::from([
        (
            "scrape_proxy".to_string(),
            "http://127.0.0.1:8080".to_string(),
        ),
        ("scrape_timeout_secs".to_string(), "invalid".to_string()),
    ]);
    assert!(set_ui_settings(&conn, &invalid).is_err());
    let unchanged = get_ui_settings(&conn).unwrap();
    assert!(unchanged.scrape_proxy.is_empty());
    assert!(!unchanged.scrape_cookie_javlibrary.is_empty());
    let valid = HashMap::from([(
        "scrape_proxy".to_string(),
        "http://127.0.0.1:8080".to_string(),
    )]);
    assert!(set_ui_settings(&conn, &valid).unwrap());
    let changed = get_ui_settings(&conn).unwrap();
    assert_eq!(changed.scrape_proxy, "http://127.0.0.1:8080");
    assert!(changed.scrape_cookie_javlibrary.is_empty());
    assert_eq!(changed.scrape_cookie_javlibrary_at, 0);
}

#[test]
fn detects_an_incomplete_scrape_after_a_cover_disappears() {
    let conn = Connection::open_in_memory().unwrap();
    migrate(&conn).unwrap();

    // A "missing metadata" batch must also repair movies that were scraped
    // before but never got a title or both covers.
    let (complete, _) = ensure_movie(&conn, "AAA-001").unwrap();
    let root = TestRoot::create();
    let covers = root.0.join("covers");
    let portrait = covers.join("portrait.jpg");
    let landscape = covers.join("landscape.jpg");
    fs::write(&portrait, b"synthetic cover").unwrap();
    fs::write(&landscape, b"synthetic cover").unwrap();
    let (no_cover, _) = ensure_movie(&conn, "BBB-002").unwrap();
    ensure_movie(&conn, "CCC-003").unwrap();
    conn.execute(
        "UPDATE movies
                SET title = '标题', scraped_at = CURRENT_TIMESTAMP,
                    cover_landscape = ?2,
                    cover_portrait = ?3
              WHERE id = ?1",
        params![
            complete,
            landscape.to_string_lossy(),
            portrait.to_string_lossy()
        ],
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
    assert!(
        !list_movies(&conn, None, None)
            .unwrap()
            .iter()
            .find(|movie| movie.id == complete)
            .unwrap()
            .needs_scrape
    );
    fs::remove_file(&portrait).unwrap();
    let repairs = list_scrape_targets(&conn, None, true).unwrap();
    assert!(
        repairs.iter().any(|target| target.id == complete),
        "a lost cover must be repaired"
    );
    assert!(
        list_movies(&conn, None, None)
            .unwrap()
            .iter()
            .find(|movie| movie.id == complete)
            .unwrap()
            .needs_scrape
    );
}

#[test]
fn stores_and_validates_ui_settings() {
    let conn = Connection::open_in_memory().unwrap();
    migrate(&conn).unwrap();
    let defaults = get_ui_settings(&conn).unwrap();
    assert_eq!(defaults.cover_mode, "portrait");
    assert_eq!(defaults.cover_columns_portrait, 6);
    assert_eq!(defaults.cover_columns_landscape, 3);
    assert_eq!(defaults.view_mode, "grid");
    assert_eq!(defaults.sort_key, "added");
    assert_eq!(defaults.motion_mode, "system");
    assert_eq!(defaults.material_mode, "liquid");
    assert!(defaults.ambient_color && defaults.remember_sidebar && !defaults.sidebar_collapsed);
    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value) VALUES ('material_mode', 'frosted')",
        [],
    )
    .unwrap();
    assert_eq!(get_ui_settings(&conn).unwrap().material_mode, "solid");
    assert!(set_ui_setting(&conn, "material_mode", "frosted").is_err());
    set_ui_setting(&conn, "material_mode", "solid").unwrap();
    set_ui_setting(&conn, "ambient_color", "0").unwrap();
    set_ui_setting(&conn, "remember_sidebar", "0").unwrap();
    set_ui_setting(&conn, "sidebar_collapsed", "1").unwrap();
    let appearance = get_ui_settings(&conn).unwrap();
    assert_eq!(appearance.material_mode, "solid");
    assert!(
        !appearance.ambient_color && !appearance.remember_sidebar && appearance.sidebar_collapsed
    );
    assert!(set_ui_setting(&conn, "material_mode", "unknown").is_err());
    for key in ["ambient_color", "remember_sidebar", "sidebar_collapsed"] {
        assert!(set_ui_setting(&conn, key, "true").is_err());
    }
    conn.execute("UPDATE settings SET value='invalid' WHERE key IN ('ambient_color','material_mode','sidebar_collapsed','remember_sidebar')", []).unwrap();
    let fallback = get_ui_settings(&conn).unwrap();
    assert_eq!(fallback.material_mode, "liquid");
    assert!(fallback.ambient_color && fallback.remember_sidebar && !fallback.sidebar_collapsed);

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
    // Every selectable source must round-trip to the same Rust provider.
    for key in ["javbus", "javlibrary", "javdb", "jav321"] {
        set_ui_setting(&conn, "scrape_source", key).unwrap();
        let prefs = get_ui_settings(&conn).unwrap();
        assert_eq!(prefs.scrape_source, key);
        let source = crate::scraper::configured_source(&prefs.scrape_source);
        assert_eq!(source.id(), key);
        let settings = crate::scraper::pipeline::ScrapeSettings::from_conn(&conn).unwrap();
        assert_eq!(settings.base_for(source), source.default_base());
    }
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

    // Reused codes keep distinct movie identities. Empty codes are still rejected.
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
    .is_ok());
    assert_ne!(movie_id, other_id);
    assert_eq!(get_movie(&conn, other_id).unwrap().code, "ABC-124");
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

    let deleted = delete_selection(&conn, library_id, &[movie_id])
        .unwrap()
        .pop()
        .unwrap()
        .1;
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
    assert!(delete_selection(&conn, library_id, &[movie_id])
        .unwrap()
        .is_empty());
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
    assert_eq!(
        list_movies(&conn, Some(first), None).unwrap()[0]
            .primary_path
            .as_ref(),
        Some(&first_files[0].path)
    );
    assert_eq!(
        list_movies(&conn, Some(second), Some("SHR")).unwrap()[0]
            .primary_path
            .as_ref(),
        Some(&second_files[0].path)
    );
    assert!(list_movies(&conn, None, None).unwrap()[0]
        .primary_path
        .is_none());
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
    )
    .unwrap();
    insert_file(
        &conn,
        library_id,
        movie_id,
        &scanned("ABC-123-CD1.mp4", Some(1)),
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
        code: Some(VideoCode {
            code: "SHR-001".to_string(),
            confidence: 1.0,
            part,
        }),
    };

    insert_file(&conn, first, movie_id, &scanned(r"E:\First", Some(1))).unwrap();
    insert_file(&conn, second, movie_id, &scanned(r"F:\Second", Some(1))).unwrap();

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

    let removed_first = delete_selection(&conn, first, &[movie_id])
        .unwrap()
        .pop()
        .unwrap()
        .1;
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

    let removed_last = delete_selection(&conn, second, &[movie_id])
        .unwrap()
        .pop()
        .unwrap()
        .1;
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
        code: Some(VideoCode {
            code: "ABC-123".to_string(),
            confidence: 1.0,
            part: None,
        }),
    };

    let first = import_scan(&conn, library_id, &[scanned(r"E:\Movies\ABC-123.mp4")]).unwrap();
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

    let second = import_scan(&conn, library_id, &[scanned(r"E:\Movies\ABC-123.mp4")]).unwrap();
    assert_eq!(second.movies_created, 0, "no file-less duplicate movie");

    let movies = list_movies(&conn, None, None).unwrap();
    assert_eq!(movies.len(), 1);
    assert_eq!(movies[0].id, movie_id);
    assert_eq!(movies[0].code, "ABC-999", "the hand-edited code survives");
    assert_eq!(movies[0].file_count, 1, "the file stays with its movie");
}

#[test]
fn keeps_missing_and_external_files_linked_after_rescan() {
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
        "INSERT INTO files (movie_id, library_id, path) VALUES
                (?1, ?2, ?3), (?1, ?2, ?4), (?1, ?2, ?5)",
        params![movie_id, library_id, present_text, outside_text, gone_text],
    )
    .unwrap();

    import_scan(
        &conn,
        library_id,
        &[crate::scanner::scan_file(&present_text).unwrap()],
    )
    .unwrap();

    let mut statement = conn
        .prepare("SELECT path FROM files ORDER BY path")
        .unwrap();
    let remaining = statement
        .query_map([], |row| row.get::<_, String>(0))
        .unwrap()
        .collect::<Result<Vec<_>>>()
        .unwrap();
    assert_eq!(remaining.len(), 3);
    assert!(remaining.contains(&present_text));
    assert!(remaining.contains(&outside_text));
    assert!(remaining.contains(&gone_text));

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn verification_is_read_only_and_opaque_to_the_renderer() {
    let conn = Connection::open_in_memory().unwrap();
    migrate(&conn).unwrap();
    for verified in [false, true] {
        if verified {
            save_scrape_cookie(&conn, "cf_clearance=synthetic").unwrap();
        }
        let json = serde_json::to_value(get_ui_settings(&conn).unwrap()).unwrap();
        assert_eq!(json["scrape_verified_javlibrary"], verified);
        assert!(json.get("scrape_cookie_javlibrary").is_none());
        assert!(!json.to_string().contains("synthetic"));
    }
    for key in ["scrape_cookie_javlibrary", "scrape_cookie_javlibrary_at"] {
        let form = HashMap::from([(key.into(), "1".into())]);
        assert!(set_ui_settings(&conn, &form).is_err());
    }
    for invalid in [
        "file:///movie",
        "https://name:secret@example.org",
        "https://example.org?q=user",
        "https://example.org/#test",
    ] {
        assert!(set_ui_setting(&conn, "scrape_base_javdb", invalid).is_err());
    }
}

#[test]
fn a_failed_selection_rolls_back_all_movie_and_file_changes() {
    let db = Connection::open_in_memory().unwrap();
    migrate(&db).unwrap();
    let library = add_library(&db, "Test", "V:/Movies").unwrap();
    let matcher = crate::scanner::ScanRules::default().compile().unwrap();
    let files =
        ["V:/Movies/ALP-001.mp4", "V:/Movies/ALP-002.mp4"].map(|p| matcher.entry(Path::new(p)));
    import_scan(&db, library, &files).unwrap();
    let ids = list_movies(&db, Some(library), None)
        .unwrap()
        .into_iter()
        .map(|m| m.id)
        .collect::<Vec<_>>();
    assert_eq!(ids.len(), 2);
    db.execute_batch("CREATE TRIGGER fail_second_delete BEFORE DELETE ON movies WHEN OLD.code='ALP-001' BEGIN SELECT RAISE(ABORT, 'test failure');END;").unwrap();
    assert!(delete_selection(&db, library, &ids).is_err());
    assert_eq!(list_movies(&db, Some(library), None).unwrap().len(), 2);
    db.execute_batch("DROP TRIGGER fail_second_delete").unwrap();
    assert_eq!(delete_selection(&db, library, &ids).unwrap().len(), 2);
}

#[test]
fn one_process_per_data_directory_until_lease_is_released() {
    let root = TestRoot::create();
    let lease = lock_directory(&root.0).unwrap();
    assert!(lock_directory(&root.0).is_err());
    drop(lease);
    assert!(lock_directory(&root.0).is_ok());
}

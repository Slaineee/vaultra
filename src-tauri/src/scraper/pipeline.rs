//! Orchestration: cache → provider chain → cover download → persistence.

use std::fs;
use std::path::Path;

use reqwest::Client;

use super::http::{self, HttpConfig};
use super::{configured_source, javbus, javlibrary, ScrapeError, ScrapedMovie, Source};
use crate::{media, store};

#[derive(Debug, Clone)]
pub struct ScrapeSettings {
    pub source: String,
    pub base_javbus: String,
    pub base_javlibrary: String,
    /// Cloudflare clearance cookie for JavLibrary, harvested from the app's
    /// verification window (`cf_clearance=...`); empty until the user verifies.
    pub cookie_javlibrary: String,
    pub proxy: Option<String>,
    pub timeout_secs: u64,
    pub delay_ms: u64,
    pub cache_days: i64,
}

impl Default for ScrapeSettings {
    fn default() -> Self {
        Self {
            source: "javbus".to_string(),
            base_javbus: Source::Javbus.default_base().to_string(),
            base_javlibrary: Source::Javlibrary.default_base().to_string(),
            cookie_javlibrary: String::new(),
            proxy: None,
            timeout_secs: 20,
            delay_ms: 1200,
            cache_days: 7,
        }
    }
}

impl ScrapeSettings {
    pub fn from_conn(conn: &rusqlite::Connection) -> std::result::Result<Self, String> {
        let stored = store::get_ui_settings(conn)?;
        Ok(Self {
            source: stored.scrape_source,
            base_javbus: stored.scrape_base_javbus,
            base_javlibrary: stored.scrape_base_javlibrary,
            cookie_javlibrary: stored.scrape_cookie_javlibrary,
            proxy: Some(stored.scrape_proxy).filter(|value| !value.trim().is_empty()),
            timeout_secs: stored.scrape_timeout_secs.max(5) as u64,
            delay_ms: stored.scrape_delay_ms.max(0) as u64,
            cache_days: stored.scrape_cache_days.max(0),
        })
    }

    /// The stored JavLibrary cookie, or `None` when the user never verified.
    pub fn clearance(&self) -> Option<&str> {
        let value = self.cookie_javlibrary.trim();
        if value.is_empty() {
            None
        } else {
            Some(value)
        }
    }

    pub fn base_for(&self, source: Source) -> &str {
        match source {
            Source::Javbus => self.base_javbus.trim(),
            Source::Javlibrary => self.base_javlibrary.trim(),
        }
    }

    pub fn client(&self) -> std::result::Result<Client, String> {
        http::build_client(&HttpConfig {
            proxy: self.proxy.clone(),
            timeout_secs: self.timeout_secs,
        })
    }
}

#[derive(Debug, Clone)]
pub struct FetchedMetadata {
    pub movie: ScrapedMovie,
    pub from_cache: bool,
}

fn cache_lookup(code: &str, source: Source, max_age_days: i64) -> Option<ScrapedMovie> {
    if max_age_days <= 0 {
        return None;
    }
    let conn = store::open_app().ok()?;
    let payload = store::scrape_cache_get(&conn, code, source.id(), max_age_days).ok()??;
    serde_json::from_str::<ScrapedMovie>(&payload).ok()
}

fn cache_store(code: &str, source: Source, movie: &ScrapedMovie) {
    if let Ok(conn) = store::open_app() {
        if let Ok(json) = serde_json::to_string(movie) {
            let _ = store::scrape_cache_put(&conn, code, source.id(), &json);
        }
    }
}

/// Fetch from the configured source, honouring the cache.
///
/// Exactly one provider runs per attempt: the user picked it, so a failure is
/// surfaced instead of being hidden behind a silent fallback.
pub async fn fetch_metadata(
    client: &Client,
    settings: &ScrapeSettings,
    code: &str,
    use_cache: bool,
    chosen_url: Option<&str>,
) -> std::result::Result<FetchedMetadata, ScrapeError> {
    let source = configured_source(&settings.source);

    // A user-picked candidate is always fetched fresh: the cache is keyed by
    // code only and cannot tell two works with the same code apart.
    if chosen_url.is_none() && use_cache {
        if let Some(movie) = cache_lookup(code, source, settings.cache_days) {
            return Ok(FetchedMetadata {
                movie,
                from_cache: true,
            });
        }
    }

    let base = settings.base_for(source);
    let result = match source {
        Source::Javbus => match chosen_url {
            Some(url) => javbus::fetch_detail_url(client, base, code, url).await,
            None => javbus::fetch_movie(client, base, code).await,
        },
        Source::Javlibrary => match chosen_url {
            Some(url) => {
                javlibrary::fetch_detail_url(client, base, code, url, settings.clearance()).await
            }
            None => javlibrary::fetch_movie(client, base, code, settings.clearance()).await,
        },
    };

    match result {
        Ok(mut movie) => {
            movie.source = source.id().to_string();
            if chosen_url.is_none() {
                cache_store(code, source, &movie);
            }
            Ok(FetchedMetadata {
                movie,
                from_cache: false,
            })
        }
        Err(error) => {
            // A stored cookie that no longer works would keep every later
            // attempt "verified" in the UI, so drop it and ask again.
            if error.needs_verification && settings.clearance().is_some() {
                if let Ok(conn) = store::open_app() {
                    match store::clear_scrape_cookie(&conn) {
                        Ok(()) => crate::logger::warn(
                            "stored javlibrary clearance was rejected; cleared for re-verification",
                        ),
                        Err(clear_error) => crate::logger::warn(&format!(
                            "clearing the rejected javlibrary clearance failed: {clear_error}"
                        )),
                    }
                }
            }
            Err(ScrapeError {
                message: format!("{}：{}", source.label(), error.message),
                ..error
            })
        }
    }
}

/// Download one scraped cover into `data/covers` (never into the media folder).
pub async fn download_cover(
    client: &Client,
    movie: &ScrapedMovie,
    kind: store::CoverKind,
    url: &str,
) -> std::result::Result<String, String> {
    let referer = Some(movie.source_url.as_str()).filter(|value| !value.is_empty());
    let bytes = http::fetch_bytes(client, url, 12 * 1024 * 1024, referer).await?;

    // A source that answers with an HTML error page, or with anything else that
    // is not an image, must not end up on disk as a cover: the bytes are
    // validated before anything is written.
    if image::guess_format(&bytes).is_err() {
        return Err("下载的内容不是图片".to_string());
    }

    let covers_dir = store::app_data_dir()?.join("covers");
    fs::create_dir_all(&covers_dir).map_err(|error| error.to_string())?;

    let extension = Path::new(url)
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .filter(|value| matches!(value.as_str(), "jpg" | "jpeg" | "png" | "webp"))
        .unwrap_or_else(|| "jpg".to_string());
    let stem = format!(
        "{}_{}",
        crate::sanitize_file_stem(&movie.code),
        kind.suffix()
    );
    let path = covers_dir.join(format!("{stem}.{extension}"));
    fs::write(&path, &bytes).map_err(|error| format!("写入封面失败：{error}"))?;

    // A source that answers with an absurd image must not end up in the
    // library: the thumbnail is best effort, this check is not.
    if let Err(error) = media::check_cover_size(&path) {
        let _ = fs::remove_file(&path);
        return Err(error);
    }

    let path_text = path
        .to_str()
        .ok_or_else(|| "封面路径不是有效文本".to_string())?
        .to_string();

    // Thumbnails are best effort; the full-size cover still renders without one.
    if let Some(thumbs_dir) = covers_dir.join("thumbs").to_str() {
        let _ = media::write_thumbnail(&path_text, thumbs_dir, &stem, kind.thumb_width());
    }

    Ok(path_text)
}

/// Map a scraped record onto the storage layer.
pub fn persist(
    conn: &rusqlite::Connection,
    movie_id: i64,
    movie: &ScrapedMovie,
    cover_landscape: Option<&str>,
    cover_portrait: Option<&str>,
    force: bool,
) -> std::result::Result<store::ApplySummary, String> {
    let meta = store::ScrapedMeta {
        source: &movie.source,
        title: movie.title.as_deref(),
        release_date: movie.release_date.as_deref(),
        duration_secs: movie.duration_secs,
        director: movie.director.as_deref(),
        maker: movie.studio.as_deref(),
        studio: movie.label.as_deref().or(movie.studio.as_deref()),
        series: movie.series.as_deref(),
        genres: &movie.genres,
        actors: &movie.actors,
        cover_landscape,
        cover_portrait,
    };
    store::apply_scraped_metadata(conn, movie_id, &meta, force)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_bytes_that_are_not_an_image() {
        // The check that guards `download_cover`: a text payload (an HTML error
        // page, a login page) is rejected before it can be stored.
        assert!(image::guess_format(b"<!doctype html><html>nope</html>").is_err());
        assert!(image::guess_format(b"").is_err());
        // A 1x1 PNG is accepted.
        let png: &[u8] = &[
            0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48,
            0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00,
            0x00, 0x1F, 0x15, 0xC4, 0x89,
        ];
        assert!(image::guess_format(png).is_ok());
    }

    #[test]
    fn settings_default_to_javbus() {
        let settings = ScrapeSettings::default();
        assert_eq!(settings.source, "javbus");
        assert_eq!(settings.base_for(Source::Javbus), "https://www.javbus.com");
        assert_eq!(
            settings.base_for(Source::Javlibrary),
            "https://www.javlibrary.com"
        );
    }

    #[test]
    fn cache_round_trip_uses_the_configured_ttl() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        store::migrate(&conn).unwrap();
        let movie = ScrapedMovie {
            source: "javbus".to_string(),
            code: "TEST-001".to_string(),
            title: Some("示例标题".to_string()),
            ..ScrapedMovie::default()
        };
        store::scrape_cache_put(
            &conn,
            "TEST-001",
            "javbus",
            &serde_json::to_string(&movie).unwrap(),
        )
        .unwrap();

        let payload = store::scrape_cache_get(&conn, "TEST-001", "javbus", 7).unwrap();
        assert!(payload.is_some());
        let restored: ScrapedMovie = serde_json::from_str(&payload.unwrap()).unwrap();
        assert_eq!(restored.title.as_deref(), Some("示例标题"));

        // A zero-day window disables the cache.
        assert!(store::scrape_cache_get(&conn, "TEST-001", "javbus", 0)
            .unwrap()
            .is_none());
        // Unknown entries stay empty.
        assert!(store::scrape_cache_get(&conn, "NOPE-000", "javbus", 7)
            .unwrap()
            .is_none());
    }

    /// Live smoke test (ignored by default): `cargo test -- --ignored --nocapture`.
    /// Only counts and booleans are printed, never scraped content.
    #[test]
    #[ignore = "network: hits javbus.com"]
    fn live_javbus_fetch() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let client = http::build_client(&HttpConfig::default()).unwrap();
        let result = runtime.block_on(javbus::fetch_movie(
            &client,
            Source::Javbus.default_base(),
            "SSIS-455",
        ));
        let movie = match result {
            Ok(movie) => movie,
            Err(error) => {
                println!(
                    "javbus live error: not_found={} message={}",
                    error.not_found, error.message
                );
                panic!("javbus fetch failed");
            }
        };
        println!(
            "javbus live ok: title={} date={} duration={} genres={} actors={} cover={} portrait={} previews={}",
            movie.title.is_some(),
            movie.release_date.is_some(),
            movie.duration_secs.is_some(),
            movie.genres.len(),
            movie.actors.len(),
            movie.cover_url_landscape.is_some(),
            movie.cover_url_portrait.is_some(),
            movie.preview_urls.len(),
        );
        assert!(movie.title.is_some(), "title should parse");
        assert!(
            movie.cover_url_landscape.is_some(),
            "landscape cover should parse"
        );
        assert!(
            movie.cover_url_portrait.is_some(),
            "portrait thumbnail should parse"
        );
        assert!(!movie.genres.is_empty(), "genres should parse");
    }

    /// Live: ANX-001 exists several times on JavBus, so a scrape must hand the
    /// candidates back instead of silently picking the first hit.
    #[test]
    #[ignore = "network: hits javbus.com"]
    fn live_ambiguous_code_returns_candidates() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let client = http::build_client(&HttpConfig::default()).unwrap();
        let error = runtime
            .block_on(javbus::fetch_movie(
                &client,
                Source::Javbus.default_base(),
                "ANX-001",
            ))
            .expect_err("several works share this code");
        println!(
            "ambiguous code: candidates={} first_has_date={} first_has_thumb={}",
            error.candidates.len(),
            error.candidates[0].release_date.is_some(),
            error.candidates[0].thumb_url.is_some(),
        );
        assert!(error.candidates.len() >= 2, "expected several candidates");
        assert!(
            error
                .candidates
                .iter()
                .all(|hit| crate::scraper::codes_match(&hit.code, "ANX-001")),
            "candidates keep the requested code"
        );
    }

    /// javlibrary answers scripted requests with 403 from this machine; the
    /// test reports the failure class instead of asserting success.
    #[test]
    #[ignore = "network: hits javlibrary.com"]
    fn live_javlibrary_fetch() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let client = http::build_client(&HttpConfig::default()).unwrap();
        let result = runtime.block_on(javlibrary::fetch_movie(
            &client,
            Source::Javlibrary.default_base(),
            "SSIS-455",
            // No stored cookie: this run must report the Cloudflare challenge
            // class (the app's own verified cookie lives in its settings).
            None,
        ));
        match result {
            Ok(movie) => println!(
                "javlibrary live ok: title={} date={} genres={} actors={} cover={}",
                movie.title.is_some(),
                movie.release_date.is_some(),
                movie.genres.len(),
                movie.actors.len(),
                movie.cover_url_portrait.is_some(),
            ),
            Err(error) => println!(
                "javlibrary live unavailable: not_found={} message={}",
                error.not_found, error.message
            ),
        }
    }

    /// Full live chain: fetch → parse → cover download → database write,
    /// against a throwaway data directory.
    #[test]
    #[ignore = "network: hits javbus.com and writes to a temp data dir"]
    fn live_scrape_end_to_end() {
        let data_dir = std::env::temp_dir().join(format!("vaultra-scrape-{}", std::process::id()));
        std::fs::create_dir_all(&data_dir).unwrap();
        // Safe here: this ignored test runs alone.
        std::env::set_var("VAULTRA_DATA_DIR", &data_dir);

        let conn = store::open_app().unwrap();
        conn.execute(
            "INSERT INTO movies (code, title) VALUES ('SSIS-455', NULL)",
            [],
        )
        .unwrap();
        let target = store::list_scrape_targets(&conn, None, true)
            .unwrap()
            .into_iter()
            .find(|item| item.code == "SSIS-455")
            .expect("target should exist");

        let settings = ScrapeSettings {
            source: "javbus".to_string(),
            cache_days: 0,
            delay_ms: 0,
            ..ScrapeSettings::default()
        };
        let client = settings.client().unwrap();
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();

        let fetched = runtime
            .block_on(fetch_metadata(
                &client,
                &settings,
                &target.code,
                false,
                None,
            ))
            .expect("live fetch should succeed");
        let landscape_url = fetched
            .movie
            .cover_url_landscape
            .clone()
            .expect("provider should expose a landscape cover");
        let cover = runtime
            .block_on(download_cover(
                &client,
                &fetched.movie,
                store::CoverKind::Landscape,
                &landscape_url,
            ))
            .expect("cover download should succeed");
        let portrait_url = fetched
            .movie
            .cover_url_portrait
            .clone()
            .expect("javbus should expose the portrait thumbnail");
        let portrait = runtime
            .block_on(download_cover(
                &client,
                &fetched.movie,
                store::CoverKind::Portrait,
                &portrait_url,
            ))
            .expect("portrait download should succeed");
        assert!(
            portrait.contains("_portrait"),
            "portrait is stored in its own slot"
        );
        let summary = persist(
            &conn,
            target.id,
            &fetched.movie,
            Some(&cover),
            Some(&portrait),
            false,
        )
        .unwrap();

        let detail = store::get_movie(&conn, target.id).unwrap();
        println!(
            "live scrape applied: filled={} tags={} actors={} portrait_saved={} title={} date={} actors_row={}",
            summary.filled.len(),
            summary.tags,
            summary.actors,
            Path::new(&portrait).exists(),
            detail.title.is_some(),
            detail.release_date.is_some(),
            detail.actors.is_some(),
        );

        assert!(detail.title.is_some(), "title written");
        assert!(detail.release_date.is_some(), "release date written");
        assert!(detail.actors.is_some(), "actors written");
        assert!(!summary.filled.is_empty(), "summary records fills");
        let cover_path = detail.cover_landscape.expect("cover path stored");
        assert!(Path::new(&cover_path).exists(), "cover file exists on disk");
        let portrait_path = detail.cover_portrait.expect("portrait path stored");
        assert!(
            Path::new(&portrait_path).exists(),
            "derived portrait exists on disk"
        );
        assert!(detail.scraped_at.is_some(), "scraped_at stamped");
        assert!(detail.scrape_error.is_none(), "no error recorded");

        drop(conn);
        let _ = fs::remove_dir_all(&data_dir);
    }
}

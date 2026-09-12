//! Orchestration: cache → provider chain → cover download → persistence.

use std::fs;
use std::path::Path;
use std::time::Duration;

use reqwest::Client;

use super::http::{self, HttpConfig};
use super::{javbus, javlibrary, source_order, ScrapeError, ScrapedMovie, Source};
use crate::{media, store};

#[derive(Debug, Clone)]
pub struct ScrapeSettings {
    pub source: String,
    pub fallback: bool,
    pub base_javbus: String,
    pub base_javlibrary: String,
    pub proxy: Option<String>,
    pub timeout_secs: u64,
    pub delay_ms: u64,
    pub cache_days: i64,
}

impl Default for ScrapeSettings {
    fn default() -> Self {
        Self {
            source: "javbus".to_string(),
            fallback: true,
            base_javbus: Source::Javbus.default_base().to_string(),
            base_javlibrary: Source::Javlibrary.default_base().to_string(),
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
            fallback: stored.scrape_fallback,
            base_javbus: stored.scrape_base_javbus,
            base_javlibrary: stored.scrape_base_javlibrary,
            proxy: Some(stored.scrape_proxy).filter(|value| !value.trim().is_empty()),
            timeout_secs: stored.scrape_timeout_secs.max(5) as u64,
            delay_ms: stored.scrape_delay_ms.max(0) as u64,
            cache_days: stored.scrape_cache_days.max(0),
        })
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

    pub async fn pause(&self) {
        if self.delay_ms > 0 {
            tokio::time::sleep(Duration::from_millis(self.delay_ms)).await;
        }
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

/// Walk the configured sources in order, honouring the cache.
pub async fn fetch_metadata(
    client: &Client,
    settings: &ScrapeSettings,
    code: &str,
    use_cache: bool,
) -> std::result::Result<FetchedMetadata, ScrapeError> {
    let order = source_order(&settings.source, settings.fallback);
    let mut errors: Vec<String> = Vec::new();

    for (index, source) in order.iter().enumerate() {
        if index > 0 {
            settings.pause().await;
        }

        if use_cache {
            if let Some(movie) = cache_lookup(code, *source, settings.cache_days) {
                return Ok(FetchedMetadata {
                    movie,
                    from_cache: true,
                });
            }
        }

        let base = settings.base_for(*source);
        let result = match source {
            Source::Javbus => javbus::fetch_movie(client, base, code).await,
            Source::Javlibrary => javlibrary::fetch_movie(client, base, code).await,
        };

        match result {
            Ok(mut movie) => {
                movie.source = source.id().to_string();
                cache_store(code, *source, &movie);
                return Ok(FetchedMetadata {
                    movie,
                    from_cache: false,
                });
            }
            Err(error) => {
                errors.push(format!("{}：{}", source.label(), error.message));
            }
        }
    }

    let message = if errors.is_empty() {
        format!("没有可用的刮削来源")
    } else {
        errors.join("；")
    };
    // Every configured source answered without knowing the code.
    if order.len() > 1 {
        Err(ScrapeError::not_found(format!(
            "两个来源都没有找到 {code}（{message}）"
        )))
    } else {
        Err(ScrapeError::failed(message))
    }
}

/// Download the scraped cover into `data/covers` (never into the media folder).
pub async fn download_cover(
    client: &Client,
    movie: &ScrapedMovie,
) -> std::result::Result<Option<String>, String> {
    let Some(url) = movie
        .cover_url
        .as_deref()
        .filter(|value| !value.trim().is_empty())
    else {
        return Ok(None);
    };

    let referer = Some(movie.source_url.as_str()).filter(|value| !value.is_empty());
    let bytes = http::fetch_bytes(client, url, 12 * 1024 * 1024, referer).await?;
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
        store::CoverKind::Landscape.suffix()
    );
    let path = covers_dir.join(format!("{stem}.{extension}"));
    fs::write(&path, &bytes).map_err(|error| format!("写入封面失败：{error}"))?;

    let path_text = path
        .to_str()
        .ok_or_else(|| "封面路径不是有效文本".to_string())?
        .to_string();

    // Thumbnail is best effort: without ffmpeg the original cover still shows.
    if let Some(thumbs_dir) = covers_dir.join("thumbs").to_str() {
        let _ = media::extract_thumb_from_cover(
            &path_text,
            thumbs_dir,
            &stem,
            store::CoverKind::Landscape.thumb_width(),
        );
    }

    Ok(Some(path_text))
}

/// Map a scraped record onto the storage layer.
pub fn persist(
    conn: &rusqlite::Connection,
    movie_id: i64,
    movie: &ScrapedMovie,
    cover_path: Option<&str>,
    force: bool,
) -> std::result::Result<store::ApplySummary, String> {
    let meta = store::ScrapedMeta {
        source: &movie.source,
        code: &movie.code,
        title: movie.title.as_deref(),
        release_date: movie.release_date.as_deref(),
        duration_secs: movie.duration_secs,
        director: movie.director.as_deref(),
        studio: movie.studio.as_deref().or(movie.label.as_deref()),
        series: movie.series.as_deref(),
        genres: &movie.genres,
        actors: &movie.actors,
        cover_landscape: cover_path,
    };
    store::apply_scraped_metadata(conn, movie_id, &meta, force)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_default_to_javbus_with_fallback() {
        let settings = ScrapeSettings::default();
        assert_eq!(settings.source, "javbus");
        assert!(settings.fallback);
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
            "javbus live ok: title={} date={} duration={} genres={} actors={} cover={} previews={}",
            movie.title.is_some(),
            movie.release_date.is_some(),
            movie.duration_secs.is_some(),
            movie.genres.len(),
            movie.actors.len(),
            movie.cover_url.is_some(),
            movie.preview_urls.len(),
        );
        assert!(movie.title.is_some(), "title should parse");
        assert!(movie.cover_url.is_some(), "cover should parse");
        assert!(!movie.genres.is_empty(), "genres should parse");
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
        ));
        match result {
            Ok(movie) => println!(
                "javlibrary live ok: title={} date={} genres={} actors={} cover={}",
                movie.title.is_some(),
                movie.release_date.is_some(),
                movie.genres.len(),
                movie.actors.len(),
                movie.cover_url.is_some(),
            ),
            Err(error) => println!(
                "javlibrary live unavailable: not_found={} message_len={}",
                error.not_found,
                error.message.len()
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
            fallback: false,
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
            .block_on(fetch_metadata(&client, &settings, &target.code, false))
            .expect("live fetch should succeed");
        let cover = runtime
            .block_on(download_cover(&client, &fetched.movie))
            .expect("cover download should succeed");
        let summary = persist(&conn, target.id, &fetched.movie, cover.as_deref(), false).unwrap();

        let detail = store::get_movie(&conn, target.id).unwrap();
        println!(
            "live scrape applied: filled={} tags={} actors={} cover_saved={} title={} date={} actors_row={}",
            summary.filled.len(),
            summary.tags,
            summary.actors,
            cover.is_some(),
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
        assert!(detail.scraped_at.is_some(), "scraped_at stamped");
        assert!(detail.scrape_error.is_none(), "no error recorded");

        drop(conn);
        let _ = fs::remove_dir_all(&data_dir);
    }
}

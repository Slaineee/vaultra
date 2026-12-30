use super::*;

#[derive(Clone, serde::Serialize)]
struct ScrapeProgress {
    phase: String,
    current: usize,
    total: usize,
    code: String,
    message: String,
}

#[derive(serde::Serialize)]
pub(crate) struct ScrapeOutcome {
    movie_id: i64,
    source: String,
    title: Option<String>,
    cover_saved: bool,
    from_cache: bool,
    filled: Vec<String>,
    skipped: Vec<String>,
    tags: usize,
    actors: usize,
    warnings: Vec<String>,
    /// Non-empty when several works share the code: the user picks one.
    candidates: Vec<scraper::SearchHit>,
}

#[derive(Default, serde::Serialize)]
pub(crate) struct ScrapeBatchStats {
    total: usize,
    succeeded: usize,
    warnings: usize,
    failed: usize,
    stopped: bool,
    /// True when a source-level failure stopped the run after the first error.
    aborted: bool,
    errors: Vec<String>,
    /// True when a failure was a source asking for a browser check, so the UI
    /// can offer the verification window instead of just showing an error.
    needs_verification: bool,
}

/// Why a scrape failed, in a shape the frontend can act on.
#[derive(Debug, Clone, serde::Serialize)]
pub(crate) struct ScrapeFailure {
    blocked: bool,
    message: String,
    needs_verification: bool,
}

impl ScrapeFailure {
    fn plain(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            needs_verification: false,
            blocked: false,
        }
    }
}

impl From<String> for ScrapeFailure {
    fn from(message: String) -> Self {
        Self::plain(message)
    }
}

fn batch_preflight_failure(
    settings: &scraper::pipeline::ScrapeSettings,
    target_count: usize,
) -> Option<ScrapeFailure> {
    if target_count > 0
        && settings.source == scraper::Source::Javlibrary.id()
        && settings.clearance().is_none()
    {
        return Some(ScrapeFailure {
            message: "JavLibrary 尚未验证，请先完成人机验证后再批量刮削".to_string(),
            needs_verification: true,
            blocked: true,
        });
    }
    None
}

#[tauri::command]
pub(crate) async fn scrape_history(
    library_id: i64,
    before: Option<i64>,
) -> Result<Vec<store::jobs::Job>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = store::open_app()?;
        store::jobs::history(&conn, library_id, before)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn scrape_results(
    library_id: i64,
    task_id: i64,
) -> Result<Vec<store::jobs::JobItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = store::open_app()?;
        store::jobs::details(&conn, library_id, task_id)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Persist an outcome even if the command returns a candidate list or an error.
fn classify(result: &Result<ScrapeOutcome, ScrapeFailure>) -> (&'static str, String) {
    match result {
        Ok(value) if !value.candidates.is_empty() => (
            "ambiguous",
            if value.candidates.len() == 1 {
                "本地有同番号作品，请确认来源结果".into()
            } else {
                format!("有 {} 部同番号作品，请单独选择", value.candidates.len())
            },
        ),
        Ok(value) if !value.warnings.is_empty() => ("warning", value.warnings.join(" · ")),
        Ok(_) => ("success", String::new()),
        Err(err) if err.blocked || err.needs_verification => ("blocked", err.message.clone()),
        Err(err) => ("failed", err.message.clone()),
    }
}

struct JobRun(i64);
impl JobRun {
    fn record(&self, movie: i64, status: &str, message: &str) -> Result<(), ScrapeFailure> {
        let conn = store::open_app()?;
        store::jobs::record(&conn, self.0, movie, status, message)?;
        Ok(())
    }
    fn finish(mut self, status: &str, error: Option<&str>) -> Result<(), ScrapeFailure> {
        let conn = store::open_app()?;
        store::jobs::finish(&conn, self.0, status, error)?;
        self.0 = 0;
        Ok(())
    }
}
impl Drop for JobRun {
    fn drop(&mut self) {
        if self.0 != 0 {
            if let Ok(conn) = store::open_app() {
                let _ = store::jobs::finish(&conn, self.0, "interrupted", None);
            }
        }
    }
}

fn needs_choice(movie_id: i64, source: &str, candidates: Vec<scraper::SearchHit>) -> ScrapeOutcome {
    ScrapeOutcome {
        movie_id,
        source: source.into(),
        title: None,
        cover_saved: false,
        from_cache: false,
        filled: Vec::new(),
        skipped: Vec::new(),
        tags: 0,
        actors: 0,
        warnings: Vec::new(),
        candidates,
    }
}

/// A provider knowing only one work is insufficient when the local collection
/// contains two. Don't apply any fields or download art until the user confirms.
fn confirm_duplicate(movie_id: i64, movie: &scraper::ScrapedMovie) -> ScrapeOutcome {
    needs_choice(
        movie_id,
        &movie.source,
        vec![scraper::SearchHit {
            code: movie.code.clone(),
            url: movie.source_url.clone(),
            title: movie.title.clone(),
            release_date: movie.release_date.clone(),
            thumb_url: None,
        }],
    )
}

/// Fetch, download and persist metadata for a single movie.
async fn scrape_one(
    client: &reqwest::Client,
    settings: &scraper::pipeline::ScrapeSettings,
    movie_id: i64,
    code: &str,
    force: bool,
    candidate_url: Option<String>,
    batch: bool,
) -> Result<ScrapeOutcome, ScrapeFailure> {
    let mut warnings = Vec::new();

    let (candidate, duplicate) = {
        let conn = store::open_app()?;
        let movie = store::get_movie(&conn, movie_id)?;
        if movie.local_only || movie.code != code {
            return Err(ScrapeFailure::plain("影片已更改或仅在本地管理"));
        }
        let duplicate: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM movies WHERE code=?1 COLLATE NOCASE
                AND id<>?2 AND local_only=0)",
                rusqlite::params![code, movie_id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        let source = scraper::configured_source(&settings.source);
        // In a batch, keep the user's prior choice. A fresh single scrape
        // always offers the user another chance to disambiguate the code.
        let previous = movie.source_url.filter(|url| {
            batch
                && movie.source.as_ref() == Some(&settings.source)
                && scraper::site_url(settings.base_for(source), url).is_some()
        });
        (candidate_url.or(previous), duplicate)
    };
    let fetch = || {
        scraper::pipeline::fetch_metadata(
            client,
            settings,
            code,
            !force && !duplicate,
            candidate.as_deref(),
        )
    };
    let mut response = fetch().await;
    // Retry a transient transport or server error once. An access restriction,
    // multiple matches or a missing record requires different user action.
    if response.as_ref().is_err_and(|e| e.transient)
        && !wait_or_cancel(settings.delay_ms.max(1000)).await
    {
        logger::info(&format!("scrape transient retry movie={movie_id}"));
        response = fetch().await;
    }
    let fetched = match response {
        Ok(fetched) => fetched,
        Err(error) if !error.candidates.is_empty() => {
            // Several works share the code: hand the list to the UI instead
            // of guessing (and without recording a failure).
            logger::info(&format!(
                "scrape needs a choice movie={movie_id} code={code} candidates={}",
                error.candidates.len()
            ));
            return Ok(needs_choice(movie_id, &settings.source, error.candidates));
        }
        Err(error) => {
            logger::warn(&format!(
                "scrape failed movie={movie_id} code={code} not_found={} needs_verification={} error={}",
                error.not_found, error.needs_verification, error.message
            ));
            if let Ok(conn) = store::open_app() {
                if store::get_movie(&conn, movie_id).is_ok_and(|m| m.code == code && !m.local_only)
                {
                    let _ = store::mark_scrape_failure(&conn, movie_id, &error.message);
                }
            }
            return Err(ScrapeFailure {
                message: error.message,
                needs_verification: error.needs_verification,
                blocked: error.blocked || error.needs_verification,
            });
        }
    };

    if duplicate && candidate.is_none() {
        return Ok(confirm_duplicate(movie_id, &fetched.movie));
    }

    logger::info(&format!(
        "scrape fetched movie={movie_id} code={code} source={} cache={}",
        fetched.movie.source, fetched.from_cache
    ));

    // Covers are best effort: a failed download must not sink the whole scrape.
    // Both slots are filled with what the source actually publishes; a source
    // without a portrait jacket leaves that slot empty.
    let (previous, missing) = {
        let conn = store::open_app().map_err(ScrapeFailure::plain)?;
        let movie = store::get_movie(&conn, movie_id)?;

        let wants = |kind: store::CoverKind, value: &Option<String>| {
            !movie.locked_fields.iter().any(|f| f == kind.column())
                && (force || cover_slot_needs_download(value))
        };
        (
            (
                stored_cover_path(&movie.cover_landscape),
                stored_cover_path(&movie.cover_portrait),
            ),
            (
                wants(store::CoverKind::Landscape, &movie.cover_landscape),
                wants(store::CoverKind::Portrait, &movie.cover_portrait),
            ),
        )
    };
    let mut landscape = None;
    let mut portrait = None;

    if missing.0 {
        if let Some(url) = fetched.movie.cover_url_landscape.clone() {
            match scraper::pipeline::download_cover(
                client,
                &fetched.movie,
                movie_id,
                store::CoverKind::Landscape,
                &url,
            )
            .await
            {
                Ok(path) => landscape = Some(path),
                Err(error) => {
                    logger::warn(&format!("landscape cover failed code={code}: {error}"));
                    warnings.push(format!("横版封面下载失败：{error}"));
                }
            }
        }
    }
    if missing.1 {
        if let Some(url) = fetched.movie.cover_url_portrait.clone() {
            match scraper::pipeline::download_cover(
                client,
                &fetched.movie,
                movie_id,
                store::CoverKind::Portrait,
                &url,
            )
            .await
            {
                Ok(path) => portrait = Some(path),
                Err(error) => {
                    logger::warn(&format!("portrait cover failed code={code}: {error}"));
                    warnings.push(format!("竖版封面下载失败：{error}"));
                }
            }
        }
    }
    let mut cover_saved = false;
    let (summary, source) = {
        let conn = store::open_app()?;
        let summary = scraper::pipeline::persist(
            &conn,
            movie_id,
            &fetched.movie,
            candidate.as_deref(),
            landscape.as_ref().map(artwork::Staged::key),
            portrait.as_ref().map(artwork::Staged::key),
            force,
        )?;
        for (old, new) in [(previous.0, landscape), (previous.1, portrait)] {
            if let Some(file) = new {
                if summary.saved_covers.iter().any(|key| key == file.key()) {
                    let replaced =
                        replaced_cover_file(old.as_deref(), Some(file.key())).map(str::to_owned);
                    file.publish();
                    cover_saved = true;
                    if let Some(old) = replaced {
                        remove_cover_files(&conn, &old);
                    }
                }
            }
        }
        logger::info(&format!(
            "scrape applied movie={movie_id} code={code} source={} force={force} filled={:?} skipped={:?} tags={} actors={} covers={}",
            fetched.movie.source,
            summary.filled,
            summary.skipped,
            summary.tags,
            summary.actors,
            summary.saved_covers.len()
        ));
        (summary, fetched.movie.source.clone())
    };

    Ok(ScrapeOutcome {
        movie_id,
        source,
        title: fetched.movie.title.clone(),
        cover_saved,
        from_cache: fetched.from_cache,
        filled: summary.filled,
        skipped: summary.skipped,
        tags: summary.tags,
        actors: summary.actors,
        warnings,
        candidates: Vec::new(),
    })
}

#[tauri::command]
pub(crate) async fn scrape_movie(
    library_id: i64,
    movie_id: i64,
    force: bool,
    candidate_url: Option<String>,
) -> Result<ScrapeOutcome, ScrapeFailure> {
    let _run = ScrapeRunGuard::acquire()?;
    let (settings, code, job) = {
        let conn = store::open_app()?;
        let settings = scraper::pipeline::ScrapeSettings::from_conn(&conn)?;
        let targets = store::list_scrape_targets_by_ids(&conn, &[movie_id])?;
        let target = targets
            .first()
            .ok_or("请先为本地影片填写可刮削的番号".to_owned())?;
        let job = JobRun(store::jobs::start(
            &conn,
            library_id,
            &settings.source,
            force,
            &targets,
        )?);
        (settings, target.code.clone(), job)
    };
    logger::info(&format!("scrape requested movie={movie_id} code={code} force={force} source={} proxy={} candidate={}",
        settings.source,settings.proxy.is_some(),candidate_url.is_some()));
    let outcome = match settings.client() {
        Ok(client) => {
            scrape_one(
                &client,
                &settings,
                movie_id,
                &code,
                force,
                candidate_url,
                false,
            )
            .await
        }
        Err(err) => Err(ScrapeFailure::plain(err)),
    };
    let (status, message) = classify(&outcome);
    job.record(movie_id, status, &message)?;
    job.finish(
        if status == "blocked" {
            "aborted"
        } else {
            "completed"
        },
        None,
    )?;
    outcome
}

#[tauri::command]
pub(crate) async fn scrape_library(
    app: tauri::AppHandle,
    library_id: i64,
    only_missing: bool,
    force: bool,
) -> Result<ScrapeBatchStats, ScrapeFailure> {
    let _run = ScrapeRunGuard::acquire()?;
    let targets = {
        let conn = store::open_app()?;
        store::list_scrape_targets(&conn, Some(library_id), only_missing)?
    };
    run_scrape_batch(&app, library_id, &targets, force).await
}

#[tauri::command]
pub(crate) async fn scrape_movies(
    app: tauri::AppHandle,
    library_id: i64,
    movie_ids: Vec<i64>,
    force: bool,
) -> Result<ScrapeBatchStats, ScrapeFailure> {
    let _run = ScrapeRunGuard::acquire()?;
    let targets = {
        let conn = store::open_app()?;
        store::list_scrape_targets_by_ids(&conn, &movie_ids)?
    };
    run_scrape_batch(&app, library_id, &targets, force).await
}

/// Set while a batch runs; cancel_scrape_batch flips it to stop the run.
static SCRAPE_CANCEL: AtomicBool = AtomicBool::new(false);

/// One scrape at a time, including single-movie scrapes.
///
/// The cancel flag is intentionally global for the one permitted run. Without
/// this guard a second run could reset that flag, stop the wrong batch, or
/// concurrently replace the same cover and metadata.
static SCRAPE_RUN_ACTIVE: AtomicBool = AtomicBool::new(false);

pub(crate) struct ScrapeRunGuard;

impl ScrapeRunGuard {
    pub(crate) fn acquire() -> Result<Self, ScrapeFailure> {
        SCRAPE_RUN_ACTIVE
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .map(|_| {
                SCRAPE_CANCEL.store(false, Ordering::SeqCst);
                Self
            })
            .map_err(|_| {
                logger::warn("overlapping scrape request rejected");
                ScrapeFailure::plain("已有刮削任务正在运行，请等待完成后再试")
            })
    }
}

impl Drop for ScrapeRunGuard {
    fn drop(&mut self) {
        SCRAPE_RUN_ACTIVE.store(false, Ordering::SeqCst);
    }
}

/// Ask the running batch to stop after the movie it is working on.
///
/// A batch can target thousands of movies and is not bound to a single window,
/// so without this the only way out of a long run was to kill the app.
#[tauri::command]
pub(crate) fn cancel_scrape_batch() {
    SCRAPE_CANCEL.store(true, Ordering::SeqCst);
}

/// Wait out the politeness delay, unless a cancel request arrives first.
///
/// Returns true when the batch should stop. The wait is sliced so a stop request
/// does not have to sit through a multi-second delay.
async fn wait_or_cancel(delay_ms: u64) -> bool {
    let mut remaining = delay_ms;
    while remaining > 0 {
        if SCRAPE_CANCEL.load(Ordering::SeqCst) {
            return true;
        }
        let step = remaining.min(200);
        tokio::time::sleep(std::time::Duration::from_millis(step)).await;
        remaining -= step;
    }
    SCRAPE_CANCEL.load(Ordering::SeqCst)
}

/// Scrape a list of movies, reporting progress and collecting errors.
///
/// Shared by the library-wide batch and the "scrape the selected movies"
/// action: both need identical pausing, progress events and error handling.
async fn run_scrape_batch(
    app: &tauri::AppHandle,
    library_id: i64,
    targets: &[store::ScrapeTarget],
    force: bool,
) -> Result<ScrapeBatchStats, ScrapeFailure> {
    let total = targets.len();
    let mut stats = ScrapeBatchStats {
        total,
        ..Default::default()
    };
    if total == 0 {
        return Ok(stats);
    }
    let (settings, job) = {
        let conn = store::open_app()?;
        let settings = scraper::pipeline::ScrapeSettings::from_conn(&conn)?;
        let job = JobRun(store::jobs::start(
            &conn,
            library_id,
            &settings.source,
            force,
            targets,
        )?);
        (settings, job)
    };
    if let Some(failure) = batch_preflight_failure(&settings, total) {
        logger::warn("javlibrary batch blocked before the first request");
        job.finish("aborted", Some(&failure.message))?;
        return Err(failure);
    }
    let client = match settings.client() {
        Ok(client) => client,
        Err(error) => {
            job.finish("aborted", Some(&error))?;
            return Err(error.into());
        }
    };
    logger::info(&format!(
        "scrape batch start library={library_id} source={} total={total} force={force}",
        settings.source
    ));
    let progress = |phase: &str, current: usize, code: &str, message: &str| {
        let _ = app.emit(
            "scrape-progress",
            ScrapeProgress {
                phase: phase.into(),
                current,
                total,
                code: code.into(),
                message: message.into(),
            },
        );
    };
    for (index, target) in targets.iter().enumerate() {
        if wait_or_cancel(if index == 0 { 0 } else { settings.delay_ms }).await {
            stats.stopped = true;
            break;
        }
        progress("fetching", index, &target.code, "");
        let outcome = scrape_one(
            &client,
            &settings,
            target.id,
            &target.code,
            force,
            None,
            true,
        )
        .await;
        let (status, message) = classify(&outcome);
        job.record(target.id, status, &message)?;
        if matches!(status, "success" | "warning") {
            stats.succeeded += 1;
            stats.warnings += usize::from(status == "warning");
            progress("applied", index + 1, &target.code, &message);
        } else {
            stats.failed += 1;
            // Keep the command result light. The full list is in task_items.
            if stats.errors.len() < 8 || status == "blocked" {
                stats.errors.push(format!("{}：{message}", target.code));
            }
            progress("failed", index + 1, &target.code, &message);
            if status == "blocked" {
                stats.aborted = true;
                stats.needs_verification = outcome.is_err_and(|e| e.needs_verification);
                break;
            }
        }
    }
    let (status, phase) = if stats.stopped {
        ("stopped", "stopped")
    } else if stats.aborted {
        ("aborted", "aborted")
    } else {
        ("completed", "finished")
    };
    job.finish(status, None)?;
    progress(phase, stats.succeeded + stats.failed, "", "");
    logger::info(&format!(
        "scrape batch {status} total={total} succeeded={} failed={} warnings={}",
        stats.succeeded, stats.failed, stats.warnings
    ));
    Ok(stats)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_overlapping_scrapes_and_releases_on_drop() {
        let first = ScrapeRunGuard::acquire().unwrap();
        let second = match ScrapeRunGuard::acquire() {
            Ok(_) => panic!("second run must be rejected"),
            Err(error) => error,
        };
        assert!(second.message.contains("已有刮削任务"));

        drop(first);
        assert!(ScrapeRunGuard::acquire().is_ok());
    }

    #[test]
    fn blocks_unverified_javlibrary_batches_before_the_first_request() {
        let unverified = scraper::pipeline::ScrapeSettings {
            source: "javlibrary".to_string(),
            cookie_javlibrary: String::new(),
            ..scraper::pipeline::ScrapeSettings::default()
        };
        let failure = batch_preflight_failure(&unverified, 12).expect("preflight should fail");
        assert!(failure.needs_verification);

        let verified = scraper::pipeline::ScrapeSettings {
            cookie_javlibrary: "cf_clearance=token".to_string(),
            ..unverified.clone()
        };
        assert!(batch_preflight_failure(&verified, 12).is_none());

        let javbus = scraper::pipeline::ScrapeSettings::default();
        assert!(batch_preflight_failure(&javbus, 12).is_none());
        // Empty target lists do not need a verification prompt.
        assert!(batch_preflight_failure(&unverified, 0).is_none());
    }

    #[test]
    fn a_single_source_hit_still_needs_confirmation_for_local_duplicates() {
        let movie = scraper::ScrapedMovie {
            code: "AA-001".into(),
            source: "javdb".into(),
            source_url: "https://example.invalid/v/one".into(),
            title: Some("Synthetic".into()),
            ..Default::default()
        };
        let outcome = confirm_duplicate(7, &movie);
        assert_eq!(outcome.candidates[0].url, movie.source_url);
        assert!(outcome.filled.is_empty() && !outcome.cover_saved);
        assert_eq!(classify(&Ok(outcome)).0, "ambiguous");
    }

    #[test]
    fn only_an_access_failure_aborts_a_batch() {
        assert_eq!(classify(&Err(ScrapeFailure::plain("没有结果"))).0, "failed");
        let blocked = ScrapeFailure {
            blocked: true,
            ..ScrapeFailure::plain("来源拒绝访问")
        };
        assert_eq!(classify(&Err(blocked)).0, "blocked");
    }
}

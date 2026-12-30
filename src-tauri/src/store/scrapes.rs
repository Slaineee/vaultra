use super::*;

/// Shared by the batch selector and list summaries, so the menu count matches
/// the actual repair targets even when a stored cover file disappeared.
pub(super) fn needs_scrape(
    scraped_at: Option<&str>,
    scrape_error: Option<&str>,
    title: Option<&str>,
    missing_portrait: bool,
    missing_landscape: bool,
) -> bool {
    scraped_at.is_none()
        || scrape_error.is_some()
        || title.is_none_or(|value| value.trim().is_empty())
        || missing_portrait
        || missing_landscape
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

/// Exclude local-only records. A missing-data batch includes movies that were
/// never scraped, failed on the last attempt, or lack a title or either cover.
pub fn list_scrape_targets(
    conn: &Connection,
    library_id: Option<i64>,
    only_missing: bool,
) -> std::result::Result<Vec<ScrapeTarget>, String> {
    let mut statement = conn
        .prepare(
            "SELECT m.id, m.code, m.scraped_at, m.scrape_error,
                    m.title, m.cover_portrait, m.cover_landscape
               FROM movies m
              WHERE m.local_only=0 AND (?1 IS NULL OR EXISTS (
                        SELECT 1 FROM files f
                         WHERE f.movie_id = m.id AND f.library_id = ?1))
              ORDER BY m.created_at DESC, m.id DESC",
        )
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([library_id], |row| {
            let target = ScrapeTarget {
                id: row.get(0)?,
                code: row.get(1)?,
                scraped_at: row.get(2)?,
                scrape_error: row.get(3)?,
            };
            let title: Option<String> = row.get(4)?;
            let portrait: Option<String> = row.get(5)?;
            let landscape: Option<String> = row.get(6)?;
            let missing = !only_missing
                || needs_scrape(
                    target.scraped_at.as_deref(),
                    target.scrape_error.as_deref(),
                    title.as_deref(),
                    portrait
                        .as_deref()
                        .is_none_or(|p| !crate::artwork::exists(p)),
                    landscape
                        .as_deref()
                        .is_none_or(|p| !crate::artwork::exists(p)),
                );
            Ok((target, missing))
        })
        .map_err(|error| error.to_string())?;
    let mut targets = Vec::new();
    for row in rows {
        let (target, missing) = row.map_err(|error| error.to_string())?;
        if missing {
            targets.push(target);
        }
    }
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
            "SELECT id, code, scraped_at, scrape_error FROM movies WHERE local_only=0 AND id IN ({placeholders})"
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

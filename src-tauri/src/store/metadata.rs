use super::*;

const LOCKABLE: &[&str] = &[
    "title",
    "actors",
    "director",
    "maker",
    "studio",
    "series",
    "category",
    "release_date",
    "duration",
    "cover_portrait",
    "cover_landscape",
];

pub fn set_locks(conn: &Connection, id: i64, fields: &[String]) -> std::result::Result<(), String> {
    if fields.len() > LOCKABLE.len() || fields.iter().any(|f| !LOCKABLE.contains(&f.as_str())) {
        return Err("无效的保护字段".into());
    }
    let serialized = serde_json::to_string(fields).map_err(|e| e.to_string())?;
    let changed = conn
        .execute(
            "UPDATE movies SET locked_fields=?2 WHERE id=?1",
            params![id, serialized],
        )
        .map_err(|e| e.to_string())?;
    if changed == 0 {
        return Err("影片已不存在".into());
    }
    Ok(())
}

pub fn write_manual_cover(
    conn: &Connection,
    id: i64,
    kind: CoverKind,
    key: Option<&str>,
) -> std::result::Result<Option<String>, String> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let old = get_movie(&tx, id)?;
    let mut locks = old.locked_fields;
    locks.retain(|f| f != kind.column());
    if key.is_some() {
        locks.push(kind.column().into());
    }
    set_movie_cover(&tx, id, kind, key)?;
    set_locks(&tx, id, &locks)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(match kind {
        CoverKind::Portrait => old.cover_portrait,
        CoverKind::Landscape => old.cover_landscape,
    })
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

    let old = get_movie(&tx, movie_id)?;
    if let Some(raw_code) = code {
        let next_code = raw_code.trim();
        if next_code.is_empty() {
            return Err("番号不能为空".to_string());
        }
        if next_code != old.code {
            if next_code.chars().count() > 128 {
                return Err("番号不能超过 128 个字符".into());
            }
            tx.execute(
                "UPDATE movies SET code=?2, local_only=0, source_url=NULL, source=NULL,
                 scraped_at=NULL, scrape_error=NULL WHERE id=?1",
                params![movie_id, next_code],
            )
            .map_err(db_err)?;
        }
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
    let edited = get_movie(&tx, movie_id)?;
    let mut fields = old.locked_fields;
    for (key, changed, filled) in [
        ("title", edited.title != old.title, edited.title.is_some()),
        (
            "actors",
            edited.actors != old.actors,
            edited.actors.is_some(),
        ),
        (
            "director",
            edited.director != old.director,
            edited.director.is_some(),
        ),
        ("maker", edited.maker != old.maker, edited.maker.is_some()),
        (
            "studio",
            edited.studio != old.studio,
            edited.studio.is_some(),
        ),
        (
            "series",
            edited.series != old.series,
            edited.series.is_some(),
        ),
        (
            "category",
            edited.category != old.category,
            edited.category.is_some(),
        ),
        (
            "release_date",
            edited.release_date != old.release_date,
            edited.release_date.is_some(),
        ),
        (
            "duration",
            edited.duration != old.duration,
            edited.duration.is_some(),
        ),
    ] {
        if changed {
            fields.retain(|v| v != key);
            if filled {
                fields.push(key.into());
            }
        }
    }
    set_locks(&tx, movie_id, &fields)?;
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

pub(super) fn upsert_named(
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

pub(super) fn set_movie_category(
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
pub(super) fn set_movie_actors(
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
/// re-scrape. `force` overwrites only unlocked fields.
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
    let current = get_movie(&tx, movie_id)?;
    if current.local_only
        || (!meta.code.is_empty() && !current.code.eq_ignore_ascii_case(meta.code))
    {
        return Err("影片番号已更改，请重新刮削".into());
    }
    let unlocked = |name: &str| !current.locked_fields.iter().any(|field| field == name);
    let mut summary = ApplySummary::default();
    summary
        .skipped
        .extend(current.locked_fields.iter().map(|v| format!("{v} 已保护")));

    // The code is the user's identity for the file: never rewrite it here.
    fill_text_column(
        &tx,
        movie_id,
        "title",
        meta.title.filter(|_| unlocked("title")),
        force,
        "标题",
        &mut summary,
    )?;
    fill_text_column(
        &tx,
        movie_id,
        "release_date",
        meta.release_date.filter(|_| unlocked("release_date")),
        force,
        "发行日期",
        &mut summary,
    )?;
    fill_text_column(
        &tx,
        movie_id,
        "director",
        meta.director.filter(|_| unlocked("director")),
        force,
        "导演",
        &mut summary,
    )?;
    fill_text_column(
        &tx,
        movie_id,
        "maker",
        meta.maker.filter(|_| unlocked("maker")),
        force,
        "制作商",
        &mut summary,
    )?;
    fill_number_column(
        &tx,
        movie_id,
        "duration",
        meta.duration_secs.filter(|_| unlocked("duration")),
        force,
        "时长",
        &mut summary,
    )?;
    fill_named_fk(
        &tx,
        movie_id,
        "studio_id",
        "studios",
        meta.studio.filter(|_| unlocked("studio")),
        force,
        "发行商",
        &mut summary,
    )?;
    fill_named_fk(
        &tx,
        movie_id,
        "series_id",
        "series",
        meta.series.filter(|_| unlocked("series")),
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
        if unlocked("category") {
            meta.genres
        } else {
            &[]
        },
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
        if unlocked("actors") { meta.actors } else { &[] },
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
        let previous = match kind {
            CoverKind::Portrait => &current.cover_portrait,
            CoverKind::Landscape => &current.cover_landscape,
        };
        if unlocked(kind.column())
            && (force
                || previous
                    .as_deref()
                    .is_none_or(|p| !crate::artwork::exists(p)))
        {
            set_movie_cover(&tx, movie_id, kind, Some(cover))?;
            summary.saved_covers.push(cover.to_owned());
            summary.filled.push(label.to_string());
        } else {
            summary.skipped.push(format!("{label}·已有内容"));
        }
    }

    tx.execute(
        "UPDATE movies
            SET source = ?2, source_url=NULLIF(?3,''), scraped_at = CURRENT_TIMESTAMP, scrape_error = NULL
          WHERE id = ?1",
        params![movie_id, meta.source,meta.source_url],
    )
    .map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;

    Ok(summary)
}

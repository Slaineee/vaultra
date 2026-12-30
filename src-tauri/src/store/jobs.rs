//! Each attempt has its own immutable selection. Cancellation and restarts leave
//! untouched items pending. Retrying creates a new attempt under the active source.
use super::*;

#[derive(Debug, Serialize)]
pub struct Job {
    pub id: i64,
    pub source: String,
    pub status: String,
    pub created_at: String,
    pub force: bool,
    pub total: i64,
    pub done: i64,
    pub failed: i64,
    pub warnings: i64,
    pub pending: i64,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct JobItem {
    pub movie_id: i64,
    pub code: String,
    pub status: String,
    pub message: String,
    pub available: bool,
    pub sample_path: Option<String>,
}

pub fn recover_interrupted(conn: &Connection) -> Db<()> {
    conn.execute(
        "UPDATE tasks SET status='interrupted' WHERE type='scrape' AND status='running'",
        [],
    )
    .map_err(db_err)?;
    Ok(())
}

pub fn start(
    conn: &Connection,
    library: i64,
    source: &str,
    force: bool,
    targets: &[ScrapeTarget],
) -> Db<i64> {
    let tx = conn.unchecked_transaction().map_err(db_err)?;
    tx.execute(
        "INSERT INTO tasks(type,library_id,source,status,total,payload)
                VALUES('scrape',?1,?2,'running',?3,?4)",
        params![
            library,
            source,
            targets.len() as i64,
            if force { "replace" } else { "fill" }
        ],
    )
    .map_err(db_err)?;
    let id = tx.last_insert_rowid();
    {
        let mut insert = tx
            .prepare(
                "INSERT INTO task_items(task_id,movie_id,code)
                SELECT ?1,m.id,m.code FROM movies m WHERE m.id=?2 AND m.code=?3 AND m.local_only=0
                AND EXISTS(SELECT 1 FROM files f WHERE f.movie_id=m.id AND f.library_id=?4)",
            )
            .map_err(db_err)?;
        for target in targets {
            if insert
                .execute(params![id, target.id, target.code, library])
                .map_err(db_err)?
                != 1
            {
                return Err("影片或所属资料库已变更，请刷新后重试".into());
            }
        }
    }
    tx.commit().map_err(db_err)?;
    Ok(id)
}

pub fn record(conn: &Connection, id: i64, movie: i64, status: &str, message: &str) -> Db<()> {
    let tx = conn.unchecked_transaction().map_err(db_err)?;
    let changed = tx
        .execute(
            "UPDATE task_items SET status=?3,message=?4
         WHERE task_id=?1 AND movie_id=?2 AND status='pending'",
            params![id, movie, status, message],
        )
        .map_err(db_err)?;
    if changed == 1 {
        tx.execute("UPDATE tasks SET done=done+1 WHERE id=?1", [id])
            .map_err(db_err)?;
    }
    tx.commit().map_err(db_err)
}
pub fn finish(conn: &Connection, id: i64, status: &str, error: Option<&str>) -> Db<()> {
    conn.execute(
        "UPDATE tasks SET status=?2,error=?3 WHERE id=?1",
        params![id, status, error],
    )
    .map_err(db_err)?;
    Ok(())
}

pub fn history(conn: &Connection, library: i64, before: Option<i64>) -> Db<Vec<Job>> {
    let mut q = conn.prepare(
        "WITH page AS (SELECT * FROM tasks WHERE library_id=?1 AND type='scrape' AND (?2 IS NULL OR id<?2)
              ORDER BY id DESC LIMIT 50)
         SELECT t.id,t.source,t.status,t.created_at,t.payload='replace',t.total,t.done,
            count(CASE WHEN i.status IN ('failed','ambiguous','blocked') THEN 1 END),
            count(CASE WHEN i.status='warning' THEN 1 END),
            count(CASE WHEN i.status='pending' THEN 1 END),t.error
          FROM page t LEFT JOIN task_items i ON t.id=i.task_id GROUP BY t.id ORDER BY t.id DESC"
    ).map_err(db_err)?;
    let rows = q
        .query_map(params![library, before], |r| {
            Ok(Job {
                id: r.get(0)?,
                source: r.get(1)?,
                status: r.get(2)?,
                created_at: r.get(3)?,
                force: r.get(4)?,
                total: r.get(5)?,
                done: r.get(6)?,
                failed: r.get(7)?,
                warnings: r.get(8)?,
                pending: r.get(9)?,
                error: r.get(10)?,
            })
        })
        .map_err(db_err)?;
    rows.collect::<Result<_>>().map_err(db_err)
}

pub fn details(conn: &Connection, library: i64, id: i64) -> Db<Vec<JobItem>> {
    let mut q = conn
        .prepare(
            "SELECT i.movie_id,i.code,i.status,i.message, m.code=i.code AND m.local_only=0 AND
         EXISTS(SELECT 1 FROM files f WHERE f.library_id=t.library_id AND f.movie_id=i.movie_id),
         CASE WHEN i.status='ambiguous' THEN
           (SELECT path FROM files f WHERE f.library_id=t.library_id AND f.movie_id=i.movie_id
              ORDER BY is_primary DESC, id LIMIT 1) END
         FROM task_items i JOIN tasks t ON t.id=i.task_id JOIN movies m ON i.movie_id=m.id
         WHERE t.library_id=?1 AND t.type='scrape' AND t.id=?2
         ORDER BY CASE i.status WHEN 'success' THEN 3 WHEN 'pending' THEN 2 ELSE 1 END,i.rowid",
        )
        .map_err(db_err)?;
    let rows = q
        .query_map(params![library, id], |r| {
            Ok(JobItem {
                movie_id: r.get(0)?,
                code: r.get(1)?,
                status: r.get(2)?,
                message: r.get(3)?,
                available: r.get(4)?,
                sample_path: r.get(5)?,
            })
        })
        .map_err(db_err)?;
    rows.collect::<Result<_>>().map_err(db_err)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scopes_history_recovers_remaining_work_and_retains_every_failure() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let a = add_library(&conn, "A", "A:/videos").unwrap();
        let b = add_library(&conn, "B", "B:/videos").unwrap();
        for i in 0..16 {
            let (id, _) = ensure_movie(&conn, &format!("EX-{i:03}")).unwrap();
            conn.execute(
                "INSERT INTO files(movie_id,library_id,path) VALUES(?1,?2,?3)",
                params![id, a, format!("{i}.mp4")],
            )
            .unwrap();
        }
        let targets = list_scrape_targets(&conn, Some(a), false).unwrap();
        assert!(start(&conn, b, "javdb", true, &targets).is_err());
        assert!(history(&conn, b, None).unwrap().is_empty());
        let job = start(&conn, a, "javdb", false, &targets).unwrap();
        for t in &targets[..10] {
            record(&conn, job, t.id, "failed", "测试").unwrap();
        }
        record(&conn, job, targets[9].id, "failed", "重复").unwrap();
        record(&conn, job, targets[10].id, "warning", "横版封面").unwrap();
        record(&conn, job, targets[11].id, "ambiguous", "需选择").unwrap();
        recover_interrupted(&conn).unwrap();
        let jobs = history(&conn, a, None).unwrap();
        assert_eq!(
            (
                &jobs[0].status[..],
                jobs[0].done,
                jobs[0].failed,
                jobs[0].warnings,
                jobs[0].pending
            ),
            ("interrupted", 12, 11, 1, 4)
        );
        assert!(details(&conn, b, job).unwrap().is_empty());
        assert!(history(&conn, a, Some(job)).unwrap().is_empty());
        conn.execute(
            "UPDATE movies SET code='NEW-001' WHERE id=?1",
            [targets[4].id],
        )
        .unwrap();
        let rows = details(&conn, a, job).unwrap();
        assert_eq!(rows.len(), 16);
        assert!(rows
            .iter()
            .find(|r| r.status == "ambiguous")
            .unwrap()
            .sample_path
            .is_some());
        assert_eq!(rows.iter().filter(|r| r.available).count(), 15);
    }
}

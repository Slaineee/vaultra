-- Preserve stable IDs, including references from files, tags, actors and images.
CREATE TABLE movies_v7 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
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
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    local_only INTEGER NOT NULL DEFAULT 0,
    source_url TEXT
);
INSERT INTO movies_v7 (id,code,title,orig_title,release_date,duration,rating,rating_count,
    series_id,studio_id,director,maker,description,cover_portrait,cover_landscape,
    scrape_error,source,scraped_at,locked_fields,created_at)
SELECT id,code,title,orig_title,release_date,duration,rating,rating_count,
    series_id,studio_id,director,maker,description,cover_portrait,cover_landscape,
    scrape_error,source,scraped_at,locked_fields,created_at FROM movies;
UPDATE sqlite_sequence SET seq=max(seq,coalesce((SELECT seq FROM sqlite_sequence WHERE name='movies'),0)) WHERE name='movies_v7';
DROP TABLE movies;
ALTER TABLE movies_v7 RENAME TO movies;
CREATE INDEX idx_movies_created_at ON movies(created_at);
CREATE INDEX idx_movies_code ON movies(code COLLATE NOCASE);
ALTER TABLE files ADD COLUMN version_label TEXT NOT NULL DEFAULT '';
ALTER TABLE files ADD COLUMN part INTEGER;
ALTER TABLE files ADD COLUMN preferred INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_files_path_ci ON files(path COLLATE NOCASE);
CREATE INDEX idx_files_scope ON files(library_id,movie_id);
ALTER TABLE unmatched_files ADD COLUMN suggested_code TEXT;
CREATE INDEX idx_unmatched_path_ci ON unmatched_files(path COLLATE NOCASE);
DELETE FROM unmatched_files WHERE EXISTS (
    SELECT 1 FROM files f WHERE f.path = unmatched_files.path COLLATE NOCASE
);
UPDATE files SET is_primary=1 WHERE id IN (
    SELECT min(id) FROM files GROUP BY library_id,movie_id HAVING max(is_primary)=0
);
ALTER TABLE libraries ADD COLUMN scan_rules TEXT;
ALTER TABLE libraries ADD COLUMN saved_filters TEXT;
ALTER TABLE tasks ADD COLUMN library_id INTEGER REFERENCES libraries(id) ON DELETE CASCADE;
ALTER TABLE tasks ADD COLUMN source TEXT;
CREATE TABLE task_items (
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    message TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(task_id, movie_id)
);
CREATE INDEX idx_task_items_movie ON task_items(movie_id);
CREATE INDEX idx_tasks_library ON tasks(library_id,id);

-- Files inside a library travel with its root. 'path' is the absolute lookup
-- index for ownership, launch and search, regenerated on root changes.
ALTER TABLE files ADD COLUMN relative_path TEXT;
ALTER TABLE files ADD COLUMN path_key TEXT;
ALTER TABLE unmatched_files ADD COLUMN relative_path TEXT;
ALTER TABLE unmatched_files ADD COLUMN path_key TEXT;
CREATE INDEX idx_file_key ON files(path_key);
CREATE INDEX idx_pending_key ON unmatched_files(path_key);
ALTER TABLE unmatched_files ADD COLUMN ignored INTEGER NOT NULL DEFAULT 0;

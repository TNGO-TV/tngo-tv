CREATE TABLE watch_film_progress (
 viewer_hash TEXT NOT NULL,
 film_id TEXT NOT NULL,
 position_ms INTEGER NOT NULL CHECK(position_ms>=0),
 duration_ms INTEGER NOT NULL CHECK(duration_ms>0),
 occurred_at TEXT NOT NULL,
 PRIMARY KEY(viewer_hash,film_id)
);
CREATE INDEX watch_continue ON watch_film_progress(viewer_hash,occurred_at DESC);
CREATE TABLE watch_progress_limits (
 viewer_hash TEXT PRIMARY KEY,
 window INTEGER NOT NULL,
 count INTEGER NOT NULL
);

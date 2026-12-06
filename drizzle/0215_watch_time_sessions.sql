-- Verified watch time. The player reports how long media played since its last heartbeat; the
-- server credits at most the wall-clock time since that session's previous heartbeat, so a
-- client cannot claim more viewing than actually elapsed.
CREATE TABLE watch_time_sessions (
 viewer_hash TEXT NOT NULL,
 session_id TEXT NOT NULL,
 film_id TEXT NOT NULL,
 started_at TEXT NOT NULL,
 last_beat_at TEXT NOT NULL,
 credited_ms INTEGER NOT NULL DEFAULT 0 CHECK(credited_ms>=0),
 PRIMARY KEY(viewer_hash,session_id)
);
CREATE INDEX watch_time_film ON watch_time_sessions(film_id,last_beat_at);

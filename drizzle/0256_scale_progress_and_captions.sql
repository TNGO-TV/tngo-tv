-- Slice A4 additive schema support:
-- 02/W34: monotonic event identity and time tracking for watch_time_sessions
-- 03/M06: explicit language and VTT content digest certification on studio_media_captions
-- 02/W10, 02/W11: covering keyset pagination indexes for learner enrolments, catalog home, and resume window
ALTER TABLE watch_time_sessions ADD COLUMN last_event_id TEXT;
ALTER TABLE watch_time_sessions ADD COLUMN last_occurred_at TEXT;
ALTER TABLE studio_media_captions ADD COLUMN language TEXT NOT NULL DEFAULT 'en';
ALTER TABLE studio_media_captions ADD COLUMN vtt_sha256 TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS playback_progress_account_occurred_idx ON playback_progress(account_user_id, completed, occurred_at DESC, episode_id DESC);
CREATE INDEX IF NOT EXISTS episodes_catalog_order_idx ON episodes(status, updated_at DESC, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS enrolments_account_status_enrolled_idx ON enrolments(account_user_id, status, enrolled_at DESC, id DESC);

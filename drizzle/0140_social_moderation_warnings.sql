-- T5: preserve report resolution and deliver warnings to the affected account only.
CREATE TABLE social_warnings (
 id TEXT PRIMARY KEY,
 report_id TEXT NOT NULL UNIQUE REFERENCES social_reports(id) ON DELETE CASCADE,
 profile_id TEXT NOT NULL REFERENCES social_profiles(id) ON DELETE CASCADE,
 message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 2000),
 issued_by TEXT NOT NULL,
 created_at TEXT NOT NULL,
 acknowledged_at TEXT
);
CREATE INDEX social_warnings_inbox ON social_warnings(profile_id,acknowledged_at,created_at DESC);

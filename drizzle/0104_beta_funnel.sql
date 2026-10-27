CREATE TABLE beta_funnel_subjects (
 subject_key TEXT PRIMARY KEY NOT NULL,
 anonymous_id TEXT UNIQUE NOT NULL
);
CREATE TABLE beta_funnel_events (
 id TEXT PRIMARY KEY NOT NULL,
 subject_key TEXT NOT NULL REFERENCES beta_funnel_subjects(subject_key) ON DELETE CASCADE,
 event TEXT NOT NULL CHECK(event IN ('invite_sent','invite_accepted','signup_completed','onboarding_completed','first_play','first_flare','first_enrol','feedback_sent')),
 created_at TEXT NOT NULL,
 delivered_at TEXT,
 UNIQUE(subject_key,event)
);
CREATE INDEX beta_funnel_pending ON beta_funnel_events(delivered_at,created_at);

CREATE TABLE member_feedback (
 id TEXT PRIMARY KEY NOT NULL,
 account_user_id TEXT NOT NULL,
 role TEXT NOT NULL,
 url TEXT NOT NULL,
 width INTEGER NOT NULL CHECK(width BETWEEN 240 AND 16384),
 message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 5000),
 screenshot_key TEXT,
 screenshot_type TEXT,
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','seen','fixed')),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX member_feedback_filter ON member_feedback(status,role,created_at);
CREATE INDEX member_feedback_user ON member_feedback(account_user_id);

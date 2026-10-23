-- TNGO-owned additions only. Course, lesson, price and enrolment remain in Odoo.
CREATE TABLE IF NOT EXISTS academy_odoo_annotations (
  id TEXT PRIMARY KEY NOT NULL,
  account_user_id TEXT NOT NULL,
  odoo_slide_id INTEGER NOT NULL CHECK (odoo_slide_id > 0),
  kind TEXT NOT NULL CHECK (kind IN ('note', 'bookmark')),
  timestamp_ms INTEGER NOT NULL CHECK (timestamp_ms >= 0),
  body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 10000),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS academy_odoo_annotations_owner ON academy_odoo_annotations(account_user_id, odoo_slide_id, timestamp_ms);
CREATE TABLE IF NOT EXISTS academy_odoo_interactions (
  id TEXT PRIMARY KEY NOT NULL,
  odoo_slide_id INTEGER NOT NULL CHECK (odoo_slide_id > 0),
  kind TEXT NOT NULL CHECK (kind IN ('hotspot', 'pip', 'checkpoint', 'chapter', 'pause')),
  start_ms INTEGER NOT NULL CHECK (start_ms >= 0),
  end_ms INTEGER NOT NULL CHECK (end_ms >= start_ms),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS academy_odoo_interactions_slide ON academy_odoo_interactions(odoo_slide_id, start_ms);

CREATE TABLE IF NOT EXISTS academy_odoo_view_events (
  id TEXT PRIMARY KEY NOT NULL,
  odoo_channel_id INTEGER NOT NULL,
  odoo_slide_id INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('intro', 'free_lesson')),
  viewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS academy_odoo_views_period ON academy_odoo_view_events(odoo_channel_id, viewed_at, kind);

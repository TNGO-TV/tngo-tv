-- Pre-rolls (owner decision 6-7 Dec 2026): free viewers see one short spot before a full film.
-- Direct-sold sponsor spots come first; TNGO house spots fill empty slots. Members never see
-- them. No ad network is involved: spots are videos from TNGO's own Mux library.
CREATE TABLE preroll_spots (
 id TEXT PRIMARY KEY CHECK(length(id) BETWEEN 8 AND 80),
 kind TEXT NOT NULL CHECK(kind IN ('sponsor','house')),
 internal_name TEXT NOT NULL CHECK(length(internal_name) BETWEEN 1 AND 120),
 advertiser_name TEXT NOT NULL CHECK(length(advertiser_name) BETWEEN 1 AND 80),
 media_id TEXT NOT NULL,
 cta_label TEXT CHECK(cta_label IS NULL OR length(cta_label) BETWEEN 1 AND 40),
 destination_url TEXT CHECK(destination_url IS NULL OR (length(destination_url)<=500 AND (destination_url LIKE 'https://%' OR destination_url LIKE '/%'))),
 status TEXT NOT NULL CHECK(status IN ('draft','active','paused','archived')),
 starts_at TEXT,
 ends_at TEXT,
 weight INTEGER NOT NULL DEFAULT 1 CHECK(weight BETWEEN 1 AND 100),
 daily_cap INTEGER CHECK(daily_cap IS NULL OR daily_cap>0),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 CHECK(cta_label IS NULL OR destination_url IS NOT NULL),
 CHECK(starts_at IS NULL OR ends_at IS NULL OR starts_at<ends_at)
);
CREATE INDEX preroll_spots_live ON preroll_spots(status,kind);
-- One ticket per pre-roll shown, so each event is counted once and only for a spot really served.
CREATE TABLE preroll_tickets (
 ticket_hash TEXT PRIMARY KEY CHECK(length(ticket_hash)=64),
 spot_id TEXT NOT NULL REFERENCES preroll_spots(id) ON DELETE CASCADE,
 media_key TEXT NOT NULL,
 day TEXT NOT NULL CHECK(length(day)=10),
 issued_at TEXT NOT NULL,
 impression INTEGER NOT NULL DEFAULT 0 CHECK(impression IN (0,1)),
 completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1)),
 skipped INTEGER NOT NULL DEFAULT 0 CHECK(skipped IN (0,1)),
 clicked INTEGER NOT NULL DEFAULT 0 CHECK(clicked IN (0,1))
);
CREATE INDEX preroll_tickets_day ON preroll_tickets(day);
-- Lasting, anonymous daily totals per spot for sponsor reporting.
CREATE TABLE preroll_daily_stats (
 spot_id TEXT NOT NULL REFERENCES preroll_spots(id) ON DELETE CASCADE,
 day TEXT NOT NULL CHECK(length(day)=10),
 served INTEGER NOT NULL DEFAULT 0 CHECK(served>=0),
 impressions INTEGER NOT NULL DEFAULT 0 CHECK(impressions>=0),
 completes INTEGER NOT NULL DEFAULT 0 CHECK(completes>=0),
 skips INTEGER NOT NULL DEFAULT 0 CHECK(skips>=0),
 clicks INTEGER NOT NULL DEFAULT 0 CHECK(clicks>=0),
 PRIMARY KEY(spot_id,day)
);

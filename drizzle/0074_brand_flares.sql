-- Brand message board. A Flare is a 4:5 photo post. Reactions use a hashed
-- visitor key, never a name or email. Removed posts stay in the table for takedown history.
CREATE TABLE brand_flares (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL DEFAULT 'org_tngo',
  channel_id TEXT NOT NULL,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 500),
  image_key TEXT NOT NULL,
  image_width INTEGER NOT NULL CHECK(image_width >= 1080),
  image_height INTEGER NOT NULL CHECK(image_height >= 1350 AND image_width * 5 = image_height * 4),
  image_alt TEXT NOT NULL CHECK(length(image_alt) BETWEEN 1 AND 200),
  rights_confirmed INTEGER NOT NULL CHECK(rights_confirmed = 1),
  status TEXT NOT NULL DEFAULT 'live' CHECK(status IN ('live', 'removed')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  removed_at TEXT
);
CREATE INDEX brand_flares_channel ON brand_flares(channel_id, status, created_at DESC);

CREATE TABLE brand_flare_reactions (
  flare_id TEXT NOT NULL,
  actor_hash TEXT NOT NULL CHECK(length(actor_hash) = 64),
  kind TEXT NOT NULL CHECK(kind IN ('hit', 'miss', 'bunker', 'flip')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (flare_id, actor_hash, kind)
);

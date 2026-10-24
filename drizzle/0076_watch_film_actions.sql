-- Authenticated per-viewer film state, separate from Flare reactions.
CREATE TABLE watch_film_actions (
  film_id TEXT NOT NULL REFERENCES official_channel_media(id) ON DELETE CASCADE,
  viewer_hash TEXT NOT NULL,
  reaction TEXT CHECK(reaction IS NULL OR reaction IN ('hit','miss')),
  bunker INTEGER NOT NULL DEFAULT 0 CHECK(bunker IN (0,1)),
  flipped INTEGER NOT NULL DEFAULT 0 CHECK(flipped IN (0,1)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(film_id,viewer_hash)
);
CREATE INDEX watch_film_actions_viewer ON watch_film_actions(viewer_hash,updated_at);

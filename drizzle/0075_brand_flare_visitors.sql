-- Server-issued Flare visitors. A key the browser invents is not a row here, so it cannot add a count.
CREATE TABLE brand_flare_visitors (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id) = 32 AND id NOT GLOB '*[^0-9a-f]*'),
  ip_hash TEXT NOT NULL CHECK(length(ip_hash) = 64 AND ip_hash NOT GLOB '*[^0-9a-f]*'),
  created_at TEXT NOT NULL
);
CREATE INDEX brand_flare_visitors_ip ON brand_flare_visitors(ip_hash, created_at);

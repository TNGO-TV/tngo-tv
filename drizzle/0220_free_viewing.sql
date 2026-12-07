-- Free watch-only tier (owner decision 6-7 Dec 2026). Free viewers get a few full films a day,
-- counted per browser and, as a looser backstop, per network. Nothing here identifies a person:
-- the browser id is a random cookie stored only as a SHA-256 digest, and the network is stored
-- only as a digest salted with a random value that exists for that day and is deleted after it.
CREATE TABLE free_view_salts (
 day TEXT PRIMARY KEY CHECK(length(day)=10),
 salt TEXT NOT NULL CHECK(length(salt)=64),
 created_at TEXT NOT NULL
);
-- A browser that passed the human check today.
CREATE TABLE free_view_devices (
 day TEXT NOT NULL CHECK(length(day)=10),
 device_hash TEXT NOT NULL CHECK(length(device_hash)=64),
 human_checked_at TEXT NOT NULL,
 PRIMARY KEY(day,device_hash)
);
-- One row per full film a browser started today. Replaying the same film costs nothing extra.
CREATE TABLE free_view_grants (
 day TEXT NOT NULL CHECK(length(day)=10),
 device_hash TEXT NOT NULL CHECK(length(device_hash)=64),
 network_hash TEXT NOT NULL CHECK(length(network_hash)=64),
 media_key TEXT NOT NULL CHECK(length(media_key) BETWEEN 3 AND 150),
 created_at TEXT NOT NULL,
 PRIMARY KEY(day,device_hash,media_key)
);
CREATE INDEX free_view_grants_network ON free_view_grants(day,network_hash);
-- Lasting, anonymous totals: free plays per film per day, reported apart from member views.
CREATE TABLE free_view_totals (
 media_key TEXT NOT NULL CHECK(length(media_key) BETWEEN 3 AND 150),
 day TEXT NOT NULL CHECK(length(day)=10),
 kind TEXT NOT NULL CHECK(kind IN ('full','preview')),
 views INTEGER NOT NULL DEFAULT 0 CHECK(views>=0),
 PRIMARY KEY(media_key,day,kind)
);
-- Trailers and teasers: short films their channel or TNGO marked as free for everyone.
CREATE TABLE free_preview_media (
 media_key TEXT PRIMARY KEY CHECK(length(media_key) BETWEEN 3 AND 150),
 marked_by TEXT NOT NULL,
 marked_at TEXT NOT NULL
);

-- Views reported to brands and creators as two separate lines: free viewers and verified paid
-- members. One view is one viewer starting one film on one day. free_view_totals (0220) held
-- free views only and was empty in production; this table replaces it.
DROP TABLE free_view_totals;
CREATE TABLE film_view_totals (
 media_key TEXT NOT NULL CHECK(length(media_key) BETWEEN 3 AND 150),
 day TEXT NOT NULL CHECK(length(day)=10),
 audience TEXT NOT NULL CHECK(audience IN ('free','member')),
 kind TEXT NOT NULL CHECK(kind IN ('full','preview')),
 views INTEGER NOT NULL DEFAULT 0 CHECK(views>=0),
 PRIMARY KEY(media_key,day,audience,kind)
);
CREATE INDEX film_view_totals_day ON film_view_totals(day,media_key);
-- Who already counted for a film today, so a replay is not a second view. Rows are deleted after
-- a day. Free viewers are their browser digest; members a digest salted with the day's random
-- salt, so no account id is stored.
CREATE TABLE film_view_marks (
 day TEXT NOT NULL CHECK(length(day)=10),
 viewer_hash TEXT NOT NULL CHECK(length(viewer_hash)=64),
 media_key TEXT NOT NULL CHECK(length(media_key) BETWEEN 3 AND 150),
 PRIMARY KEY(day,viewer_hash,media_key)
);

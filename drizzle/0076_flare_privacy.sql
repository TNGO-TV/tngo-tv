-- A new Flare stays private while its review row is draft or hold.
-- A Bunker save stores an account key, never an email or an order.
CREATE TABLE brand_flare_review (
  flare_id TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('draft', 'hold', 'live')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE brand_flare_saves (
  flare_id TEXT NOT NULL,
  account_key TEXT NOT NULL CHECK(length(account_key) BETWEEN 8 AND 200 AND account_key NOT LIKE '%@%'),
  created_at TEXT NOT NULL,
  PRIMARY KEY (flare_id, account_key)
);

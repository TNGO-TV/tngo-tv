CREATE TABLE IF NOT EXISTS shop_ffl_dealers (
  license_number TEXT PRIMARY KEY,
  license_type TEXT NOT NULL DEFAULT '01',
  business_name TEXT NOT NULL,
  dba_name TEXT NOT NULL DEFAULT '',
  street TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  zip TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  latitude REAL,
  longitude REAL,
  ffl_on_file INTEGER NOT NULL DEFAULT 0,
  preferred INTEGER NOT NULL DEFAULT 0,
  transfer_fee_minor INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shop_ffl_state_zip ON shop_ffl_dealers (state, zip, active);
CREATE INDEX IF NOT EXISTS idx_shop_ffl_zip ON shop_ffl_dealers (zip, active);
CREATE INDEX IF NOT EXISTS idx_shop_ffl_preferred ON shop_ffl_dealers (active, preferred DESC, ffl_on_file DESC, business_name);

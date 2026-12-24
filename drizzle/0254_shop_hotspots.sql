-- Shop-the-Build interactive hotspot scenes and pinned store products.
-- Additive only.
CREATE TABLE IF NOT EXISTS shop_hotspot_scenes (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  image_key TEXT,
  image_alt TEXT NOT NULL DEFAULT '',
  placement TEXT NOT NULL DEFAULT 'both' CHECK (placement IN ('shop', 'live-shopping', 'both')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS shop_hotspot_scenes_public_idx
  ON shop_hotspot_scenes (status, placement, sort_order);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS shop_hotspot_pins (
  id TEXT PRIMARY KEY NOT NULL,
  scene_id TEXT NOT NULL REFERENCES shop_hotspot_scenes(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  x_pct REAL NOT NULL CHECK (x_pct >= 0 AND x_pct <= 100),
  y_pct REAL NOT NULL CHECK (y_pct >= 0 AND y_pct <= 100),
  label TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS shop_hotspot_pins_scene_idx
  ON shop_hotspot_pins (scene_id, sort_order);

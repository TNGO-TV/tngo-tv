-- Additive migration: Dedicated Storefront CMS for shop.tngo.tv (/shop/cms)
CREATE TABLE IF NOT EXISTS shop_storefront_cms (
  id TEXT PRIMARY KEY,
  draft_json TEXT NOT NULL,
  published_json TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TEXT
);

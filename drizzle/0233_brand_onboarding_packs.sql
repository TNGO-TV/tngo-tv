-- 5-Minute Brand Onboarding Packs submitted by brands and published from Studio in 3 minutes.
CREATE TABLE IF NOT EXISTS brand_onboarding_packs (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL,
  brand_name TEXT NOT NULL CHECK(length(brand_name) BETWEEN 1 AND 120),
  tagline TEXT,
  about TEXT,
  website_url TEXT,
  store_url TEXT,
  contact_name TEXT,
  contact_email TEXT NOT NULL,
  contact_phone TEXT,
  social_links_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(social_links_json)),
  banner_key TEXT,
  logo_key TEXT,
  mark_key TEXT,
  featured_video_url TEXT,
  featured_products_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(featured_products_json)),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','published','archived')),
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_brand_onboarding_packs_status
  ON brand_onboarding_packs(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_brand_onboarding_packs_slug
  ON brand_onboarding_packs(slug);

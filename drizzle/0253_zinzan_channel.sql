-- Zin.Zan Official Brand Channel (24 Dec 2026).
INSERT OR IGNORE INTO channels (
  id, organization_id, slug, name, description, channel_type,
  verification_status, publishing_status, version, created_at, updated_at
)
SELECT
  'channel_manufacturer_zin_zan',
  id,
  'zin-zan',
  'Zin.Zan',
  'Zin.Zan official TNGO channel for live drop broadcasts, shoppable video experiences, and interactive build hotspots.',
  'manufacturer',
  'verified',
  'active',
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM organizations
WHERE id = 'org_tngo';
--> statement-breakpoint

INSERT OR IGNORE INTO channel_studio_workspaces (
  channel_id, organization_id, status, template_key, template_version,
  terms_version, created_by, updated_by, version, created_at, updated_at
)
SELECT
  id,
  organization_id,
  'active',
  'standard_channel_v1',
  1,
  'manufacturer_media_terms_v1',
  'system:launch',
  'system:launch',
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM channels
WHERE organization_id = 'org_tngo' AND slug = 'zin-zan';
--> statement-breakpoint

INSERT OR IGNORE INTO channel_relationship_disclosures (
  id, organization_id, channel_id, disclosure_kind, disclosure_text,
  version, status, recorded_by, effective_from, created_at
)
SELECT
  'authorship_zin-zan_v1',
  'org_tngo',
  id,
  'official_channel_authorship',
  'Official Zin.Zan channel on TNGO.TV.',
  1,
  'active',
  'system:launch',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM channels
WHERE organization_id = 'org_tngo' AND slug = 'zin-zan';
--> statement-breakpoint

INSERT INTO brand_onboarding_packs (
  id, slug, brand_name, tagline, about, website_url, store_url,
  contact_name, contact_email, social_links_json,
  banner_key, logo_key, mark_key, featured_products_json,
  status, published_at, created_at, updated_at
)
VALUES (
  'pack_zin_zan',
  'zin-zan',
  'Zin.Zan',
  'Live drop video, interactive hotspots, and seamless shoppable broadcasts.',
  'Zin.Zan powers interactive shoppable video and live product drops on TNGO.TV. Watch live broadcasts, tap products directly on screen, inspect full build breakdowns, and add gear straight to your bag.',
  'https://tngo.tv/live-shopping',
  'https://tngo.tv/shop',
  'TNGO Studio',
  'studio@tngo.tv',
  '[]',
  '/branding/channels/zin-zan/hero.webp',
  '/branding/zinzan-logo.webp',
  '/branding/zinzan-logo.webp',
  '[]',
  'published',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT(id) DO UPDATE SET
  slug = excluded.slug,
  brand_name = excluded.brand_name,
  tagline = excluded.tagline,
  about = excluded.about,
  website_url = excluded.website_url,
  store_url = excluded.store_url,
  contact_name = excluded.contact_name,
  contact_email = excluded.contact_email,
  social_links_json = excluded.social_links_json,
  banner_key = excluded.banner_key,
  logo_key = excluded.logo_key,
  mark_key = excluded.mark_key,
  featured_products_json = excluded.featured_products_json,
  status = excluded.status,
  published_at = excluded.published_at,
  updated_at = excluded.updated_at;

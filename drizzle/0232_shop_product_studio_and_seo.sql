-- Flagship Product Studio fields, SEO metadata, variants, specs, compliance, and multi-image gallery.
ALTER TABLE shop_products ADD COLUMN sku TEXT;
ALTER TABLE shop_products ADD COLUMN brand TEXT;
ALTER TABLE shop_products ADD COLUMN subtitle TEXT;
ALTER TABLE shop_products ADD COLUMN description TEXT;
ALTER TABLE shop_products ADD COLUMN collection TEXT NOT NULL DEFAULT 'all';
ALTER TABLE shop_products ADD COLUMN category TEXT;
ALTER TABLE shop_products ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE shop_products ADD COLUMN compare_at_minor INTEGER;
ALTER TABLE shop_products ADD COLUMN cost_minor INTEGER;
ALTER TABLE shop_products ADD COLUMN member_discount_pct INTEGER NOT NULL DEFAULT 10;
ALTER TABLE shop_products ADD COLUMN loyalty_points_multiplier INTEGER NOT NULL DEFAULT 10;
ALTER TABLE shop_products ADD COLUMN fulfillment_type TEXT NOT NULL DEFAULT 'direct';
ALTER TABLE shop_products ADD COLUMN requires_ffl INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shop_products ADD COLUMN age_gate INTEGER NOT NULL DEFAULT 18;
ALTER TABLE shop_products ADD COLUMN requires_adult_signature INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shop_products ADD COLUMN weight_grams INTEGER;
ALTER TABLE shop_products ADD COLUMN dimensions_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE shop_products ADD COLUMN gtin TEXT;
ALTER TABLE shop_products ADD COLUMN mpn TEXT;
ALTER TABLE shop_products ADD COLUMN condition TEXT NOT NULL DEFAULT 'new';
ALTER TABLE shop_products ADD COLUMN low_stock_threshold INTEGER NOT NULL DEFAULT 5;
ALTER TABLE shop_products ADD COLUMN featured INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shop_products ADD COLUMN badge TEXT;
ALTER TABLE shop_products ADD COLUMN specs_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE shop_products ADD COLUMN variants_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE shop_products ADD COLUMN video_url TEXT;
ALTER TABLE shop_products ADD COLUMN seo_title TEXT;
ALTER TABLE shop_products ADD COLUMN seo_description TEXT;
ALTER TABLE shop_products ADD COLUMN seo_focus_keyword TEXT;
ALTER TABLE shop_products ADD COLUMN image_alt TEXT;
ALTER TABLE shop_products ADD COLUMN gallery_json TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS shop_product_images (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL REFERENCES shop_products(id) ON DELETE CASCADE,
  image_key TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_shop_product_images_product
  ON shop_product_images(product_id, sort_order, id);

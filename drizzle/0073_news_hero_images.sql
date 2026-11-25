-- TNGO News headline photos are copied into TNGO's own storage at import, checked
-- against the photo standard (16:9 landscape, at least 1600×900) and served from tngo.tv.
ALTER TABLE news_articles ADD COLUMN hero_image_key TEXT;
ALTER TABLE news_articles ADD COLUMN hero_width INTEGER;
ALTER TABLE news_articles ADD COLUMN hero_height INTEGER;

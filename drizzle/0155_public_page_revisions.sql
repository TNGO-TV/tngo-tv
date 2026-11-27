-- Read one generation row before an edge lookup. A write and its invalidation commit together.
CREATE TABLE public_page_revisions (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  home INTEGER NOT NULL DEFAULT 1,
  news INTEGER NOT NULL DEFAULT 1,
  calendar INTEGER NOT NULL DEFAULT 1,
  academy INTEGER NOT NULL DEFAULT 1,
  shop INTEGER NOT NULL DEFAULT 1,
  media INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
INSERT INTO public_page_revisions(id) VALUES (1);
--> statement-breakpoint
CREATE TRIGGER public_page_home_media_insert AFTER INSERT ON home_media
BEGIN UPDATE public_page_revisions SET home = home + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_home_media_update AFTER UPDATE ON home_media
BEGIN UPDATE public_page_revisions SET home = home + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_home_media_delete AFTER DELETE ON home_media
BEGIN UPDATE public_page_revisions SET home = home + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_news_articles_insert AFTER INSERT ON news_articles
BEGIN UPDATE public_page_revisions SET news = news + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_news_articles_update AFTER UPDATE ON news_articles
BEGIN UPDATE public_page_revisions SET news = news + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_news_articles_delete AFTER DELETE ON news_articles
BEGIN UPDATE public_page_revisions SET news = news + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_events_insert AFTER INSERT ON events
BEGIN UPDATE public_page_revisions SET calendar = calendar + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_events_update AFTER UPDATE ON events
BEGIN UPDATE public_page_revisions SET calendar = calendar + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_events_delete AFTER DELETE ON events
BEGIN UPDATE public_page_revisions SET calendar = calendar + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_course_channels_insert AFTER INSERT ON course_channels
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_course_channels_update AFTER UPDATE ON course_channels
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_course_channels_delete AFTER DELETE ON course_channels
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_courses_insert AFTER INSERT ON courses
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_courses_update AFTER UPDATE ON courses
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_courses_delete AFTER DELETE ON courses
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_lessons_insert AFTER INSERT ON lessons
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_lessons_update AFTER UPDATE ON lessons
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_lessons_delete AFTER DELETE ON lessons
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_course_sections_insert AFTER INSERT ON course_sections
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_course_sections_update AFTER UPDATE ON course_sections
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_course_sections_delete AFTER DELETE ON course_sections
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_course_reviews_insert AFTER INSERT ON course_reviews
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_course_reviews_update AFTER UPDATE ON course_reviews
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_course_reviews_delete AFTER DELETE ON course_reviews
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_enrolments_insert AFTER INSERT ON enrolments
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_enrolments_update AFTER UPDATE ON enrolments
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_enrolments_delete AFTER DELETE ON enrolments
BEGIN UPDATE public_page_revisions SET academy = academy + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_shop_products_insert AFTER INSERT ON shop_products
BEGIN UPDATE public_page_revisions SET shop = shop + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_shop_products_update AFTER UPDATE ON shop_products
BEGIN UPDATE public_page_revisions SET shop = shop + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_shop_products_delete AFTER DELETE ON shop_products
BEGIN UPDATE public_page_revisions SET shop = shop + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_official_channel_media_presentation_insert AFTER INSERT ON official_channel_media_presentation
BEGIN UPDATE public_page_revisions SET media = media + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_official_channel_media_presentation_update AFTER UPDATE ON official_channel_media_presentation
BEGIN UPDATE public_page_revisions SET media = media + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_official_channel_media_presentation_delete AFTER DELETE ON official_channel_media_presentation
BEGIN UPDATE public_page_revisions SET media = media + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_brand_flare_reactions_insert AFTER INSERT ON brand_flare_reactions
BEGIN UPDATE public_page_revisions SET media = media + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_brand_flare_reactions_update AFTER UPDATE ON brand_flare_reactions
BEGIN UPDATE public_page_revisions SET media = media + 1 WHERE id = 1; END;
--> statement-breakpoint
CREATE TRIGGER public_page_brand_flare_reactions_delete AFTER DELETE ON brand_flare_reactions
BEGIN UPDATE public_page_revisions SET media = media + 1 WHERE id = 1; END;

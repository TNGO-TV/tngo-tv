-- Existing rows were imported after Notion approval.
ALTER TABLE news_articles ADD COLUMN source TEXT NOT NULL DEFAULT 'notion' CHECK(source IN ('notion','studio'));
ALTER TABLE news_articles ADD COLUMN state TEXT NOT NULL DEFAULT 'Published' CHECK(state IN ('Draft','In review','Approved','Published','Unpublished'));
ALTER TABLE news_articles ADD COLUMN scheduled_at TEXT;
ALTER TABLE news_articles ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE news_articles ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
CREATE INDEX newsroom_schedule ON news_articles(scheduled_at) WHERE state='Approved' AND scheduled_at IS NOT NULL;
CREATE INDEX newsroom_brand ON news_articles(brand_slug, published_at DESC) WHERE state='Published';
CREATE VIEW published_news AS SELECT * FROM news_articles WHERE state='Published'
 OR (state='Approved' AND scheduled_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now'));

-- Scope newsroom access to the verified account, independently of brand memberships.
CREATE TABLE newsroom_roles (
 account_user_id TEXT PRIMARY KEY NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('writer','editor'))
);

-- Cache generations cover HTML and navigation payloads in every edge location.
CREATE TABLE news_publication_revision (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL);
INSERT INTO news_publication_revision VALUES (1,0);
CREATE TRIGGER news_insert_public AFTER INSERT ON news_articles WHEN NEW.state='Published'
BEGIN UPDATE news_publication_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER news_update_public AFTER UPDATE ON news_articles WHEN OLD.state='Published' OR NEW.state='Published' OR OLD.scheduled_at IS NOT NULL OR NEW.scheduled_at IS NOT NULL
BEGIN UPDATE news_publication_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER news_delete_public AFTER DELETE ON news_articles WHEN OLD.state='Published'
BEGIN UPDATE news_publication_revision SET revision=revision+1 WHERE id=1; END;

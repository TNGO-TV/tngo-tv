-- Existing rows were imported after Notion approval.
ALTER TABLE news_articles ADD COLUMN source TEXT NOT NULL DEFAULT 'notion' CHECK(source IN ('notion','studio'));
ALTER TABLE news_articles ADD COLUMN state TEXT NOT NULL DEFAULT 'Published' CHECK(state IN ('Draft','In review','Approved','Published','Unpublished'));
ALTER TABLE news_articles ADD COLUMN scheduled_at TEXT;
ALTER TABLE news_articles ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE news_articles ADD COLUMN editor_note TEXT NOT NULL DEFAULT '';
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

-- Owner-approved Brand Spotlight launch copy from docs/copy/tngo-copy-deck.md (27 November 2026).
-- Editorial requests and photo directions stay private. An existing source keeps its slug.
INSERT INTO news_articles (slug, source_row_id, source, state, series, section, brand_slug, headline, blurb, body_json, image_alt, editor_note, edition_date, published_at, updated_at)
VALUES (
  'pof-usa-joins-tngo-as-a-founding-brand', 'studio:launch:pof-usa', 'studio', 'Draft', 'brand-spotlight', 'brand-spotlight', 'pof-usa',
  'POF USA joins TNGO as a founding brand',
  'Patriot Ordnance Factory brings its rifles to TNGO, on its own channel.',
  '[{"type":"p","spans":[{"t":"POF USA is one of TNGO''s four founding brands. Patriot Ordnance Factory, known as POF-USA, is an American firearms manufacturer founded by Frank DeSomma. Its range includes rifles, lever-action firearms and rimfire models."}]},{"type":"p","spans":[{"t":"On its TNGO channel, POF shows its rifles through its own films, Stories and Flares. Follow the channel to see each new release as it lands."}]}]',
  'the POF rifle on mountain rock',
  'Owner: one line on what POF will publish first. Lead photo: the POF rifle on mountain rock (approved banner photo).',
  '2026-11-27', '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'
),
(
  'hardy-rifles-joins-tngo-as-a-founding-brand', 'studio:launch:hardy-rifles', 'studio', 'Draft', 'brand-spotlight', 'brand-spotlight', 'hardy-rifles',
  'Hardy Rifles joins TNGO as a founding brand',
  'From Palmerston North to your screen: Hardy''s rifles, on Hardy''s own channel.',
  '[{"type":"p","spans":[{"t":"Hardy Rifles is one of TNGO''s four founding brands. Hardy Rifle was founded in 2008 by Dan Hardy, a former New Zealand Army weapons engineer. Its team designs and manufactures rifles in Palmerston North, New Zealand."}]},{"type":"p","spans":[{"t":"Hardy''s channel opens with two Stories, Left Handed and Why Hardy. Follow the channel for what comes next."}]}]',
  'the carbon hunter rifle in high country',
  'Owner: one line on what Hardy will publish next. Lead photo: the carbon hunter rifle in high country (approved banner photo).',
  '2026-11-27', '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'
),
(
  'archon-firearms-joins-tngo-as-a-founding-brand', 'studio:launch:archon-firearms', 'studio', 'Draft', 'brand-spotlight', 'brand-spotlight', 'archon-firearms',
  'Archon Firearms joins TNGO as a founding brand',
  'The Type A, Type B and Type D, on Archon''s own channel.',
  '[{"type":"p","spans":[{"t":"Archon Firearms is one of TNGO''s four founding brands. Archon began in 2012 with a team of designers, shooters and firearms industry professionals. Its pistol range includes the Type A, Type B and Type D."}]},{"type":"p","spans":[{"t":"Archon''s channel opens with three films: Versatility, Control and Archon. Watch them now, and follow the channel for more."}]}]',
  'the four-pistol lineup on red',
  'Lead photo: the four-pistol lineup on red (approved banner photo).',
  '2026-11-27', '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'
),
(
  'grayboe-joins-tngo-as-a-founding-brand', 'studio:launch:grayboe-rifle-stocks', 'studio', 'Draft', 'brand-spotlight', 'brand-spotlight', 'grayboe-rifle-stocks',
  'Grayboe joins TNGO as a founding brand',
  'Composite rifle stocks for hunting and shooting sports, on Grayboe''s own channel.',
  '[{"type":"p","spans":[{"t":"Grayboe is one of TNGO''s four founding brands. Grayboe makes composite rifle stocks for hunting and shooting sports. Founded by Ryan McMillan, the company launched its first rifle stock in 2016."}]},{"type":"p","spans":[{"t":"Follow Grayboe''s channel to see its stocks in the field as its films and Flares arrive."}]}]',
  'the Phoenix 2 stock overlooking mountains',
  'Owner: one line on what Grayboe will publish first. Lead photo: the Phoenix 2 stock overlooking mountains (approved banner photo).',
  '2026-11-27', '2026-11-27T00:00:00.000Z', '2026-11-27T00:00:00.000Z'
)
ON CONFLICT(slug) DO NOTHING;

CREATE TABLE outbound_clicks (
  id TEXT PRIMARY KEY NOT NULL,
  link_type TEXT NOT NULL CHECK (link_type IN ('brand_website','org_website','event_registration','google_maps')),
  entity_id TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  destination_url TEXT NOT NULL,
  source_path TEXT NOT NULL,
  organizer_id TEXT,
  organizer_name TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE INDEX outbound_clicks_entity ON outbound_clicks(link_type, entity_id);
--> statement-breakpoint
ALTER TABLE events ADD COLUMN venue_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE events ADD COLUMN organizer_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE events ADD COLUMN organizer_url TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE events ADD COLUMN registration_url TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE partner_messages ADD COLUMN paid_placement INTEGER NOT NULL DEFAULT 0 CHECK (paid_placement IN (0,1));

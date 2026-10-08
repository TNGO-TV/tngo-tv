CREATE TABLE `homepage_documents` (
	`organization_id` text PRIMARY KEY NOT NULL,
	`draft_json` text NOT NULL,
	`published_json` text,
	`version` integer DEFAULT 1 NOT NULL,
	`published_version` integer,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL,
	`published_by` text,
	`published_at` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "homepage_draft_json" CHECK(json_valid("homepage_documents"."draft_json")),
	CONSTRAINT "homepage_published_json" CHECK("homepage_documents"."published_json" IS NULL OR json_valid("homepage_documents"."published_json")),
	CONSTRAINT "homepage_version" CHECK("homepage_documents"."version">0)
);

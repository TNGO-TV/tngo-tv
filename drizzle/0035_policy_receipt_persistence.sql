CREATE TABLE `policy_document_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`batch_id` text NOT NULL,
	`document_key` text NOT NULL,
	`version` text NOT NULL,
	`sha256` text NOT NULL,
	`action` text NOT NULL,
	`recorded_at` text NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `policy_receipt_batches`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `policy_receipt_batch_document` ON `policy_document_receipts` (`batch_id`,`document_key`);--> statement-breakpoint
CREATE TABLE `policy_presentations` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`purpose` text NOT NULL,
	`scope` text NOT NULL,
	`generation` integer NOT NULL,
	`release_id` text NOT NULL,
	`template_version` text NOT NULL,
	`snapshot` text NOT NULL,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`release_id`) REFERENCES `policy_releases`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`template_version`) REFERENCES `policy_templates`(`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `policy_presentations_actor_expiry` ON `policy_presentations` (`actor`,`expires_at`);--> statement-breakpoint
CREATE TABLE `policy_receipt_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`presentation_id` text NOT NULL,
	`actor` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_digest` text NOT NULL,
	`response` text NOT NULL,
	`recorded_at` text NOT NULL,
	FOREIGN KEY (`presentation_id`) REFERENCES `policy_presentations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `policy_batch_actor_key` ON `policy_receipt_batches` (`actor`,`idempotency_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `policy_batch_presentation` ON `policy_receipt_batches` (`presentation_id`);--> statement-breakpoint
CREATE TABLE `policy_releases` (
	`id` text PRIMARY KEY NOT NULL,
	`documents` text NOT NULL,
	`published_at` text,
	CONSTRAINT "policy_release_json" CHECK(json_valid("policy_releases"."documents"))
);
--> statement-breakpoint
CREATE TABLE `policy_requirements` (
	`purpose` text PRIMARY KEY NOT NULL,
	`generation` integer NOT NULL,
	`release_id` text,
	`template_version` text,
	FOREIGN KEY (`release_id`) REFERENCES `policy_releases`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`template_version`) REFERENCES `policy_templates`(`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `policy_templates` (
	`version` text PRIMARY KEY NOT NULL,
	`purpose` text NOT NULL,
	`content` text NOT NULL,
	CONSTRAINT "policy_template_json" CHECK(json_valid("policy_templates"."content"))
);

--> statement-breakpoint
CREATE TRIGGER policy_releases_no_update BEFORE UPDATE ON policy_releases BEGIN SELECT RAISE(ABORT, 'Policy history is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER policy_releases_no_delete BEFORE DELETE ON policy_releases BEGIN SELECT RAISE(ABORT, 'Policy history is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER policy_templates_no_update BEFORE UPDATE ON policy_templates BEGIN SELECT RAISE(ABORT, 'Policy history is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER policy_templates_no_delete BEFORE DELETE ON policy_templates BEGIN SELECT RAISE(ABORT, 'Policy history is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER policy_presentations_no_update BEFORE UPDATE ON policy_presentations BEGIN SELECT RAISE(ABORT, 'Policy history is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER policy_presentations_no_delete BEFORE DELETE ON policy_presentations BEGIN SELECT RAISE(ABORT, 'Policy history is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER policy_receipt_batches_no_update BEFORE UPDATE ON policy_receipt_batches BEGIN SELECT RAISE(ABORT, 'Policy history is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER policy_receipt_batches_no_delete BEFORE DELETE ON policy_receipt_batches BEGIN SELECT RAISE(ABORT, 'Policy history is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER policy_document_receipts_no_update BEFORE UPDATE ON policy_document_receipts BEGIN SELECT RAISE(ABORT, 'Policy history is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER policy_document_receipts_no_delete BEFORE DELETE ON policy_document_receipts BEGIN SELECT RAISE(ABORT, 'Policy history is immutable'); END;

--> statement-breakpoint
CREATE TRIGGER policy_requirements_insert_guard BEFORE INSERT ON policy_requirements
WHEN NEW.purpose NOT IN ('account','creator') OR NEW.generation<>1
 OR ((NEW.release_id IS NULL) <> (NEW.template_version IS NULL))
 OR (NEW.release_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM policy_releases l JOIN policy_templates t ON t.version=NEW.template_version WHERE l.id=NEW.release_id AND l.published_at IS NOT NULL AND t.purpose=NEW.purpose))
BEGIN SELECT RAISE(ABORT, 'Invalid policy requirement'); END;
--> statement-breakpoint
CREATE TRIGGER policy_requirements_update_guard BEFORE UPDATE ON policy_requirements
WHEN NEW.purpose<>OLD.purpose OR NEW.generation<>OLD.generation+1
 OR ((NEW.release_id IS NULL) <> (NEW.template_version IS NULL))
 OR (NEW.release_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM policy_releases l JOIN policy_templates t ON t.version=NEW.template_version WHERE l.id=NEW.release_id AND l.published_at IS NOT NULL AND t.purpose=NEW.purpose))
BEGIN SELECT RAISE(ABORT, 'Invalid policy requirement generation'); END;
--> statement-breakpoint
CREATE TRIGGER policy_requirements_no_delete BEFORE DELETE ON policy_requirements BEGIN SELECT RAISE(ABORT, 'Disable requirements using a new generation'); END;
--> statement-breakpoint
CREATE TRIGGER policy_batch_guard BEFORE INSERT ON policy_receipt_batches
WHEN NOT EXISTS (SELECT 1 FROM policy_presentations p JOIN policy_requirements r ON r.purpose=p.purpose
 WHERE p.id=NEW.presentation_id AND p.actor=NEW.actor AND p.generation=r.generation AND p.release_id=r.release_id AND p.template_version=r.template_version
 AND p.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')
 AND json_extract(NEW.response,'$.presentationId')=p.id AND json_extract(NEW.response,'$.accountUserId')=p.actor
 AND json_extract(NEW.response,'$.templateVersion')=p.template_version
 AND json_array_length(NEW.response,'$.receipts')=json_array_length(p.snapshot,'$.documents')
 AND NOT EXISTS (SELECT 1 FROM json_each(p.snapshot,'$.documents') d WHERE
  (SELECT count(*) FROM json_each(NEW.response,'$.receipts') x
   WHERE json_extract(x.value,'$.documentKey')=json_extract(d.value,'$.documentKey')
    AND json_extract(x.value,'$.version')=json_extract(d.value,'$.version')
    AND json_extract(x.value,'$.sha256')=json_extract(d.value,'$.sha256')
    AND json_extract(x.value,'$.action')=json_extract(d.value,'$.action')
    AND json_extract(x.value,'$.recordedAt')=NEW.recorded_at)<>1))
BEGIN SELECT RAISE(ABORT, 'Policy batch must be complete and current'); END;
--> statement-breakpoint
CREATE TRIGGER policy_batch_documents AFTER INSERT ON policy_receipt_batches BEGIN
 INSERT INTO policy_document_receipts (id,batch_id,document_key,version,sha256,action,recorded_at)
 SELECT json_extract(value,'$.id'),NEW.id,json_extract(value,'$.documentKey'),json_extract(value,'$.version'),json_extract(value,'$.sha256'),json_extract(value,'$.action'),NEW.recorded_at FROM json_each(NEW.response,'$.receipts');
END;
--> statement-breakpoint
CREATE TRIGGER policy_document_receipt_guard BEFORE INSERT ON policy_document_receipts
WHEN NOT EXISTS (SELECT 1 FROM policy_receipt_batches b, json_each(b.response,'$.receipts') x
 WHERE b.id=NEW.batch_id AND json_extract(x.value,'$.id')=NEW.id AND json_extract(x.value,'$.documentKey')=NEW.document_key
 AND json_extract(x.value,'$.version')=NEW.version AND json_extract(x.value,'$.sha256')=NEW.sha256
 AND json_extract(x.value,'$.action')=NEW.action AND b.recorded_at=NEW.recorded_at)
BEGIN SELECT RAISE(ABORT, 'Receipt must match immutable batch'); END;

--> statement-breakpoint
CREATE TRIGGER policy_releases_no_replace BEFORE INSERT ON policy_releases WHEN EXISTS (SELECT 1 FROM policy_releases WHERE id=NEW.id) BEGIN SELECT RAISE(ABORT, 'Policy history cannot be replaced'); END;

--> statement-breakpoint
CREATE TRIGGER policy_templates_no_replace BEFORE INSERT ON policy_templates WHEN EXISTS (SELECT 1 FROM policy_templates WHERE version=NEW.version) BEGIN SELECT RAISE(ABORT, 'Policy history cannot be replaced'); END;

--> statement-breakpoint
CREATE TRIGGER policy_presentations_no_replace BEFORE INSERT ON policy_presentations WHEN EXISTS (SELECT 1 FROM policy_presentations WHERE id=NEW.id) BEGIN SELECT RAISE(ABORT, 'Policy history cannot be replaced'); END;

--> statement-breakpoint
CREATE TRIGGER policy_receipt_batches_no_replace BEFORE INSERT ON policy_receipt_batches WHEN EXISTS (SELECT 1 FROM policy_receipt_batches WHERE id=NEW.id) BEGIN SELECT RAISE(ABORT, 'Policy history cannot be replaced'); END;

--> statement-breakpoint
CREATE TRIGGER policy_document_receipts_no_replace BEFORE INSERT ON policy_document_receipts WHEN EXISTS (SELECT 1 FROM policy_document_receipts WHERE id=NEW.id) BEGIN SELECT RAISE(ABORT, 'Policy history cannot be replaced'); END;

--> statement-breakpoint
CREATE TRIGGER policy_requirements_no_replace BEFORE INSERT ON policy_requirements
WHEN EXISTS (SELECT 1 FROM policy_requirements WHERE purpose=NEW.purpose)
BEGIN SELECT RAISE(ABORT, 'Update policy requirements with a new generation'); END;
--> statement-breakpoint
CREATE TRIGGER policy_batch_no_unique_replace BEFORE INSERT ON policy_receipt_batches
WHEN EXISTS (SELECT 1 FROM policy_receipt_batches WHERE presentation_id=NEW.presentation_id OR (actor=NEW.actor AND idempotency_key=NEW.idempotency_key))
BEGIN SELECT RAISE(ABORT, 'Policy batch cannot be replaced'); END;
--> statement-breakpoint
CREATE TRIGGER policy_document_no_unique_replace BEFORE INSERT ON policy_document_receipts
WHEN EXISTS (SELECT 1 FROM policy_document_receipts WHERE batch_id=NEW.batch_id AND document_key=NEW.document_key)
BEGIN SELECT RAISE(ABORT, 'Policy receipt cannot be replaced'); END;

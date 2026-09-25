-- Explicit TNGo routing evidence. Existing manufacturer enquiries are not backfilled.
CREATE TABLE `tngo_enquiry_routing` (
  `organization_id` text NOT NULL REFERENCES `organizations`(`id`),
  `enquiry_id` text NOT NULL REFERENCES `brand_enquiries`(`id`),
  `enquiry_version` integer NOT NULL,
  `schema_version` integer NOT NULL DEFAULT 1,
  `destination` text NOT NULL,
  `route_id` text NOT NULL,
  `consent_confirmed` integer NOT NULL,
  `recorded_at` text NOT NULL,
  `source_request_sha256` text NOT NULL,
  `audit_event_id` text NOT NULL REFERENCES `audit_events`(`id`),
  PRIMARY KEY (`organization_id`, `enquiry_id`, `enquiry_version`),
  CONSTRAINT `tngo_enquiry_routing_org_check` CHECK (`organization_id` = 'org_tngo'),
  CONSTRAINT `tngo_enquiry_routing_version_check` CHECK (typeof(`enquiry_version`) = 'integer' AND `enquiry_version` > 0),
  CONSTRAINT `tngo_enquiry_routing_schema_check` CHECK (`schema_version` = 1),
  CONSTRAINT `tngo_enquiry_routing_destination_check` CHECK (`destination` = 'tngo'),
  CONSTRAINT `tngo_enquiry_routing_route_check` CHECK (length(`route_id`) BETWEEN 1 AND 128),
  CONSTRAINT `tngo_enquiry_routing_consent_check` CHECK (`consent_confirmed` = 1),
  CONSTRAINT `tngo_enquiry_routing_hash_check` CHECK (length(`source_request_sha256`) = 64 AND `source_request_sha256` NOT GLOB '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tngo_enquiry_routing_audit_unique` ON `tngo_enquiry_routing` (`audit_event_id`);

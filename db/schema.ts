import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const createdAt = () =>
  text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`);
const updatedAt = () =>
  text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`);

export const organizations = sqliteTable(
  "organizations",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("active"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("organizations_slug_unique").on(table.slug)],
);

export const organizationMemberships = sqliteTable(
  "organization_memberships",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userEmail: text("user_email").notNull(),
    role: text("role").notNull(),
    status: text("status").notNull().default("active"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("organization_memberships_org_user_unique").on(
      table.organizationId,
      table.userEmail,
    ),
  ],
);

export const channels = sqliteTable(
  "channels",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    channelType: text("channel_type").notNull(),
    verificationStatus: text("verification_status").notNull().default("pending"),
    publishingStatus: text("publishing_status").notNull().default("draft"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("channels_org_slug_unique").on(table.organizationId, table.slug),
    index("channels_org_idx").on(table.organizationId),
  ],
);

export const programmes = sqliteTable(
  "programmes",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    synopsis: text("synopsis").notNull().default(""),
    classification: text("classification").notNull(),
    status: text("status").notNull().default("draft"),
    rightsConfirmed: integer("rights_confirmed", { mode: "boolean" })
      .notNull()
      .default(false),
    disclosure: text("disclosure").notNull().default(""),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("programmes_channel_slug_unique").on(table.channelId, table.slug),
    index("programmes_org_status_idx").on(table.organizationId, table.status),
  ],
);

export const episodes = sqliteTable(
  "episodes",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    programmeId: text("programme_id")
      .notNull()
      .references(() => programmes.id, { onDelete: "restrict" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    seasonNumber: integer("season_number"),
    episodeNumber: integer("episode_number"),
    status: text("status").notNull().default("draft"),
    publishedRevisionId: text("published_revision_id"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("episodes_programme_slug_unique").on(table.programmeId, table.slug),
    index("episodes_org_status_idx").on(table.organizationId, table.status),
  ],
);

export const mediaAssets = sqliteTable(
  "media_assets",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("initiated"),
    archiveProvider: text("archive_provider").notNull().default("unconfigured"),
    storageKey: text("storage_key"),
    videoProvider: text("video_provider"),
    providerAssetId: text("provider_asset_id"),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size"),
    sha256: text("sha256"),
    durationMs: integer("duration_ms"),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("media_assets_org_status_idx").on(table.organizationId, table.status)],
);

export const contentRevisions = sqliteTable(
  "content_revisions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    revisionNumber: integer("revision_number").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    snapshotSha256: text("snapshot_sha256").notNull(),
    status: text("status").notNull().default("draft"),
    createdBy: text("created_by").notNull(),
    submittedAt: text("submitted_at"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("content_revisions_subject_number_unique").on(
      table.organizationId,
      table.subjectType,
      table.subjectId,
      table.revisionNumber,
    ),
  ],
);

export const editorialDecisions = sqliteTable(
  "editorial_decisions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    revisionId: text("revision_id")
      .notNull()
      .references(() => contentRevisions.id, { onDelete: "restrict" }),
    reviewerEmail: text("reviewer_email").notNull(),
    decision: text("decision").notNull(),
    reasonCodesJson: text("reason_codes_json").notNull().default("[]"),
    notes: text("notes").notNull().default(""),
    createdAt: createdAt(),
  },
  (table) => [index("editorial_decisions_revision_idx").on(table.revisionId)],
);

export const liveEvents = sqliteTable(
  "live_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    scheduledStart: text("scheduled_start").notNull(),
    scheduledEnd: text("scheduled_end"),
    status: text("status").notNull().default("draft"),
    ingestProvider: text("ingest_provider"),
    providerInputId: text("provider_input_id"),
    ingestSecretRef: text("ingest_secret_ref"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("live_events_org_status_idx").on(table.organizationId, table.status)],
);

export const distributionDestinations = sqliteTable(
  "distribution_destinations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    provider: text("provider").notNull(),
    authMode: text("auth_mode").notNull(),
    status: text("status").notNull().default("not_connected"),
    configSecretRef: text("config_secret_ref"),
    policyMode: text("policy_mode").notNull().default("manual_review"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("distribution_destinations_org_provider_unique").on(
      table.organizationId,
      table.provider,
    ),
  ],
);

export const liveEventDestinations = sqliteTable(
  "live_event_destinations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    liveEventId: text("live_event_id")
      .notNull()
      .references(() => liveEvents.id, { onDelete: "cascade" }),
    destinationId: text("destination_id")
      .notNull()
      .references(() => distributionDestinations.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("disabled"),
    policyDecision: text("policy_decision").notNull().default("pending"),
    providerJobId: text("provider_job_id"),
    lastErrorCode: text("last_error_code"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("live_event_destinations_event_target_unique").on(
      table.liveEventId,
      table.destinationId,
    ),
  ],
);

export const auditEvents = sqliteTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    actorEmail: text("actor_email").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    requestId: text("request_id").notNull(),
    payloadJson: text("payload_json").notNull().default("{}"),
    occurredAt: createdAt(),
  },
  (table) => [
    index("audit_events_org_occurred_idx").on(table.organizationId, table.occurredAt),
  ],
);

export const providerWebhookReceipts = sqliteTable(
  "provider_webhook_receipts",
  {
    id: text("id").primaryKey(),
    provider: text("provider").notNull(),
    providerEventId: text("provider_event_id").notNull(),
    payloadSha256: text("payload_sha256").notNull(),
    status: text("status").notNull().default("received"),
    receivedAt: createdAt(),
    processedAt: text("processed_at"),
  },
  (table) => [
    uniqueIndex("provider_webhooks_provider_event_unique").on(
      table.provider,
      table.providerEventId,
    ),
  ],
);

export const outboxEvents = sqliteTable(
  "outbox_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    topic: text("topic").notNull(),
    aggregateType: text("aggregate_type").notNull(),
    aggregateId: text("aggregate_id").notNull(),
    payloadJson: text("payload_json").notNull(),
    availableAt: text("available_at").notNull(),
    attempts: integer("attempts").notNull().default(0),
    processedAt: text("processed_at"),
    createdAt: createdAt(),
  },
  (table) => [index("outbox_events_pending_idx").on(table.processedAt, table.availableAt)],
);

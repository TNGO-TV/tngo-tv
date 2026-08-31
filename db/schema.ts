import { sql } from "drizzle-orm";
import {
  check,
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

export const channelHierarchy = sqliteTable(
  "channel_hierarchy",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    parentChannelId: text("parent_channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    childChannelId: text("child_channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    position: integer("position").notNull().default(0),
    status: text("status").notNull().default("active"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("channel_hierarchy_child_unique").on(table.childChannelId),
    uniqueIndex("channel_hierarchy_parent_position_unique").on(
      table.parentChannelId,
      table.position,
    ),
    index("channel_hierarchy_parent_status_idx").on(
      table.parentChannelId,
      table.status,
    ),
    check(
      "channel_hierarchy_no_self_parent",
      sql`${table.parentChannelId} <> ${table.childChannelId}`,
    ),
  ],
);

export const channelRelationshipDisclosures = sqliteTable(
  "channel_relationship_disclosures",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    disclosureKind: text("disclosure_kind").notNull(),
    disclosureText: text("disclosure_text").notNull(),
    legalEntityName: text("legal_entity_name"),
    version: integer("version").notNull().default(1),
    status: text("status").notNull().default("active"),
    recordedBy: text("recorded_by").notNull(),
    effectiveFrom: text("effective_from").notNull(),
    effectiveTo: text("effective_to"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("channel_relationship_version_unique").on(
      table.channelId,
      table.disclosureKind,
      table.version,
    ),
    index("channel_relationship_active_idx").on(table.channelId, table.status),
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
    streamAccessPolicy: text("stream_access_policy").notNull().default("unverified"),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size"),
    sha256: text("sha256"),
    durationMs: integer("duration_ms"),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("media_assets_org_status_idx").on(table.organizationId, table.status),
    uniqueIndex("media_assets_video_provider_asset_unique")
      .on(table.videoProvider, table.providerAssetId)
      .where(sql`${table.providerAssetId} IS NOT NULL`),
  ],
);

export const partnerMessages = sqliteTable(
  "partner_messages",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    internalName: text("internal_name").notNull(),
    partnerName: text("partner_name").notNull(),
    disclosureLabel: text("disclosure_label").notNull().default("partner_message"),
    headline: text("headline").notNull(),
    body: text("body").notNull().default(""),
    ctaLabel: text("cta_label").notNull().default(""),
    desktopAssetId: text("desktop_asset_id").references(() => mediaAssets.id, {
      onDelete: "restrict",
    }),
    altText: text("alt_text").notNull().default(""),
    destinationUrl: text("destination_url"),
    destinationHost: text("destination_host"),
    slotKey: text("slot_key").notNull(),
    position: integer("position").notNull().default(0),
    presentationTheme: text("presentation_theme").notNull().default("signal"),
    status: text("status").notNull().default("draft"),
    startsAt: text("starts_at"),
    endsAt: text("ends_at"),
    createIdempotencyKey: text("create_idempotency_key").notNull(),
    createRequestSha256: text("create_request_sha256").notNull(),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: text("archived_at"),
    deletedAt: text("deleted_at"),
  },
  (table) => [
    check(
      "partner_messages_disclosure_check",
      sql`${table.disclosureLabel} IN ('partner_message', 'presented_by', 'tngo_house_message')`,
    ),
    check(
      "partner_messages_slot_check",
      sql`${table.slotKey} IN ('home_after_origin', 'home_after_hunting', 'home_before_events')`,
    ),
    check(
      "partner_messages_theme_check",
      sql`${table.presentationTheme} IN ('signal', 'field', 'studio')`,
    ),
    check(
      "partner_messages_status_check",
      sql`${table.status} IN ('draft', 'scheduled', 'active', 'paused', 'archived', 'deleted')`,
    ),
    check("partner_messages_position_check", sql`${table.position} >= 0`),
    check("partner_messages_version_check", sql`${table.version} >= 1`),
    uniqueIndex("partner_messages_creator_idempotency_unique").on(
      table.organizationId,
      table.createdBy,
      table.createIdempotencyKey,
    ),
    index("partner_messages_live_slot_idx").on(
      table.organizationId,
      table.slotKey,
      table.status,
      table.position,
    ),
  ],
);

export const partnerEvents = sqliteTable(
  "partner_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    messageId: text("message_id")
      .notNull()
      .references(() => partnerMessages.id, { onDelete: "restrict" }),
    messageVersion: integer("message_version").notNull(),
    slotKey: text("slot_key").notNull(),
    eventType: text("event_type").notNull(),
    pagePath: text("page_path").notNull().default("/"),
    requestId: text("request_id").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "partner_events_type_check",
      sql`${table.eventType} IN ('impression', 'click')`,
    ),
    uniqueIndex("partner_events_dedupe_unique").on(table.dedupeKey),
    index("partner_events_message_created_idx").on(
      table.messageId,
      table.eventType,
      table.createdAt,
    ),
  ],
);

export const officialChannelMedia = sqliteTable(
  "official_channel_media",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    sourceProvider: text("source_provider").notNull().default("google_drive"),
    sourceFileId: text("source_file_id").notNull(),
    sourcePath: text("source_path").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    mediaKind: text("media_kind").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size"),
    width: integer("width"),
    height: integer("height"),
    rotationDegrees: integer("rotation_degrees").notNull().default(0),
    orientation: text("orientation").notNull().default("unknown"),
    durationMs: integer("duration_ms"),
    collection: text("collection").notNull().default("Official channel"),
    localPreviewPath: text("local_preview_path"),
    archiveAssetId: text("archive_asset_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    inclusionStatus: text("inclusion_status").notNull().default("included_private"),
    releaseStatus: text("release_status").notNull().default("draft_only"),
    automaticPublish: integer("automatic_publish", { mode: "boolean" })
      .notNull()
      .default(false),
    automaticSyndication: integer("automatic_syndication", { mode: "boolean" })
      .notNull()
      .default(false),
    releaseVersion: integer("release_version").notNull().default(1),
    publicApprovedAt: text("public_approved_at"),
    publicApprovedBy: text("public_approved_by"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("official_channel_media_source_unique").on(
      table.channelId,
      table.sourceProvider,
      table.sourceFileId,
    ),
    index("official_channel_media_channel_status_idx").on(
      table.channelId,
      table.inclusionStatus,
      table.sortOrder,
    ),
    index("official_channel_media_archive_asset_idx").on(table.archiveAssetId),
    uniqueIndex("official_channel_media_archive_asset_unique")
      .on(table.archiveAssetId)
      .where(sql`${table.archiveAssetId} IS NOT NULL`),
  ],
);

export const officialChannelMediaPresentation = sqliteTable(
  "official_channel_media_presentation",
  {
    mediaId: text("media_id")
      .primaryKey()
      .references(() => officialChannelMedia.id, { onDelete: "cascade" }),
    cardArtworkPath: text("card_artwork_path").notNull(),
    channelSection: text("channel_section").notNull(),
    artworkDisclosure: text("artwork_disclosure")
      .notNull()
      .default("Brand-supplied channel artwork"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("official_media_presentation_section_idx").on(table.channelSection)],
);

export const officialChannelMediaPlayback = sqliteTable(
  "official_channel_media_playback",
  {
    mediaId: text("media_id")
      .primaryKey()
      .references(() => officialChannelMedia.id, { onDelete: "cascade" }),
    playbackStatus: text("playback_status").notNull().default("awaiting_private_archive"),
    previewPath: text("preview_path"),
    sourceKind: text("source_kind").notNull().default("none"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
);

export const brandEnquiries = sqliteTable(
  "brand_enquiries",
  {
    id: text("id").primaryKey(),
    publicReference: text("public_reference").notNull(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    recipientLabel: text("recipient_label").notNull(),
    recipientEmail: text("recipient_email").notNull(),
    senderName: text("sender_name").notNull(),
    replyEmail: text("reply_email").notNull(),
    country: text("country").notNull().default(""),
    subject: text("subject").notNull(),
    message: text("message").notNull(),
    messageSha256: text("message_sha256").notNull(),
    createIdempotencyKey: text("create_idempotency_key").notNull(),
    createRequestSha256: text("create_request_sha256").notNull(),
    status: text("status").notNull().default("new"),
    version: integer("version").notNull().default(1),
    handledBy: text("handled_by"),
    handledAt: text("handled_at"),
    consentConfirmed: integer("consent_confirmed", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("brand_enquiries_public_reference_unique").on(table.publicReference),
    uniqueIndex("brand_enquiries_create_idempotency_unique").on(
      table.organizationId,
      table.createIdempotencyKey,
    ),
    index("brand_enquiries_channel_status_created_idx").on(
      table.channelId,
      table.status,
      table.createdAt,
    ),
    index("brand_enquiries_reply_created_idx").on(table.replyEmail, table.createdAt),
    check(
      "brand_enquiries_status_check",
      sql`${table.status} IN ('new', 'reviewed', 'forwarded', 'closed', 'spam')`,
    ),
  ],
);

export const mediaUploads = sqliteTable(
  "media_uploads",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    targetMediaId: text("target_media_id").references(() => officialChannelMedia.id, {
      onDelete: "restrict",
    }),
    assetId: text("asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    programmeId: text("programme_id").references(() => programmes.id, {
      onDelete: "set null",
    }),
    episodeId: text("episode_id").references(() => episodes.id, {
      onDelete: "set null",
    }),
    initiatedBy: text("initiated_by").notNull(),
    intakeSource: text("intake_source").notNull().default("owner_assisted"),
    idempotencyKey: text("idempotency_key").notNull(),
    initiationRequestSha256: text("initiation_request_sha256").notNull(),
    manufacturerName: text("manufacturer_name").notNull(),
    title: text("title").notNull(),
    synopsis: text("synopsis").notNull().default(""),
    originLabel: text("origin_label").notNull().default("manufacturer_published"),
    contentCategory: text("content_category").notNull(),
    modelNamesJson: text("model_names_json").notNull().default("[]"),
    language: text("language").notNull().default("en"),
    rightsOwner: text("rights_owner").notNull(),
    rightsConfirmed: integer("rights_confirmed", { mode: "boolean" })
      .notNull()
      .default(false),
    musicRightsStatus: text("music_rights_status").notNull().default("unconfirmed"),
    territory: text("territory").notNull().default("worldwide"),
    commercialDisclosure: text("commercial_disclosure").notNull().default(""),
    publicReleaseConfirmed: integer("public_release_confirmed", { mode: "boolean" })
      .notNull()
      .default(false),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    clientFingerprintSha256: text("client_fingerprint_sha256").notNull(),
    partSize: integer("part_size").notNull(),
    totalParts: integer("total_parts").notNull(),
    uploadedBytes: integer("uploaded_bytes").notNull().default(0),
    storageKey: text("storage_key").notNull(),
    providerUploadId: text("provider_upload_id").notNull(),
    activePartNumber: integer("active_part_number"),
    activePartClaim: text("active_part_claim"),
    activePartClaimedAt: text("active_part_claimed_at"),
    status: text("status").notNull().default("initiated"),
    clientSha256: text("client_sha256"),
    integrityManifestSha256: text("integrity_manifest_sha256"),
    archiveEtag: text("archive_etag"),
    archiveVerificationStatus: text("archive_verification_status")
      .notNull()
      .default("pending"),
    archiveVerificationClaim: text("archive_verification_claim"),
    archiveVerificationClaimedAt: text("archive_verification_claimed_at"),
    archiveVerifiedAt: text("archive_verified_at"),
    failureCode: text("failure_code"),
    expiresAt: text("expires_at").notNull(),
    completedAt: text("completed_at"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("media_uploads_asset_unique").on(table.assetId),
    uniqueIndex("media_uploads_provider_upload_unique").on(table.providerUploadId),
    uniqueIndex("media_uploads_storage_key_unique").on(table.storageKey),
    uniqueIndex("media_uploads_idempotency_unique").on(
      table.organizationId,
      table.initiatedBy,
      table.idempotencyKey,
    ),
    index("media_uploads_org_status_idx").on(table.organizationId, table.status),
    index("media_uploads_status_expiry_idx").on(table.status, table.expiresAt),
    index("media_uploads_channel_created_idx").on(table.channelId, table.createdAt),
    index("media_uploads_target_created_idx").on(table.targetMediaId, table.createdAt),
    index("media_uploads_archive_verification_idx").on(
      table.organizationId,
      table.archiveVerificationStatus,
      table.updatedAt,
    ),
    uniqueIndex("media_uploads_target_open_unique")
      .on(table.targetMediaId)
      .where(
        sql`${table.targetMediaId} IS NOT NULL AND ${table.status} IN ('initiated', 'uploading', 'completing', 'uploaded_unverified', 'archive_validated', 'aborting')`,
      ),
  ],
);

export const mediaAssetEvents = sqliteTable(
  "media_asset_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    assetId: text("asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    uploadId: text("upload_id").references(() => mediaUploads.id, {
      onDelete: "restrict",
    }),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    actorEmail: text("actor_email").notNull(),
    reasonCode: text("reason_code").notNull(),
    payloadJson: text("payload_json").notNull().default("{}"),
    createdAt: createdAt(),
  },
  (table) => [
    index("media_asset_events_asset_created_idx").on(table.assetId, table.createdAt),
  ],
);

export const mediaRightsDeclarations = sqliteTable(
  "media_rights_declarations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    uploadId: text("upload_id")
      .notNull()
      .references(() => mediaUploads.id, { onDelete: "restrict" }),
    declarationVersion: integer("declaration_version").notNull().default(1),
    termsVersion: text("terms_version").notNull(),
    declarantEmail: text("declarant_email").notNull(),
    declarationJson: text("declaration_json").notNull(),
    declarationSha256: text("declaration_sha256").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("media_rights_upload_version_unique").on(
      table.uploadId,
      table.declarationVersion,
    ),
  ],
);

export const mediaUploadParts = sqliteTable(
  "media_upload_parts",
  {
    id: text("id").primaryKey(),
    uploadId: text("upload_id")
      .notNull()
      .references(() => mediaUploads.id, { onDelete: "restrict" }),
    partNumber: integer("part_number").notNull(),
    etag: text("etag").notNull(),
    sha256: text("sha256").notNull(),
    byteSize: integer("byte_size").notNull(),
    uploadedBy: text("uploaded_by").notNull(),
    archiveVerifiedAt: text("archive_verified_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("media_upload_parts_upload_number_unique").on(
      table.uploadId,
      table.partNumber,
    ),
    index("media_upload_parts_verification_idx").on(
      table.uploadId,
      table.archiveVerifiedAt,
      table.partNumber,
    ),
  ],
);

export const mediaProcessingJobs = sqliteTable(
  "media_processing_jobs",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    assetId: text("asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    jobType: text("job_type").notNull(),
    provider: text("provider").notNull().default("unconfigured"),
    status: text("status").notNull().default("queued"),
    inputStorageKey: text("input_storage_key").notNull(),
    outputPrefix: text("output_prefix").notNull(),
    profileJson: text("profile_json").notNull(),
    attempts: integer("attempts").notNull().default(0),
    lastErrorCode: text("last_error_code"),
    requestedBy: text("requested_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("media_processing_jobs_asset_type_unique").on(
      table.assetId,
      table.jobType,
    ),
    index("media_processing_jobs_status_created_idx").on(table.status, table.createdAt),
  ],
);

export const mediaBindings = sqliteTable(
  "media_bindings",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    assetId: text("asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    episodeId: text("episode_id")
      .notNull()
      .references(() => episodes.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    language: text("language").notNull().default("en"),
    ordinal: integer("ordinal").notNull().default(0),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("media_bindings_episode_role_language_unique").on(
      table.episodeId,
      table.role,
      table.language,
      table.ordinal,
    ),
    index("media_bindings_asset_idx").on(table.assetId),
  ],
);

export const deviceAuthorizations = sqliteTable(
  "device_authorizations",
  {
    id: text("id").primaryKey(),
    deviceCodeHash: text("device_code_hash").notNull(),
    userCodeHash: text("user_code_hash").notNull(),
    deviceTokenHash: text("device_token_hash").notNull(),
    deviceIdentifier: text("device_identifier").notNull(),
    platform: text("platform").notNull(),
    deviceName: text("device_name").notNull().default("TNGO TV device"),
    status: text("status").notNull().default("pending"),
    approvedBy: text("approved_by"),
    approvedAt: text("approved_at"),
    approvalMarker: text("approval_marker"),
    expiresAt: text("expires_at").notNull(),
    pollIntervalSeconds: integer("poll_interval_seconds").notNull().default(5),
    lastPolledAt: text("last_polled_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("device_authorizations_device_code_unique").on(table.deviceCodeHash),
    uniqueIndex("device_authorizations_user_code_unique").on(table.userCodeHash),
    index("device_authorizations_status_expiry_idx").on(table.status, table.expiresAt),
  ],
);

export const devices = sqliteTable(
  "devices",
  {
    id: text("id").primaryKey(),
    userEmail: text("user_email").notNull(),
    deviceIdentifier: text("device_identifier").notNull(),
    platform: text("platform").notNull(),
    deviceName: text("device_name").notNull(),
    tokenHash: text("token_hash").notNull(),
    status: text("status").notNull().default("active"),
    tokenExpiresAt: text("token_expires_at").notNull(),
    lastSeenAt: text("last_seen_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("devices_token_hash_unique").on(table.tokenHash),
    uniqueIndex("devices_user_identifier_unique").on(
      table.userEmail,
      table.deviceIdentifier,
    ),
    index("devices_user_status_idx").on(table.userEmail, table.status),
  ],
);

export const playbackSessions = sqliteTable(
  "playback_sessions",
  {
    id: text("id").primaryKey(),
    userEmail: text("user_email").notNull(),
    deviceId: text("device_id").references(() => devices.id, { onDelete: "set null" }),
    episodeId: text("episode_id")
      .notNull()
      .references(() => episodes.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: text("expires_at").notNull(),
    revokedAt: text("revoked_at"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("playback_sessions_token_hash_unique").on(table.tokenHash),
    index("playback_sessions_episode_expiry_idx").on(table.episodeId, table.expiresAt),
    index("playback_sessions_user_device_expiry_idx").on(
      table.userEmail,
      table.deviceId,
      table.expiresAt,
    ),
  ],
);

export const playbackProgress = sqliteTable(
  "playback_progress",
  {
    id: text("id").primaryKey(),
    userEmail: text("user_email").notNull(),
    episodeId: text("episode_id")
      .notNull()
      .references(() => episodes.id, { onDelete: "cascade" }),
    positionMs: integer("position_ms").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    completed: integer("completed", { mode: "boolean" }).notNull().default(false),
    lastEventId: text("last_event_id").notNull(),
    occurredAt: text("occurred_at").notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("playback_progress_user_episode_unique").on(
      table.userEmail,
      table.episodeId,
    ),
    uniqueIndex("playback_progress_event_unique").on(table.lastEventId),
  ],
);

export const playbackProgressEvents = sqliteTable(
  "playback_progress_events",
  {
    id: text("id").primaryKey(),
    userEmail: text("user_email").notNull(),
    episodeId: text("episode_id")
      .notNull()
      .references(() => episodes.id, { onDelete: "cascade" }),
    payloadSha256: text("payload_sha256").notNull(),
    occurredAt: text("occurred_at").notNull(),
    receivedAt: createdAt(),
  },
  (table) => [
    index("playback_progress_events_user_episode_idx").on(
      table.userEmail,
      table.episodeId,
    ),
  ],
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

export const driveIntakeSources = sqliteTable(
  "drive_intake_sources",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    provider: text("provider").notNull().default("google_drive"),
    rootFolderId: text("root_folder_id").notNull(),
    rootPath: text("root_path").notNull(),
    allowlistJson: text("allowlist_json").notNull(),
    exclusionsJson: text("exclusions_json").notNull(),
    accessMode: text("access_mode").notNull().default("read_only"),
    archiveVisibility: text("archive_visibility").notNull().default("private"),
    importedContentStatus: text("imported_content_status").notNull().default("draft_only"),
    automaticPublish: integer("automatic_publish", { mode: "boolean" })
      .notNull()
      .default(false),
    automaticSyndication: integer("automatic_syndication", { mode: "boolean" })
      .notNull()
      .default(false),
    status: text("status").notNull().default("configured"),
    manifestSha256: text("manifest_sha256"),
    manifestItemCount: integer("manifest_item_count").notNull().default(0),
    manifestBytes: integer("manifest_bytes").notNull().default(0),
    lastScannedAt: text("last_scanned_at"),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("drive_intake_sources_channel_root_unique").on(
      table.channelId,
      table.rootFolderId,
    ),
    index("drive_intake_sources_org_status_idx").on(table.organizationId, table.status),
  ],
);

export const driveIntakeRuns = sqliteTable(
  "drive_intake_runs",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => driveIntakeSources.id, { onDelete: "restrict" }),
    mode: text("mode").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("queued"),
    cursor: integer("cursor").notNull().default(0),
    discoveredItems: integer("discovered_items").notNull().default(0),
    classifiedItems: integer("classified_items").notNull().default(0),
    queuedItems: integer("queued_items").notNull().default(0),
    copiedItems: integer("copied_items").notNull().default(0),
    deduplicatedItems: integer("deduplicated_items").notNull().default(0),
    failedItems: integer("failed_items").notNull().default(0),
    lastErrorCode: text("last_error_code"),
    startedBy: text("started_by").notNull(),
    startedAt: text("started_at").notNull(),
    pausedAt: text("paused_at"),
    completedAt: text("completed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("drive_intake_runs_source_key_unique").on(
      table.sourceId,
      table.idempotencyKey,
    ),
    index("drive_intake_runs_source_status_idx").on(table.sourceId, table.status),
  ],
);

export const driveIntakeItems = sqliteTable(
  "drive_intake_items",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => driveIntakeSources.id, { onDelete: "restrict" }),
    sourceFileId: text("source_file_id").notNull(),
    sourcePath: text("source_path").notNull(),
    title: text("title").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size"),
    sourceModifiedAt: text("source_modified_at"),
    classification: text("classification").notNull(),
    collection: text("collection").notNull(),
    modelTagsJson: text("model_tags_json").notNull().default("[]"),
    dedupKey: text("dedup_key").notNull(),
    status: text("status").notNull().default("discovered"),
    archiveAssetId: text("archive_asset_id").references(() => mediaAssets.id, {
      onDelete: "restrict",
    }),
    draftEntityType: text("draft_entity_type"),
    draftEntityId: text("draft_entity_id"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastErrorCode: text("last_error_code"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("drive_intake_items_source_file_unique").on(
      table.sourceId,
      table.sourceFileId,
    ),
    uniqueIndex("drive_intake_items_source_dedup_unique").on(
      table.sourceId,
      table.dedupKey,
    ),
    index("drive_intake_items_source_status_idx").on(table.sourceId, table.status),
    index("drive_intake_items_collection_idx").on(table.sourceId, table.collection),
  ],
);

export const driveIntakeEvents = sqliteTable(
  "drive_intake_events",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => driveIntakeSources.id, { onDelete: "restrict" }),
    runId: text("run_id")
      .notNull()
      .references(() => driveIntakeRuns.id, { onDelete: "restrict" }),
    itemId: text("item_id").references(() => driveIntakeItems.id, {
      onDelete: "restrict",
    }),
    eventType: text("event_type").notNull(),
    payloadJson: text("payload_json").notNull().default("{}"),
    actorEmail: text("actor_email").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("drive_intake_events_run_created_idx").on(table.runId, table.createdAt),
    index("drive_intake_events_item_created_idx").on(table.itemId, table.createdAt),
  ],
);

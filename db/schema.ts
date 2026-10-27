import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  sqliteView,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const createdAt = () =>
  text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`);
const updatedAt = () =>
  text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`);

export const brandChannelFollows = sqliteTable("brand_channel_follows", {
  organizationId: text("organization_id").notNull().default("org_tngo"),
  channelId: text("channel_id").notNull().references(() => channels.id, { onDelete: "cascade" }),
  accountUserId: text("account_user_id").notNull(),
  createdAt: createdAt(),
}, table => [
  primaryKey({ columns: [table.organizationId, table.channelId, table.accountUserId] }),
  index("brand_channel_follows_account").on(table.accountUserId, table.organizationId),
  check("brand_channel_follows_org", sql`${table.organizationId} = 'org_tngo'`),
  check("brand_channel_follows_account", sql`${table.accountUserId} GLOB 'clerk:user_*'`),
]);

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
    uniqueIndex("channels_org_id_unique").on(table.organizationId, table.id),
    index("channels_org_idx").on(table.organizationId),
  ],
);

export const channelStudioWorkspaces = sqliteTable(
  "channel_studio_workspaces",
  {
    channelId: text("channel_id")
      .primaryKey()
      .references(() => channels.id, { onDelete: "restrict" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("provisioning"),
    templateKey: text("template_key").notNull().default("standard_channel_v1"),
    templateVersion: integer("template_version").notNull().default(1),
    termsVersion: text("terms_version").notNull(),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("channel_studio_workspaces_org_channel_unique").on(
      table.organizationId,
      table.channelId,
    ),
    index("channel_studio_workspaces_org_status_idx").on(
      table.organizationId,
      table.status,
    ),
    check(
      "channel_studio_workspaces_status_check",
      sql`${table.status} IN ('provisioning', 'active', 'suspended', 'retired')`,
    ),
    check(
      "channel_studio_workspaces_template_check",
      sql`${table.templateKey} = 'standard_channel_v1' AND ${table.templateVersion} >= 1`,
    ),
    check("channel_studio_workspaces_version_check", sql`${table.version} >= 1`),
  ],
);

export const channelInvitations = sqliteTable(
  "channel_invitations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    invitedEmail: text("invited_email").notNull(),
    role: text("role").notNull().default("brand_viewer"),
    tokenSha256: text("token_sha256").notNull(),
    status: text("status").notNull().default("pending"),
    expiresAt: text("expires_at").notNull(),
    invitedBy: text("invited_by").notNull(),
    acceptedBy: text("accepted_by"),
    acceptedAt: text("accepted_at"),
    revokedBy: text("revoked_by"),
    revokedAt: text("revoked_at"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("channel_invitations_token_unique").on(table.tokenSha256),
    uniqueIndex("channel_invitations_pending_email_unique")
      .on(table.channelId, table.invitedEmail)
      .where(sql`${table.status} = 'pending'`),
    index("channel_invitations_channel_status_expiry_idx").on(
      table.channelId,
      table.status,
      table.expiresAt,
    ),
    check(
      "channel_invitations_role_check",
      sql`${table.role} IN ('brand_admin', 'brand_editor', 'brand_viewer')`,
    ),
    check(
      "channel_invitations_status_check",
      sql`${table.status} IN ('pending', 'accepted', 'revoked', 'expired')`,
    ),
    check(
      "channel_invitations_email_normalized_check",
      sql`${table.invitedEmail} = lower(trim(${table.invitedEmail}))`,
    ),
    check(
      "channel_invitations_token_sha256_check",
      sql`length(${table.tokenSha256}) = 64 AND ${table.tokenSha256} = lower(${table.tokenSha256})`,
    ),
    check(
      "channel_invitations_resolution_check",
      sql`(
        ${table.status} = 'accepted' AND ${table.acceptedBy} = ${table.invitedEmail} AND ${table.acceptedAt} IS NOT NULL
        AND ${table.revokedBy} IS NULL AND ${table.revokedAt} IS NULL
      ) OR (
        ${table.status} = 'revoked' AND ${table.acceptedBy} IS NULL AND ${table.acceptedAt} IS NULL
        AND ${table.revokedBy} IS NOT NULL AND ${table.revokedAt} IS NOT NULL
      ) OR (
        ${table.status} IN ('pending', 'expired') AND ${table.acceptedBy} IS NULL AND ${table.acceptedAt} IS NULL
        AND ${table.revokedBy} IS NULL AND ${table.revokedAt} IS NULL
      )`,
    ),
  ],
);

export const channelMemberships = sqliteTable(
  "channel_memberships",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    userEmail: text("user_email").notNull(),
    accountUserId: text("account_user_id").notNull(),
    role: text("role").notNull().default("brand_viewer"),
    status: text("status").notNull().default("invited"),
    invitationId: text("invitation_id")
      .notNull()
      .references(() => channelInvitations.id, { onDelete: "restrict" }),
    invitedBy: text("invited_by").notNull(),
    invitedAt: text("invited_at").notNull(),
    activatedBy: text("activated_by"),
    activatedAt: text("activated_at"),
    suspendedBy: text("suspended_by"),
    suspendedAt: text("suspended_at"),
    revokedBy: text("revoked_by"),
    revokedAt: text("revoked_at"),
    revocationReason: text("revocation_reason"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("channel_memberships_open_user_unique")
      .on(table.channelId, table.userEmail)
      .where(sql`${table.status} IN ('invited', 'active', 'suspended')`),
    uniqueIndex("channel_memberships_open_account_unique")
      .on(table.channelId, table.accountUserId)
      .where(sql`${table.status} IN ('invited', 'active', 'suspended')`),
    uniqueIndex("channel_memberships_invitation_unique").on(table.invitationId),
    index("channel_memberships_user_status_idx").on(table.userEmail, table.status),
    index("channel_memberships_account_status_idx").on(table.accountUserId, table.status),
    index("channel_memberships_channel_status_idx").on(table.channelId, table.status),
    check(
      "channel_memberships_role_check",
      sql`${table.role} IN ('brand_admin', 'brand_editor', 'brand_viewer')`,
    ),
    check(
      "channel_memberships_status_check",
      sql`${table.status} IN ('invited', 'active', 'suspended', 'revoked')`,
    ),
    check(
      "channel_memberships_email_normalized_check",
      sql`${table.userEmail} = lower(trim(${table.userEmail}))`,
    ),
    check(
      "channel_memberships_account_user_id_check",
      sql`length(${table.accountUserId}) BETWEEN 1 AND 200 AND ${table.accountUserId} = trim(${table.accountUserId})`,
    ),
    check(
      "channel_memberships_activation_check",
      sql`${table.status} <> 'active' OR (${table.activatedBy} IS NOT NULL AND ${table.activatedAt} IS NOT NULL)`,
    ),
    check(
      "channel_memberships_suspension_check",
      sql`${table.status} <> 'suspended' OR (${table.suspendedBy} IS NOT NULL AND ${table.suspendedAt} IS NOT NULL)`,
    ),
    check(
      "channel_memberships_revocation_check",
      sql`${table.status} <> 'revoked' OR (${table.revokedBy} IS NOT NULL AND ${table.revokedAt} IS NOT NULL AND ${table.revocationReason} IS NOT NULL)`,
    ),
  ],
);

export const channelSocialLinks = sqliteTable(
  "channel_social_links",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    provider: text("provider").notNull(),
    label: text("label").notNull(),
    handle: text("handle").notNull().default(""),
    profileUrl: text("profile_url").notNull(),
    visibility: text("visibility").notNull().default("draft"),
    sortOrder: integer("sort_order").notNull().default(0),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("channel_social_links_channel_url_unique").on(
      table.channelId,
      table.profileUrl,
    ),
    index("channel_social_links_visibility_order_idx").on(
      table.channelId,
      table.visibility,
      table.sortOrder,
    ),
    check(
      "channel_social_links_provider_check",
      sql`${table.provider} IN ('website', 'youtube', 'facebook', 'instagram', 'x', 'tiktok', 'rumble', 'twitch', 'linkedin')`,
    ),
    check(
      "channel_social_links_visibility_check",
      sql`${table.visibility} IN ('draft', 'pending_review', 'public', 'hidden')`,
    ),
  ],
);

export const channelSecretVersions = sqliteTable(
  "channel_secret_versions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    purpose: text("purpose").notNull(),
    secretVersion: integer("secret_version").notNull(),
    algorithm: text("algorithm").notNull().default("AES-256-GCM"),
    kdf: text("kdf").notNull().default("HKDF-SHA-256"),
    keyVersion: integer("key_version").notNull(),
    kdfSalt: text("kdf_salt"),
    iv: text("iv"),
    aadSha256: text("aad_sha256").notNull(),
    ciphertext: text("ciphertext"),
    expiresAt: text("expires_at"),
    createdBy: text("created_by").notNull(),
    destroyedBy: text("destroyed_by"),
    destroyedAt: text("destroyed_at"),
    destructionReason: text("destruction_reason"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("channel_secret_versions_subject_version_unique").on(
      table.organizationId,
      table.channelId,
      table.subjectType,
      table.subjectId,
      table.purpose,
      table.secretVersion,
    ),
    index("channel_secret_versions_subject_idx").on(
      table.channelId,
      table.subjectType,
      table.subjectId,
      table.purpose,
    ),
    check(
      "channel_secret_versions_subject_type_check",
      sql`${table.subjectType} IN ('distribution_connection', 'distribution_destination', 'oauth_state', 'live_event')`,
    ),
    check(
      "channel_secret_versions_purpose_check",
      sql`${table.purpose} IN ('oauth_token_bundle', 'pkce_verifier', 'rtmp_stream_key', 'live_ingest_key')`,
    ),
    check(
      "channel_secret_versions_algorithm_check",
      sql`${table.algorithm} = 'AES-256-GCM' AND ${table.kdf} = 'HKDF-SHA-256'`,
    ),
    check(
      "channel_secret_versions_version_check",
      sql`${table.secretVersion} >= 1 AND ${table.keyVersion} >= 1`,
    ),
    check(
      "channel_secret_versions_aad_sha256_check",
      sql`length(${table.aadSha256}) = 64 AND ${table.aadSha256} = lower(${table.aadSha256})`,
    ),
    check(
      "channel_secret_versions_sealed_or_destroyed_check",
      sql`(
        ${table.ciphertext} IS NOT NULL AND ${table.kdfSalt} IS NOT NULL AND ${table.iv} IS NOT NULL
        AND ${table.destroyedBy} IS NULL AND ${table.destroyedAt} IS NULL AND ${table.destructionReason} IS NULL
      ) OR (
        ${table.ciphertext} IS NULL AND ${table.kdfSalt} IS NULL AND ${table.iv} IS NULL
        AND ${table.destroyedBy} IS NOT NULL AND ${table.destroyedAt} IS NOT NULL AND ${table.destructionReason} IS NOT NULL
      )`,
    ),
  ],
);

export const channelDistributionConnections = sqliteTable(
  "channel_distribution_connections",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    provider: text("provider").notNull(),
    displayName: text("display_name").notNull(),
    authMode: text("auth_mode").notNull(),
    status: text("status").notNull().default("not_connected"),
    externalAccountRef: text("external_account_ref"),
    externalAccountLabel: text("external_account_label"),
    profileUrl: text("profile_url"),
    scopesJson: text("scopes_json").notNull().default("[]"),
    capabilitiesJson: text("capabilities_json").notNull().default("[]"),
    currentSecretRef: text("current_secret_ref").references(() => channelSecretVersions.id, {
      onDelete: "restrict",
    }),
    tokenExpiresAt: text("token_expires_at"),
    lastVerifiedAt: text("last_verified_at"),
    lastErrorCode: text("last_error_code"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    revokedBy: text("revoked_by"),
    revokedAt: text("revoked_at"),
    revocationReason: text("revocation_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("channel_distribution_connections_channel_status_idx").on(
      table.channelId,
      table.status,
      table.provider,
    ),
    uniqueIndex("channel_distribution_connections_external_unique")
      .on(table.organizationId, table.provider, table.externalAccountRef)
      .where(sql`${table.externalAccountRef} IS NOT NULL`),
    check(
      "channel_distribution_connections_provider_check",
      sql`${table.provider} IN ('youtube', 'facebook', 'instagram', 'x', 'tiktok', 'rumble', 'twitch', 'custom_rtmp')`,
    ),
    check(
      "channel_distribution_connections_auth_mode_check",
      sql`${table.authMode} IN ('oauth', 'manual_live')`,
    ),
    check(
      "channel_distribution_connections_provider_auth_check",
      sql`(${table.provider} = 'custom_rtmp' AND ${table.authMode} = 'manual_live')
        OR (${table.provider} <> 'custom_rtmp' AND ${table.authMode} IN ('oauth', 'manual_live'))`,
    ),
    check(
      "channel_distribution_connections_status_check",
      sql`${table.status} IN ('not_connected', 'authorization_pending', 'connected', 'reauthorization_required', 'revocation_pending', 'error', 'revoked')`,
    ),
    check(
      "channel_distribution_connections_revocation_check",
      sql`${table.status} <> 'revoked' OR (${table.revokedBy} IS NOT NULL AND ${table.revokedAt} IS NOT NULL AND ${table.revocationReason} IS NOT NULL)`,
    ),
  ],
);

export const channelDistributionDestinations = sqliteTable(
  "channel_distribution_destinations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    connectionId: text("connection_id")
      .notNull()
      .references(() => channelDistributionConnections.id, { onDelete: "restrict" }),
    externalDestinationRef: text("external_destination_ref").notNull(),
    destinationType: text("destination_type").notNull(),
    displayName: text("display_name").notNull(),
    profileUrl: text("profile_url"),
    capabilitiesJson: text("capabilities_json").notNull().default("[]"),
    secretRef: text("secret_ref").references(() => channelSecretVersions.id, {
      onDelete: "restrict",
    }),
    status: text("status").notNull().default("draft"),
    lastVerifiedAt: text("last_verified_at"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("channel_distribution_destinations_external_unique").on(
      table.connectionId,
      table.externalDestinationRef,
    ),
    index("channel_distribution_destinations_status_idx").on(
      table.channelId,
      table.status,
      table.destinationType,
    ),
    check(
      "channel_distribution_destinations_type_check",
      sql`${table.destinationType} IN ('channel', 'page', 'profile', 'live_endpoint', 'custom_rtmp')`,
    ),
    check(
      "channel_distribution_destinations_status_check",
      sql`${table.status} IN ('draft', 'pending_review', 'ready', 'disabled', 'revoked')`,
    ),
  ],
);

export const channelOauthStates = sqliteTable(
  "channel_oauth_states",
  {
    id: text("id").primaryKey(),
    stateSha256: text("state_sha256").notNull(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    connectionId: text("connection_id")
      .notNull()
      .references(() => channelDistributionConnections.id, { onDelete: "restrict" }),
    provider: text("provider").notNull(),
    initiatedBy: text("initiated_by").notNull(),
    returnTo: text("return_to").notNull().default("/brand-studio"),
    pkceSecretRef: text("pkce_secret_ref").references(() => channelSecretVersions.id, {
      onDelete: "restrict",
    }),
    status: text("status").notNull().default("pending"),
    expiresAt: text("expires_at").notNull(),
    consumedAt: text("consumed_at"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("channel_oauth_states_hash_unique").on(table.stateSha256),
    index("channel_oauth_states_actor_expiry_idx").on(
      table.initiatedBy,
      table.status,
      table.expiresAt,
    ),
    check(
      "channel_oauth_states_provider_check",
      sql`${table.provider} IN ('youtube', 'facebook', 'instagram', 'x', 'tiktok', 'rumble', 'twitch')`,
    ),
    check(
      "channel_oauth_states_status_check",
      sql`${table.status} IN ('pending', 'consumed', 'expired', 'revoked')`,
    ),
    check(
      "channel_oauth_states_hash_check",
      sql`length(${table.stateSha256}) = 64 AND ${table.stateSha256} = lower(${table.stateSha256})`,
    ),
    check(
      "channel_oauth_states_consumed_check",
      sql`(${table.status} = 'consumed' AND ${table.consumedAt} IS NOT NULL)
        OR (${table.status} <> 'consumed' AND ${table.consumedAt} IS NULL)`,
    ),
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

export const academyInstructorProfiles = sqliteTable(
  "academy_instructor_profiles",
  {
    channelId: text("channel_id")
      .primaryKey()
      .references(() => channels.id, { onDelete: "restrict" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    headline: text("headline").notNull().default(""),
    biography: text("biography").notNull().default(""),
    credentialsJson: text("credentials_json").notNull().default("[]"),
    verificationStatus: text("verification_status").notNull().default("pending"),
    verificationEvidenceJson: text("verification_evidence_json"),
    verificationEvidenceSha256: text("verification_evidence_sha256"),
    verifiedBy: text("verified_by"),
    verifiedAt: text("verified_at"),
    status: text("status").notNull().default("draft"),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("academy_instructor_profiles_org_status_idx").on(
      table.organizationId,
      table.verificationStatus,
      table.status,
    ),
    check(
      "academy_instructor_profiles_credentials_json_check",
      sql`json_valid(${table.credentialsJson})`,
    ),
    check(
      "academy_instructor_profiles_verification_status_check",
      sql`${table.verificationStatus} IN ('pending', 'verified', 'rejected', 'suspended')`,
    ),
    check(
      "academy_instructor_profiles_status_check",
      sql`${table.status} IN ('draft', 'active', 'suspended', 'archived')`,
    ),
    check(
      "academy_instructor_profiles_verification_evidence_check",
      sql`
        (${table.verificationStatus} = 'pending'
          AND ${table.verificationEvidenceJson} IS NULL
          AND ${table.verificationEvidenceSha256} IS NULL
          AND ${table.verifiedBy} IS NULL
          AND ${table.verifiedAt} IS NULL)
        OR
        (${table.verificationStatus} <> 'pending'
          AND ${table.verificationEvidenceJson} IS NOT NULL
          AND json_valid(${table.verificationEvidenceJson})
          AND ${table.verificationEvidenceSha256} IS NOT NULL
          AND length(${table.verificationEvidenceSha256}) = 64
          AND ${table.verificationEvidenceSha256} = lower(${table.verificationEvidenceSha256})
          AND ${table.verificationEvidenceSha256} NOT GLOB '*[^0-9a-f]*'
          AND ${table.verifiedBy} IS NOT NULL
          AND ${table.verifiedAt} IS NOT NULL)
      `,
    ),
    check(
      "academy_instructor_profiles_active_check",
      sql`${table.status} <> 'active' OR ${table.verificationStatus} = 'verified'`,
    ),
    check("academy_instructor_profiles_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyCourses = sqliteTable(
  "academy_courses",
  {
    programmeId: text("programme_id")
      .primaryKey()
      .references(() => programmes.id, { onDelete: "restrict" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    academyChannelId: text("academy_channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    instructorChannelId: text("instructor_channel_id").references(() => channels.id, {
      onDelete: "restrict",
    }),
    shortDescription: text("short_description").notNull().default(""),
    description: text("description").notNull().default(""),
    outcomesJson: text("outcomes_json").notNull().default("[]"),
    audience: text("audience").notNull().default(""),
    prerequisites: text("prerequisites").notNull().default(""),
    essentials: text("essentials").notNull().default(""),
    recommendedTools: text("recommended_tools").notNull().default(""),
    level: text("level").notNull().default("all_levels"),
    accessModel: text("access_model").notNull().default("free"),
    paywallEnabled: integer("paywall_enabled", { mode: "boolean" }).notNull().default(true),
    priceMinor: integer("price_minor").notNull().default(0),
    currency: text("currency").notNull().default("ZAR"),
    coverAssetId: text("cover_asset_id").references(() => mediaAssets.id, {
      onDelete: "restrict",
    }),
    trailerAssetId: text("trailer_asset_id").references(() => mediaAssets.id, {
      onDelete: "restrict",
    }),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    status: text("status").notNull().default("draft"),
    reviewSnapshotJson: text("review_snapshot_json"),
    reviewSnapshotSha256: text("review_snapshot_sha256"),
    reviewEvidenceJson: text("review_evidence_json"),
    reviewEvidenceSha256: text("review_evidence_sha256"),
    submittedBy: text("submitted_by"),
    submittedAt: text("submitted_at"),
    reviewedBy: text("reviewed_by"),
    reviewedAt: text("reviewed_at"),
    publishEvidenceSha256: text("publish_evidence_sha256"),
    publishedBy: text("published_by"),
    publishedAt: text("published_at"),
    archivedBy: text("archived_by"),
    archivedAt: text("archived_at"),
    automaticPublish: integer("automatic_publish", { mode: "boolean" })
      .notNull()
      .default(false),
    automaticSyndication: integer("automatic_syndication", { mode: "boolean" })
      .notNull()
      .default(false),
    createIdempotencyKey: text("create_idempotency_key").notNull(),
    createRequestSha256: text("create_request_sha256").notNull(),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    lastMutationId: text("last_mutation_id"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("academy_courses_creator_idempotency_unique").on(
      table.organizationId,
      table.createdBy,
      table.createIdempotencyKey,
    ),
    index("academy_courses_channel_status_idx").on(
      table.academyChannelId,
      table.status,
      table.publishedAt,
    ),
    index("academy_courses_instructor_status_idx").on(
      table.instructorChannelId,
      table.status,
      table.updatedAt,
    ),
    check("academy_courses_outcomes_json_check", sql`json_valid(${table.outcomesJson})`),
    check(
      "academy_courses_level_check",
      sql`${table.level} IN ('all_levels', 'beginner', 'intermediate', 'advanced')`,
    ),
    check(
      "academy_courses_access_model_check",
      sql`${table.accessModel} IN ('free', 'paid', 'invitation')`,
    ),
    check(
      "academy_courses_price_check",
      sql`${table.priceMinor} >= 0
        AND (${table.accessModel} <> 'free' OR ${table.priceMinor} = 0)
        AND (${table.accessModel} <> 'paid' OR ${table.priceMinor} > 0)`,
    ),
    check(
      "academy_courses_currency_check",
      sql`length(${table.currency}) = 3
        AND ${table.currency} = upper(${table.currency})
        AND ${table.currency} NOT GLOB '*[^A-Z]*'`,
    ),
    check("academy_courses_duration_check", sql`${table.durationSeconds} >= 0`),
    check(
      "academy_courses_status_check",
      sql`${table.status} IN ('draft', 'pending_review', 'approved', 'published', 'archived')`,
    ),
    check(
      "academy_courses_review_lifecycle_check",
      sql`
        (${table.status} = 'draft'
          AND ${table.reviewSnapshotJson} IS NULL
          AND ${table.reviewSnapshotSha256} IS NULL
          AND ${table.reviewEvidenceJson} IS NULL
          AND ${table.reviewEvidenceSha256} IS NULL
          AND ${table.submittedBy} IS NULL
          AND ${table.submittedAt} IS NULL
          AND ${table.reviewedBy} IS NULL
          AND ${table.reviewedAt} IS NULL
          AND ${table.publishEvidenceSha256} IS NULL
          AND ${table.publishedBy} IS NULL
          AND ${table.publishedAt} IS NULL
          AND ${table.archivedBy} IS NULL
          AND ${table.archivedAt} IS NULL)
        OR
        (${table.status} = 'pending_review'
          AND ${table.reviewSnapshotJson} IS NOT NULL
          AND json_valid(${table.reviewSnapshotJson})
          AND ${table.reviewSnapshotSha256} IS NOT NULL
          AND ${table.submittedBy} IS NOT NULL
          AND ${table.submittedAt} IS NOT NULL
          AND ${table.reviewEvidenceJson} IS NULL
          AND ${table.reviewEvidenceSha256} IS NULL
          AND ${table.reviewedBy} IS NULL
          AND ${table.reviewedAt} IS NULL
          AND ${table.publishEvidenceSha256} IS NULL
          AND ${table.publishedBy} IS NULL
          AND ${table.publishedAt} IS NULL
          AND ${table.archivedBy} IS NULL
          AND ${table.archivedAt} IS NULL)
        OR
        (${table.status} = 'approved'
          AND ${table.reviewSnapshotJson} IS NOT NULL
          AND json_valid(${table.reviewSnapshotJson})
          AND ${table.reviewSnapshotSha256} IS NOT NULL
          AND ${table.reviewEvidenceJson} IS NOT NULL
          AND json_valid(${table.reviewEvidenceJson})
          AND ${table.reviewEvidenceSha256} IS NOT NULL
          AND ${table.submittedBy} IS NOT NULL
          AND ${table.submittedAt} IS NOT NULL
          AND ${table.reviewedBy} IS NOT NULL
          AND ${table.reviewedAt} IS NOT NULL
          AND ${table.publishEvidenceSha256} IS NULL
          AND ${table.publishedBy} IS NULL
          AND ${table.publishedAt} IS NULL
          AND ${table.archivedBy} IS NULL
          AND ${table.archivedAt} IS NULL)
        OR
        (${table.status} = 'published'
          AND ${table.reviewSnapshotJson} IS NOT NULL
          AND json_valid(${table.reviewSnapshotJson})
          AND ${table.reviewSnapshotSha256} IS NOT NULL
          AND ${table.reviewEvidenceJson} IS NOT NULL
          AND json_valid(${table.reviewEvidenceJson})
          AND ${table.reviewEvidenceSha256} IS NOT NULL
          AND ${table.submittedBy} IS NOT NULL
          AND ${table.submittedAt} IS NOT NULL
          AND ${table.reviewedBy} IS NOT NULL
          AND ${table.reviewedAt} IS NOT NULL
          AND ${table.publishEvidenceSha256} IS NOT NULL
          AND ${table.publishedBy} IS NOT NULL
          AND ${table.publishedAt} IS NOT NULL
          AND ${table.archivedBy} IS NULL
          AND ${table.archivedAt} IS NULL)
        OR
        (${table.status} = 'archived'
          AND ${table.archivedBy} IS NOT NULL
          AND ${table.archivedAt} IS NOT NULL)
      `,
    ),
    check(
      "academy_courses_hashes_check",
      sql`
        length(${table.createRequestSha256}) = 64
        AND ${table.createRequestSha256} = lower(${table.createRequestSha256})
        AND ${table.createRequestSha256} NOT GLOB '*[^0-9a-f]*'
        AND (${table.reviewSnapshotSha256} IS NULL OR (
          length(${table.reviewSnapshotSha256}) = 64
          AND ${table.reviewSnapshotSha256} = lower(${table.reviewSnapshotSha256})
          AND ${table.reviewSnapshotSha256} NOT GLOB '*[^0-9a-f]*'))
        AND (${table.reviewEvidenceSha256} IS NULL OR (
          length(${table.reviewEvidenceSha256}) = 64
          AND ${table.reviewEvidenceSha256} = lower(${table.reviewEvidenceSha256})
          AND ${table.reviewEvidenceSha256} NOT GLOB '*[^0-9a-f]*'))
        AND (${table.publishEvidenceSha256} IS NULL OR (
          length(${table.publishEvidenceSha256}) = 64
          AND ${table.publishEvidenceSha256} = lower(${table.publishEvidenceSha256})
          AND ${table.publishEvidenceSha256} NOT GLOB '*[^0-9a-f]*'))
      `,
    ),
    check(
      "academy_courses_manual_release_check",
      sql`${table.automaticPublish} = 0 AND ${table.automaticSyndication} = 0`,
    ),
    check("academy_courses_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyCourseCommerce = sqliteTable(
  "academy_course_commerce",
  {
    courseId: text("course_id")
      .primaryKey()
      .references(() => academyCourses.programmeId, { onDelete: "restrict" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("stripe"),
    mode: text("mode").notNull().default("test"),
    priceMinor: integer("price_minor").notNull(),
    currency: text("currency").notNull().default("USD"),
    status: text("status").notNull().default("draft"),
    automaticActivation: integer("automatic_activation", { mode: "boolean" })
      .notNull()
      .default(false),
    activatedBy: text("activated_by"),
    activatedAt: text("activated_at"),
    suspendedBy: text("suspended_by"),
    suspendedAt: text("suspended_at"),
    lastMutationId: text("last_mutation_id"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("academy_course_commerce_status_idx").on(
      table.organizationId,
      table.status,
      table.updatedAt,
    ),
    check("academy_course_commerce_provider_check", sql`${table.provider} = 'stripe'`),
    check("academy_course_commerce_mode_check", sql`${table.mode} = 'test'`),
    check("academy_course_commerce_price_check", sql`${table.priceMinor} > 0`),
    check("academy_course_commerce_currency_check", sql`${table.currency} = 'USD'`),
    check(
      "academy_course_commerce_status_check",
      sql`${table.status} IN ('draft', 'active', 'suspended')`,
    ),
    check(
      "academy_course_commerce_lifecycle_check",
      sql`
        (${table.status} = 'draft'
          AND ${table.activatedBy} IS NULL
          AND ${table.activatedAt} IS NULL
          AND ${table.suspendedBy} IS NULL
          AND ${table.suspendedAt} IS NULL)
        OR
        (${table.status} = 'active'
          AND ${table.activatedBy} IS NOT NULL
          AND ${table.activatedAt} IS NOT NULL
          AND ${table.suspendedBy} IS NULL
          AND ${table.suspendedAt} IS NULL)
        OR
        (${table.status} = 'suspended'
          AND ${table.activatedBy} IS NOT NULL
          AND ${table.activatedAt} IS NOT NULL
          AND ${table.suspendedBy} IS NOT NULL
          AND ${table.suspendedAt} IS NOT NULL)
      `,
    ),
    check(
      "academy_course_commerce_manual_check",
      sql`${table.automaticActivation} = 0`,
    ),
    check("academy_course_commerce_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyCheckoutOrders = sqliteTable(
  "academy_checkout_orders",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    courseId: text("course_id")
      .notNull()
      .references(() => academyCourses.programmeId, { onDelete: "restrict" }),
    accountUserId: text("account_user_id").notNull(),
    userEmail: text("user_email").notNull(),
    provider: text("provider").notNull().default("stripe"),
    mode: text("mode").notNull().default("test"),
    stripeCheckoutSessionId: text("stripe_checkout_session_id"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    stripeChargeId: text("stripe_charge_id"),
    checkoutUrl: text("checkout_url"),
    priceMinor: integer("price_minor").notNull(),
    currency: text("currency").notNull().default("USD"),
    status: text("status").notNull().default("creating"),
    createIdempotencyKey: text("create_idempotency_key").notNull(),
    createRequestSha256: text("create_request_sha256").notNull(),
    failureCode: text("failure_code"),
    paidAt: text("paid_at"),
    refundedAt: text("refunded_at"),
    disputedAt: text("disputed_at"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("academy_checkout_orders_user_idempotency_unique").on(
      table.organizationId,
      table.accountUserId,
      table.createIdempotencyKey,
    ),
    uniqueIndex("academy_checkout_orders_session_unique")
      .on(table.stripeCheckoutSessionId)
      .where(sql`${table.stripeCheckoutSessionId} IS NOT NULL`),
    index("academy_checkout_orders_user_status_idx").on(
      table.accountUserId,
      table.status,
      table.updatedAt,
    ),
    uniqueIndex("academy_checkout_orders_payment_intent_unique")
      .on(table.stripePaymentIntentId)
      .where(sql`${table.stripePaymentIntentId} IS NOT NULL`),
    uniqueIndex("academy_checkout_orders_charge_unique")
      .on(table.stripeChargeId)
      .where(sql`${table.stripeChargeId} IS NOT NULL`),
    check("academy_checkout_orders_provider_check", sql`${table.provider} = 'stripe'`),
    check("academy_checkout_orders_mode_check", sql`${table.mode} = 'test'`),
    check("academy_checkout_orders_price_check", sql`${table.priceMinor} > 0`),
    check("academy_checkout_orders_currency_check", sql`${table.currency} = 'USD'`),
    check(
      "academy_checkout_orders_email_check",
      sql`${table.userEmail} = lower(trim(${table.userEmail}))
        AND instr(${table.userEmail}, '@') > 1`,
    ),
    check(
      "academy_checkout_orders_status_check",
      sql`${table.status} IN ('creating', 'open', 'processing', 'paid', 'expired', 'failed', 'refunded', 'disputed')`,
    ),
    check(
      "academy_checkout_orders_hash_check",
      sql`length(${table.createRequestSha256}) = 64
        AND ${table.createRequestSha256} = lower(${table.createRequestSha256})
        AND ${table.createRequestSha256} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      "academy_checkout_orders_session_check",
      sql`(${table.status} IN ('creating', 'failed') OR ${table.stripeCheckoutSessionId} IS NOT NULL)
        AND (${table.checkoutUrl} IS NULL OR ${table.checkoutUrl} LIKE 'https://checkout.stripe.com/%')`,
    ),
    check(
      "academy_checkout_orders_lifecycle_check",
      sql`(${table.status} <> 'paid' OR ${table.paidAt} IS NOT NULL)
        AND (${table.status} <> 'refunded' OR (${table.paidAt} IS NOT NULL AND ${table.refundedAt} IS NOT NULL))
        AND (${table.status} <> 'disputed' OR (${table.paidAt} IS NOT NULL AND ${table.disputedAt} IS NOT NULL))`,
    ),
    check("academy_checkout_orders_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyPaymentEvents = sqliteTable(
  "academy_payment_events",
  {
    eventId: text("event_id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    checkoutOrderId: text("checkout_order_id").references(
      () => academyCheckoutOrders.id,
      { onDelete: "restrict" },
    ),
    provider: text("provider").notNull().default("stripe"),
    mode: text("mode").notNull().default("test"),
    eventType: text("event_type").notNull(),
    objectId: text("object_id").notNull(),
    payloadSha256: text("payload_sha256").notNull(),
    livemode: integer("livemode", { mode: "boolean" }).notNull().default(false),
    status: text("status").notNull().default("received"),
    outcomeCode: text("outcome_code"),
    receivedAt: text("received_at").notNull(),
    processedAt: text("processed_at"),
    version: integer("version").notNull().default(1),
  },
  (table) => [
    index("academy_payment_events_order_idx").on(
      table.checkoutOrderId,
      table.receivedAt,
    ),
    index("academy_payment_events_type_idx").on(table.eventType, table.receivedAt),
    check("academy_payment_events_provider_check", sql`${table.provider} = 'stripe'`),
    check("academy_payment_events_mode_check", sql`${table.mode} = 'test'`),
    check("academy_payment_events_livemode_check", sql`${table.livemode} = 0`),
    check(
      "academy_payment_events_status_check",
      sql`${table.status} IN ('received', 'applied', 'ignored', 'failed')`,
    ),
    check(
      "academy_payment_events_hash_check",
      sql`length(${table.payloadSha256}) = 64
        AND ${table.payloadSha256} = lower(${table.payloadSha256})
        AND ${table.payloadSha256} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      "academy_payment_events_lifecycle_check",
      sql`(${table.status} = 'received' AND ${table.processedAt} IS NULL)
        OR (${table.status} <> 'received' AND ${table.processedAt} IS NOT NULL)`,
    ),
    check("academy_payment_events_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyModules = sqliteTable(
  "academy_modules",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    courseId: text("course_id")
      .notNull()
      .references(() => academyCourses.programmeId, { onDelete: "restrict" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    status: text("status").notNull().default("draft"),
    createIdempotencyKey: text("create_idempotency_key").notNull(),
    createRequestSha256: text("create_request_sha256").notNull(),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("academy_modules_creator_idempotency_unique").on(
      table.organizationId,
      table.createdBy,
      table.createIdempotencyKey,
    ),
    uniqueIndex("academy_modules_course_slug_unique").on(table.courseId, table.slug),
    uniqueIndex("academy_modules_course_order_unique").on(table.courseId, table.sortOrder),
    index("academy_modules_course_status_idx").on(table.courseId, table.status, table.sortOrder),
    check("academy_modules_order_check", sql`${table.sortOrder} >= 0`),
    check(
      "academy_modules_status_check",
      sql`${table.status} IN ('draft', 'published', 'archived')`,
    ),
    check(
      "academy_modules_request_hash_check",
      sql`length(${table.createRequestSha256}) = 64
        AND ${table.createRequestSha256} = lower(${table.createRequestSha256})
        AND ${table.createRequestSha256} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check("academy_modules_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyLessons = sqliteTable(
  "academy_lessons",
  {
    episodeId: text("episode_id")
      .primaryKey()
      .references(() => episodes.id, { onDelete: "restrict" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    courseId: text("course_id")
      .notNull()
      .references(() => academyCourses.programmeId, { onDelete: "restrict" }),
    moduleId: text("module_id")
      .notNull()
      .references(() => academyModules.id, { onDelete: "restrict" }),
    shortDescription: text("short_description").notNull().default(""),
    description: text("description").notNull().default(""),
    lessonType: text("lesson_type").notNull().default("video"),
    articleBody: text("article_body"),
    videoAssetId: text("video_asset_id").references(() => mediaAssets.id, {
      onDelete: "restrict",
    }),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    previewAvailable: integer("preview_available", { mode: "boolean" })
      .notNull()
      .default(false),
    status: text("status").notNull().default("draft"),
    sortOrder: integer("sort_order").notNull().default(0),
    createIdempotencyKey: text("create_idempotency_key").notNull(),
    createRequestSha256: text("create_request_sha256").notNull(),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("academy_lessons_creator_idempotency_unique").on(
      table.organizationId,
      table.createdBy,
      table.createIdempotencyKey,
    ),
    uniqueIndex("academy_lessons_module_order_unique").on(table.moduleId, table.sortOrder),
    index("academy_lessons_course_status_idx").on(
      table.courseId,
      table.status,
      table.moduleId,
      table.sortOrder,
    ),
    check(
      "academy_lessons_type_check",
      sql`${table.lessonType} IN ('video', 'article')`,
    ),
    check(
      "academy_lessons_payload_check",
      sql`
        ${table.status} NOT IN ('ready', 'published')
        OR (${table.lessonType} = 'video' AND ${table.videoAssetId} IS NOT NULL)
        OR (${table.lessonType} = 'article' AND length(trim(coalesce(${table.articleBody}, ''))) > 0)
      `,
    ),
    check("academy_lessons_duration_check", sql`${table.durationSeconds} >= 0`),
    check("academy_lessons_order_check", sql`${table.sortOrder} >= 0`),
    check(
      "academy_lessons_status_check",
      sql`${table.status} IN ('draft', 'ready', 'published', 'archived')`,
    ),
    check(
      "academy_lessons_request_hash_check",
      sql`length(${table.createRequestSha256}) = 64
        AND ${table.createRequestSha256} = lower(${table.createRequestSha256})
        AND ${table.createRequestSha256} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check("academy_lessons_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyEntitlements = sqliteTable(
  "academy_entitlements",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    courseId: text("course_id")
      .notNull()
      .references(() => academyCourses.programmeId, { onDelete: "restrict" }),
    accountUserId: text("account_user_id").notNull(),
    userEmail: text("user_email").notNull(),
    grantType: text("grant_type").notNull(),
    sourceReference: text("source_reference"),
    status: text("status").notNull().default("active"),
    startsAt: text("starts_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    expiresAt: text("expires_at"),
    grantedBy: text("granted_by").notNull(),
    revokedBy: text("revoked_by"),
    revokedAt: text("revoked_at"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("academy_entitlements_active_account_unique")
      .on(table.courseId, table.accountUserId)
      .where(sql`${table.status} = 'active'`),
    uniqueIndex("academy_entitlements_active_email_unique")
      .on(table.courseId, table.userEmail)
      .where(sql`${table.status} = 'active'`),
    uniqueIndex("academy_entitlements_source_unique")
      .on(table.organizationId, table.grantType, table.sourceReference)
      .where(sql`${table.sourceReference} IS NOT NULL`),
    index("academy_entitlements_learner_status_idx").on(
      table.accountUserId,
      table.status,
      table.expiresAt,
    ),
    check(
      "academy_entitlements_email_check",
      sql`${table.userEmail} = lower(trim(${table.userEmail}))
        AND instr(${table.userEmail}, '@') > 1`,
    ),
    check("academy_entitlements_account_check", sql`length(trim(${table.accountUserId})) > 0`),
    check(
      "academy_entitlements_grant_type_check",
      sql`${table.grantType} IN ('owner_grant', 'purchase', 'invitation', 'promotion')`,
    ),
    check(
      "academy_entitlements_status_check",
      sql`${table.status} IN ('active', 'revoked', 'expired')`,
    ),
    check(
      "academy_entitlements_lifecycle_check",
      sql`
        (${table.status} = 'active' AND ${table.revokedBy} IS NULL AND ${table.revokedAt} IS NULL)
        OR (${table.status} = 'revoked' AND ${table.revokedBy} IS NOT NULL AND ${table.revokedAt} IS NOT NULL)
        OR (${table.status} = 'expired' AND ${table.expiresAt} IS NOT NULL
          AND ${table.revokedBy} IS NULL AND ${table.revokedAt} IS NULL)
      `,
    ),
    check(
      "academy_entitlements_window_check",
      sql`${table.expiresAt} IS NULL OR ${table.expiresAt} > ${table.startsAt}`,
    ),
    check("academy_entitlements_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyEnrollments = sqliteTable(
  "academy_enrollments",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    courseId: text("course_id")
      .notNull()
      .references(() => academyCourses.programmeId, { onDelete: "restrict" }),
    entitlementId: text("entitlement_id").references(() => academyEntitlements.id, {
      onDelete: "restrict",
    }),
    accountUserId: text("account_user_id").notNull(),
    userEmail: text("user_email").notNull(),
    status: text("status").notNull().default("active"),
    enrolledAt: text("enrolled_at").notNull().default(sql`CURRENT_TIMESTAMP`),
    completedAt: text("completed_at"),
    withdrawnAt: text("withdrawn_at"),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("academy_enrollments_course_account_unique").on(
      table.courseId,
      table.accountUserId,
    ),
    uniqueIndex("academy_enrollments_entitlement_unique")
      .on(table.entitlementId)
      .where(sql`${table.entitlementId} IS NOT NULL`),
    index("academy_enrollments_learner_status_idx").on(
      table.accountUserId,
      table.status,
      table.updatedAt,
    ),
    check(
      "academy_enrollments_email_check",
      sql`${table.userEmail} = lower(trim(${table.userEmail}))
        AND instr(${table.userEmail}, '@') > 1`,
    ),
    check("academy_enrollments_account_check", sql`length(trim(${table.accountUserId})) > 0`),
    check(
      "academy_enrollments_status_check",
      sql`${table.status} IN ('active', 'completed', 'withdrawn')`,
    ),
    check(
      "academy_enrollments_lifecycle_check",
      sql`
        (${table.status} = 'active'
          AND ${table.completedAt} IS NULL
          AND ${table.withdrawnAt} IS NULL)
        OR (${table.status} = 'completed'
          AND ${table.completedAt} IS NOT NULL
          AND ${table.withdrawnAt} IS NULL)
        OR (${table.status} = 'withdrawn'
          AND ${table.completedAt} IS NULL
          AND ${table.withdrawnAt} IS NOT NULL)
      `,
    ),
    check("academy_enrollments_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyLessonProgress = sqliteTable(
  "academy_lesson_progress",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    enrollmentId: text("enrollment_id")
      .notNull()
      .references(() => academyEnrollments.id, { onDelete: "restrict" }),
    lessonEpisodeId: text("lesson_episode_id")
      .notNull()
      .references(() => academyLessons.episodeId, { onDelete: "restrict" }),
    status: text("status").notNull().default("in_progress"),
    progressPercent: integer("progress_percent").notNull().default(0),
    lastEventId: text("last_event_id").notNull(),
    lastEventSha256: text("last_event_sha256").notNull(),
    occurredAt: text("occurred_at").notNull(),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at"),
    version: integer("version").notNull().default(1),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("academy_lesson_progress_enrollment_lesson_unique").on(
      table.enrollmentId,
      table.lessonEpisodeId,
    ),
    uniqueIndex("academy_lesson_progress_event_unique").on(table.lastEventId),
    index("academy_lesson_progress_enrollment_status_idx").on(
      table.enrollmentId,
      table.status,
      table.updatedAt,
    ),
    check(
      "academy_lesson_progress_status_check",
      sql`${table.status} IN ('in_progress', 'completed')`,
    ),
    check(
      "academy_lesson_progress_percent_check",
      sql`${table.progressPercent} BETWEEN 0 AND 100`,
    ),
    check(
      "academy_lesson_progress_completion_check",
      sql`
        (${table.status} = 'in_progress' AND ${table.completedAt} IS NULL)
        OR (${table.status} = 'completed'
          AND ${table.progressPercent} = 100
          AND ${table.completedAt} IS NOT NULL)
      `,
    ),
    check(
      "academy_lesson_progress_event_hash_check",
      sql`length(${table.lastEventSha256}) = 64
        AND ${table.lastEventSha256} = lower(${table.lastEventSha256})
        AND ${table.lastEventSha256} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check("academy_lesson_progress_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyLessonNotes = sqliteTable(
  "academy_lesson_notes",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    enrollmentId: text("enrollment_id").notNull().references(() => academyEnrollments.id, { onDelete: "cascade" }),
    lessonEpisodeId: text("lesson_episode_id").notNull().references(() => academyLessons.episodeId, { onDelete: "cascade" }),
    noteText: text("note_text").notNull().default(""),
    version: integer("version").notNull().default(1),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("academy_lesson_notes_enrollment_lesson_unique").on(table.enrollmentId, table.lessonEpisodeId),
    check("academy_lesson_notes_text_check", sql`length(${table.noteText}) <= 10000 AND instr(${table.noteText}, char(0)) = 0`),
    check("academy_lesson_notes_version_check", sql`${table.version} >= 1`),
  ],
);

export const academyLessonResume = sqliteTable(
  "academy_lesson_resume",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    enrollmentId: text("enrollment_id").notNull().references(() => academyEnrollments.id, { onDelete: "cascade" }),
    lessonEpisodeId: text("lesson_episode_id").notNull().references(() => academyLessons.episodeId, { onDelete: "cascade" }),
    publishedRevisionId: text("published_revision_id").notNull().references(() => contentRevisions.id, { onDelete: "restrict" }),
    mediaAssetId: text("media_asset_id").notNull().references(() => mediaAssets.id, { onDelete: "restrict" }),
    providerAssetId: text("provider_asset_id").notNull(),
    mediaRevision: text("media_revision").notNull(),
    positionMs: integer("position_ms").notNull().default(0),
    version: integer("version").notNull().default(1),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("academy_lesson_resume_enrollment_media_unique").on(table.enrollmentId, table.lessonEpisodeId, table.mediaRevision),
    uniqueIndex("academy_lesson_resume_enrollment_identity_unique").on(table.enrollmentId, table.lessonEpisodeId, table.publishedRevisionId, table.mediaAssetId, table.providerAssetId),
    check("academy_lesson_resume_revision_check", sql`length(${table.mediaRevision}) = 64 AND ${table.mediaRevision} NOT GLOB '*[^0-9a-f]*'`),
    check("academy_lesson_resume_position_check", sql`typeof(${table.positionMs}) = 'integer' AND ${table.positionMs} >= 0 AND ${table.positionMs} <= 9007199254740991`),
    check("academy_lesson_resume_version_check", sql`typeof(${table.version}) = 'integer' AND ${table.version} >= 1 AND ${table.version} <= 9007199254740991`),
  ],
);

export const academyOdooLinks = sqliteTable(
  "academy_odoo_links",
  {
    courseId: text("course_id").primaryKey().references(() => academyCourses.programmeId, { onDelete: "restrict" }),
    organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "restrict" }),
    companyId: integer("company_id").notNull().default(1),
    websiteId: integer("website_id").notNull().default(1),
    odooCourseId: integer("odoo_course_id").notNull(),
    snapshotSequence: integer("snapshot_sequence").notNull(),
    snapshotUpdatedAt: text("snapshot_updated_at").notNull(),
    createdBy: text("created_by").notNull(),
    accountUserId: text("account_user_id").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("academy_odoo_links_source_unique").on(table.companyId, table.websiteId, table.odooCourseId),
    check("academy_odoo_links_scope_check", sql`${table.organizationId} = 'org_tngo' AND ${table.companyId} = 1 AND ${table.websiteId} = 1`),
    check("academy_odoo_links_source_check", sql`typeof(${table.odooCourseId}) = 'integer' AND ${table.odooCourseId} BETWEEN 1 AND 9007199254740991`),
    check("academy_odoo_links_sequence_check", sql`typeof(${table.snapshotSequence}) = 'integer' AND ${table.snapshotSequence} BETWEEN 1 AND 9007199254740991`),
    check("academy_odoo_links_actor_check", sql`length(trim(${table.createdBy})) > 0 AND length(trim(${table.accountUserId})) > 0`),
  ],
);

export const academyMarketingOpportunities = sqliteTable(
  "academy_marketing_opportunities",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    scopeType: text("scope_type").notNull(),
    scopeRef: text("scope_ref").notNull(),
    academyChannelId: text("academy_channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    courseId: text("course_id").references(() => academyCourses.programmeId, {
      onDelete: "restrict",
    }),
    moduleId: text("module_id").references(() => academyModules.id, {
      onDelete: "restrict",
    }),
    lessonEpisodeId: text("lesson_episode_id").references(() => academyLessons.episodeId, {
      onDelete: "restrict",
    }),
    placementKey: text("placement_key").notNull(),
    opportunityType: text("opportunity_type").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    brandChannelId: text("brand_channel_id").references(() => channels.id, {
      onDelete: "restrict",
    }),
    disclosureLabel: text("disclosure_label").notNull().default("sponsored"),
    destinationUrl: text("destination_url"),
    status: text("status").notNull().default("draft"),
    startsAt: text("starts_at"),
    endsAt: text("ends_at"),
    reservedBy: text("reserved_by"),
    reservedAt: text("reserved_at"),
    activatedBy: text("activated_by"),
    activatedAt: text("activated_at"),
    closedBy: text("closed_by"),
    closedAt: text("closed_at"),
    archivedBy: text("archived_by"),
    archivedAt: text("archived_at"),
    automaticActivation: integer("automatic_activation", { mode: "boolean" })
      .notNull()
      .default(false),
    createIdempotencyKey: text("create_idempotency_key").notNull(),
    createRequestSha256: text("create_request_sha256").notNull(),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("academy_marketing_creator_idempotency_unique").on(
      table.organizationId,
      table.createdBy,
      table.createIdempotencyKey,
    ),
    uniqueIndex("academy_marketing_scope_placement_unique").on(
      table.organizationId,
      table.scopeType,
      table.scopeRef,
      table.placementKey,
    ),
    index("academy_marketing_org_status_window_idx").on(
      table.organizationId,
      table.status,
      table.startsAt,
      table.endsAt,
    ),
    index("academy_marketing_brand_status_idx").on(table.brandChannelId, table.status),
    check(
      "academy_marketing_scope_type_check",
      sql`${table.scopeType} IN ('academy', 'subchannel', 'course', 'module', 'lesson')`,
    ),
    check(
      "academy_marketing_opportunity_type_check",
      sql`${table.opportunityType} IN ('sponsorship', 'presented_by', 'resource_offer')`,
    ),
    check(
      "academy_marketing_status_check",
      sql`${table.status} IN ('draft', 'open', 'reserved', 'active', 'closed', 'archived')`,
    ),
    check(
      "academy_marketing_scope_shape_check",
      sql`
        (${table.scopeType} IN ('academy', 'subchannel')
          AND ${table.scopeRef} = ${table.academyChannelId}
          AND ${table.courseId} IS NULL
          AND ${table.moduleId} IS NULL
          AND ${table.lessonEpisodeId} IS NULL)
        OR (${table.scopeType} = 'course'
          AND ${table.scopeRef} = ${table.courseId}
          AND ${table.courseId} IS NOT NULL
          AND ${table.moduleId} IS NULL
          AND ${table.lessonEpisodeId} IS NULL)
        OR (${table.scopeType} = 'module'
          AND ${table.scopeRef} = ${table.moduleId}
          AND ${table.courseId} IS NOT NULL
          AND ${table.moduleId} IS NOT NULL
          AND ${table.lessonEpisodeId} IS NULL)
        OR (${table.scopeType} = 'lesson'
          AND ${table.scopeRef} = ${table.lessonEpisodeId}
          AND ${table.courseId} IS NOT NULL
          AND ${table.moduleId} IS NOT NULL
          AND ${table.lessonEpisodeId} IS NOT NULL)
      `,
    ),
    check(
      "academy_marketing_window_check",
      sql`${table.endsAt} IS NULL OR (${table.startsAt} IS NOT NULL AND ${table.endsAt} > ${table.startsAt})`,
    ),
    check(
      "academy_marketing_lifecycle_check",
      sql`
        (${table.status} IN ('draft', 'open')
          AND ${table.brandChannelId} IS NULL
          AND ${table.reservedBy} IS NULL
          AND ${table.reservedAt} IS NULL
          AND ${table.activatedBy} IS NULL
          AND ${table.activatedAt} IS NULL
          AND ${table.closedBy} IS NULL
          AND ${table.closedAt} IS NULL
          AND ${table.archivedBy} IS NULL
          AND ${table.archivedAt} IS NULL)
        OR (${table.status} = 'reserved'
          AND ${table.brandChannelId} IS NOT NULL
          AND ${table.reservedBy} IS NOT NULL
          AND ${table.reservedAt} IS NOT NULL
          AND ${table.activatedBy} IS NULL
          AND ${table.activatedAt} IS NULL
          AND ${table.closedBy} IS NULL
          AND ${table.closedAt} IS NULL
          AND ${table.archivedBy} IS NULL
          AND ${table.archivedAt} IS NULL)
        OR (${table.status} = 'active'
          AND ${table.brandChannelId} IS NOT NULL
          AND ${table.reservedBy} IS NOT NULL
          AND ${table.reservedAt} IS NOT NULL
          AND ${table.activatedBy} IS NOT NULL
          AND ${table.activatedAt} IS NOT NULL
          AND ${table.closedBy} IS NULL
          AND ${table.closedAt} IS NULL
          AND ${table.archivedBy} IS NULL
          AND ${table.archivedAt} IS NULL)
        OR (${table.status} = 'closed'
          AND ${table.closedBy} IS NOT NULL
          AND ${table.closedAt} IS NOT NULL
          AND ${table.archivedBy} IS NULL
          AND ${table.archivedAt} IS NULL)
        OR (${table.status} = 'archived'
          AND ${table.archivedBy} IS NOT NULL
          AND ${table.archivedAt} IS NOT NULL)
      `,
    ),
    check(
      "academy_marketing_request_hash_check",
      sql`length(${table.createRequestSha256}) = 64
        AND ${table.createRequestSha256} = lower(${table.createRequestSha256})
        AND ${table.createRequestSha256} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check("academy_marketing_manual_activation_check", sql`${table.automaticActivation} = 0`),
    check("academy_marketing_version_check", sql`${table.version} >= 1`),
  ],
);

export const channelArtworkAssets = sqliteTable(
  "channel_artwork_assets",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    slot: text("slot").notNull(),
    assetId: text("asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    altText: text("alt_text").notNull().default(""),
    status: text("status").notNull().default("pending_review"),
    submittedBy: text("submitted_by").notNull(),
    reviewedBy: text("reviewed_by"),
    reviewedAt: text("reviewed_at"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("channel_artwork_assets_channel_slot_unique").on(
      table.channelId,
      table.slot,
    ),
    index("channel_artwork_assets_org_channel_status_idx").on(
      table.organizationId,
      table.channelId,
      table.status,
    ),
    check(
      "channel_artwork_assets_slot_check",
      sql`${table.slot} IN ('logo_on_light', 'logo_on_dark', 'compact_mark', 'channel_hero', 'channel_hero_mobile', 'film_thumbnail', 'portrait_cover', 'square_social', 'series_cover')`,
    ),
    check(
      "channel_artwork_assets_status_check",
      sql`${table.status} IN ('pending_review', 'approved', 'hidden')`,
    ),
    check(
      "channel_artwork_assets_dimensions_check",
      sql`(${table.slot} IN ('logo_on_light', 'logo_on_dark') AND ${table.width} = 1800 AND ${table.height} = 600)
        OR (${table.slot} = 'compact_mark' AND ${table.width} = 1200 AND ${table.height} = 1200)
        OR (${table.slot} = 'channel_hero' AND ${table.width} = 2560 AND ${table.height} = 1440)
        OR (${table.slot} = 'channel_hero_mobile' AND ${table.width} = 1080 AND ${table.height} = 1920)
        OR (${table.slot} IN ('film_thumbnail', 'series_cover') AND ${table.width} = 1920 AND ${table.height} = 1080)
        OR (${table.slot} = 'portrait_cover' AND ${table.width} = 1080 AND ${table.height} = 1920)
        OR (${table.slot} = 'square_social' AND ${table.width} = 1080 AND ${table.height} = 1080)`,
    ),
    check(
      "channel_artwork_assets_review_check",
      sql`${table.status} <> 'approved' OR (${table.reviewedBy} IS NOT NULL AND ${table.reviewedAt} IS NOT NULL)`,
    ),
    check("channel_artwork_assets_version_check", sql`${table.version} >= 1`),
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
    index("official_media_public_release_page_idx").on(table.organizationId, table.inclusionStatus, table.releaseStatus, sql`${table.publicApprovedAt} DESC`, sql`${table.id} DESC`),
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

export const officialChannelMediaEditorialVersions = sqliteTable(
  "official_channel_media_editorial_versions",
  {
    id: text("id").primaryKey(),
    mediaId: text("media_id")
      .notNull()
      .references(() => officialChannelMedia.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    curatedTitle: text("curated_title").notNull(),
    curatedSynopsis: text("curated_synopsis").notNull().default(""),
    channelSection: text("channel_section").notNull(),
    displayOrder: integer("display_order").notNull(),
    cardArtworkPath: text("card_artwork_path").notNull(),
    artworkDisclosure: text("artwork_disclosure")
      .notNull()
      .default("Brand-supplied channel artwork"),
    status: text("status").notNull().default("draft"),
    createdBy: text("created_by").notNull(),
    approvedBy: text("approved_by"),
    approvedAt: text("approved_at"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("official_media_editorial_media_version_unique").on(
      table.mediaId,
      table.version,
    ),
    index("official_media_editorial_approved_idx").on(
      table.mediaId,
      table.status,
      table.version,
    ),
    check("official_media_editorial_version_check", sql`${table.version} >= 1`),
    check(
      "official_media_editorial_title_check",
      sql`length(trim(${table.curatedTitle})) BETWEEN 1 AND 160`,
    ),
    check(
      "official_media_editorial_synopsis_check",
      sql`length(${table.curatedSynopsis}) <= 4000`,
    ),
    check(
      "official_media_editorial_section_check",
      sql`length(trim(${table.channelSection})) BETWEEN 1 AND 80`,
    ),
    check(
      "official_media_editorial_display_order_check",
      sql`${table.displayOrder} BETWEEN 0 AND 9999`,
    ),
    check(
      "official_media_editorial_status_check",
      sql`${table.status} IN ('draft', 'approved')`,
    ),
    check(
      "official_media_editorial_approval_check",
      sql`(${table.status} = 'approved' AND ${table.approvedBy} IS NOT NULL AND ${table.approvedAt} IS NOT NULL)
        OR (${table.status} = 'draft' AND ${table.approvedBy} IS NULL AND ${table.approvedAt} IS NULL)`,
    ),
    check(
      "official_media_editorial_artwork_path_check",
      sql`substr(${table.cardArtworkPath}, 1, 1) = '/'
        AND substr(${table.cardArtworkPath}, 1, 2) <> '//'
        AND instr(${table.cardArtworkPath}, '..') = 0
        AND instr(${table.cardArtworkPath}, '\\') = 0
        AND instr(${table.cardArtworkPath}, '?') = 0
        AND instr(${table.cardArtworkPath}, '#') = 0
        AND instr(${table.cardArtworkPath}, '%') = 0`,
    ),
  ],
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

export const streamDirectUploads = sqliteTable(
  "stream_direct_uploads",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    uploadId: text("upload_id")
      .notNull()
      .references(() => mediaUploads.id, { onDelete: "restrict" }),
    assetId: text("asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    mediaId: text("media_id")
      .notNull()
      .references(() => officialChannelMedia.id, { onDelete: "restrict" }),
    provider: text("provider").notNull().default("cloudflare_stream"),
    providerAssetId: text("provider_asset_id").notNull(),
    uploadUrl: text("upload_url").notNull(),
    uploadLength: integer("upload_length").notNull(),
    reservedDurationSeconds: integer("reserved_duration_seconds").notNull(),
    status: text("status").notNull().default("provisioned"),
    expiresAt: text("expires_at").notNull(),
    transferredAt: text("transferred_at"),
    failureCode: text("failure_code"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("stream_direct_uploads_upload_unique").on(table.uploadId),
    uniqueIndex("stream_direct_uploads_asset_unique").on(table.assetId),
    uniqueIndex("stream_direct_uploads_media_unique").on(table.mediaId),
    uniqueIndex("stream_direct_uploads_provider_asset_unique").on(
      table.provider,
      table.providerAssetId,
    ),
    index("stream_direct_uploads_channel_status_idx").on(
      table.channelId,
      table.status,
      table.createdAt,
    ),
    index("stream_direct_uploads_status_expiry_idx").on(table.status, table.expiresAt),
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

export const mediaRecoveryChecks = sqliteTable("media_recovery_checks", {
  jobId: text("job_id").primaryKey().references(() => mediaProcessingJobs.id, { onDelete: "cascade" }),
  providerAssetId: text("provider_asset_id").notNull(),
  providerAttempt: integer("provider_attempt").notNull(),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  outcome: text("outcome").notNull(),
  errorCode: text("error_code"),
  checkedAt: text("checked_at").notNull(),
  nextCheckAt: text("next_check_at").notNull(),
});

export const mediaRecoveryRuns = sqliteTable("media_recovery_runs", {
  organizationId: text("organization_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  leaseToken: text("lease_token"),
  leaseUntil: text("lease_until").notNull(),
  startedAt: text("started_at").notNull(),
  completedAt: text("completed_at"),
  resultJson: text("result_json"),
});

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

export const mediaDistributionPlans = sqliteTable(
  "media_distribution_plans",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    mediaId: text("media_id").references(() => officialChannelMedia.id, {
      onDelete: "restrict",
    }),
    liveEventId: text("live_event_id").references(() => liveEvents.id, {
      onDelete: "restrict",
    }),
    distributionKind: text("distribution_kind").notNull(),
    status: text("status").notNull().default("draft"),
    currentVersionNumber: integer("current_version_number").notNull().default(0),
    automaticDispatch: integer("automatic_dispatch", { mode: "boolean" })
      .notNull()
      .default(false),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    cancelledBy: text("cancelled_by"),
    cancelledAt: text("cancelled_at"),
    cancellationReason: text("cancellation_reason"),
    revokedBy: text("revoked_by"),
    revokedAt: text("revoked_at"),
    revocationReason: text("revocation_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("media_distribution_plans_channel_status_idx").on(
      table.channelId,
      table.status,
      table.updatedAt,
    ),
    index("media_distribution_plans_media_idx").on(table.mediaId),
    index("media_distribution_plans_live_event_idx").on(table.liveEventId),
    check(
      "media_distribution_plans_kind_check",
      sql`${table.distributionKind} IN ('vod_publish', 'live_simulcast')`,
    ),
    check(
      "media_distribution_plans_status_check",
      sql`${table.status} IN ('draft', 'pending_review', 'approved', 'rejected', 'awaiting_final_confirmation', 'confirmed', 'scheduled', 'ready_for_dispatch', 'cancelled', 'revoked')`,
    ),
    check(
      "media_distribution_plans_source_check",
      sql`(
        ${table.distributionKind} = 'vod_publish' AND ${table.mediaId} IS NOT NULL AND ${table.liveEventId} IS NULL
      ) OR (
        ${table.distributionKind} = 'live_simulcast' AND ${table.liveEventId} IS NOT NULL AND ${table.mediaId} IS NULL
      )`,
    ),
    check(
      "media_distribution_plans_manual_dispatch_check",
      sql`${table.automaticDispatch} = 0`,
    ),
    check(
      "media_distribution_plans_version_check",
      sql`${table.currentVersionNumber} >= 0 AND ${table.version} >= 1`,
    ),
    check(
      "media_distribution_plans_cancellation_check",
      sql`${table.status} <> 'cancelled' OR (${table.cancelledBy} IS NOT NULL AND ${table.cancelledAt} IS NOT NULL AND ${table.cancellationReason} IS NOT NULL)`,
    ),
    check(
      "media_distribution_plans_revocation_check",
      sql`${table.status} <> 'revoked' OR (${table.revokedBy} IS NOT NULL AND ${table.revokedAt} IS NOT NULL AND ${table.revocationReason} IS NOT NULL)`,
    ),
  ],
);

export const mediaDistributionPlanVersions = sqliteTable(
  "media_distribution_plan_versions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    planId: text("plan_id")
      .notNull()
      .references(() => mediaDistributionPlans.id, { onDelete: "restrict" }),
    revisionNumber: integer("revision_number").notNull(),
    destinationTitle: text("destination_title").notNull(),
    destinationDescription: text("destination_description").notNull().default(""),
    privacyStatus: text("privacy_status").notNull().default("private"),
    scheduledFor: text("scheduled_for"),
    timezone: text("timezone").notNull().default("UTC"),
    screeningStatus: text("screening_status").notNull().default("not_screened"),
    screeningPolicyVersion: text("screening_policy_version").notNull().default(""),
    screeningResultJson: text("screening_result_json").notNull().default("{}"),
    snapshotJson: text("snapshot_json").notNull(),
    snapshotSha256: text("snapshot_sha256").notNull(),
    destinationSetSha256: text("destination_set_sha256").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("media_distribution_plan_versions_plan_revision_unique").on(
      table.planId,
      table.revisionNumber,
    ),
    index("media_distribution_plan_versions_channel_created_idx").on(
      table.channelId,
      table.createdAt,
    ),
    check(
      "media_distribution_plan_versions_revision_check",
      sql`${table.revisionNumber} >= 1`,
    ),
    check(
      "media_distribution_plan_versions_privacy_check",
      sql`${table.privacyStatus} IN ('private', 'unlisted', 'public')`,
    ),
    check(
      "media_distribution_plan_versions_screening_check",
      sql`${table.screeningStatus} IN ('not_screened', 'passed', 'warning', 'blocked')`,
    ),
    check(
      "media_distribution_plan_versions_snapshot_hash_check",
      sql`length(${table.snapshotSha256}) = 64 AND ${table.snapshotSha256} = lower(${table.snapshotSha256})`,
    ),
    check(
      "media_distribution_plan_versions_destination_hash_check",
      sql`length(${table.destinationSetSha256}) = 64 AND ${table.destinationSetSha256} = lower(${table.destinationSetSha256})`,
    ),
  ],
);

export const mediaDistributionPlanVersionDestinations = sqliteTable(
  "media_distribution_plan_version_destinations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    planVersionId: text("plan_version_id")
      .notNull()
      .references(() => mediaDistributionPlanVersions.id, { onDelete: "restrict" }),
    destinationId: text("destination_id")
      .notNull()
      .references(() => channelDistributionDestinations.id, { onDelete: "restrict" }),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("media_distribution_plan_version_destinations_unique").on(
      table.planVersionId,
      table.destinationId,
    ),
    index("media_distribution_plan_version_destinations_destination_idx").on(
      table.destinationId,
    ),
    check(
      "media_distribution_plan_version_destinations_position_check",
      sql`${table.position} >= 0`,
    ),
  ],
);

export const mediaDistributionApprovalEvents = sqliteTable(
  "media_distribution_approval_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    planId: text("plan_id")
      .notNull()
      .references(() => mediaDistributionPlans.id, { onDelete: "restrict" }),
    planVersionId: text("plan_version_id")
      .notNull()
      .references(() => mediaDistributionPlanVersions.id, { onDelete: "restrict" }),
    eventType: text("event_type").notNull(),
    supersedesApprovalId: text("supersedes_approval_id"),
    actorEmail: text("actor_email").notNull(),
    actorRole: text("actor_role").notNull(),
    policyVersion: text("policy_version").notNull(),
    evidenceSha256: text("evidence_sha256").notNull(),
    reasonCodesJson: text("reason_codes_json").notNull().default("[]"),
    notes: text("notes").notNull().default(""),
    requestId: text("request_id").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({
      name: "media_distribution_approval_events_supersedes_fk",
      columns: [table.supersedesApprovalId],
      foreignColumns: [table.id],
    }).onDelete("restrict"),
    uniqueIndex("media_distribution_approval_events_terminal_unique")
      .on(table.planVersionId)
      .where(sql`${table.eventType} IN ('approved', 'rejected')`),
    uniqueIndex("media_distribution_approval_events_supersedes_unique")
      .on(table.supersedesApprovalId)
      .where(sql`${table.supersedesApprovalId} IS NOT NULL`),
    uniqueIndex("media_distribution_approval_events_request_unique").on(
      table.organizationId,
      table.requestId,
    ),
    index("media_distribution_approval_events_plan_created_idx").on(
      table.planId,
      table.createdAt,
    ),
    check(
      "media_distribution_approval_events_type_check",
      sql`${table.eventType} IN ('approved', 'rejected', 'revoked')`,
    ),
    check(
      "media_distribution_approval_events_role_check",
      sql`${table.actorRole} = 'platform_owner'`,
    ),
    check(
      "media_distribution_approval_events_supersedes_check",
      sql`(${table.eventType} = 'revoked' AND ${table.supersedesApprovalId} IS NOT NULL) OR (${table.eventType} <> 'revoked' AND ${table.supersedesApprovalId} IS NULL)`,
    ),
    check(
      "media_distribution_approval_events_evidence_hash_check",
      sql`length(${table.evidenceSha256}) = 64 AND ${table.evidenceSha256} = lower(${table.evidenceSha256})`,
    ),
  ],
);

export const mediaDistributionFinalConfirmations = sqliteTable(
  "media_distribution_final_confirmations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    planId: text("plan_id")
      .notNull()
      .references(() => mediaDistributionPlans.id, { onDelete: "restrict" }),
    planVersionId: text("plan_version_id")
      .notNull()
      .references(() => mediaDistributionPlanVersions.id, { onDelete: "restrict" }),
    approvalEventId: text("approval_event_id")
      .notNull()
      .references(() => mediaDistributionApprovalEvents.id, { onDelete: "restrict" }),
    actorEmail: text("actor_email").notNull(),
    actorRole: text("actor_role").notNull(),
    snapshotSha256: text("snapshot_sha256").notNull(),
    destinationSetSha256: text("destination_set_sha256").notNull(),
    scheduledFor: text("scheduled_for"),
    confirmationSha256: text("confirmation_sha256").notNull(),
    requestId: text("request_id").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("media_distribution_final_confirmations_version_unique").on(
      table.planVersionId,
    ),
    uniqueIndex("media_distribution_final_confirmations_request_unique").on(
      table.organizationId,
      table.requestId,
    ),
    index("media_distribution_final_confirmations_plan_created_idx").on(
      table.planId,
      table.createdAt,
    ),
    check(
      "media_distribution_final_confirmations_role_check",
      sql`${table.actorRole} = 'brand_admin'`,
    ),
    check(
      "media_distribution_final_confirmations_hashes_check",
      sql`length(${table.snapshotSha256}) = 64 AND ${table.snapshotSha256} = lower(${table.snapshotSha256})
        AND length(${table.destinationSetSha256}) = 64 AND ${table.destinationSetSha256} = lower(${table.destinationSetSha256})
        AND length(${table.confirmationSha256}) = 64 AND ${table.confirmationSha256} = lower(${table.confirmationSha256})`,
    ),
  ],
);

export const channelAuditEvents = sqliteTable(
  "channel_audit_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    actorEmail: text("actor_email").notNull(),
    actorRole: text("actor_role").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    requestId: text("request_id").notNull(),
    payloadJson: text("payload_json").notNull().default("{}"),
    payloadSha256: text("payload_sha256").notNull(),
    occurredAt: text("occurred_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("channel_audit_events_channel_occurred_idx").on(
      table.channelId,
      table.occurredAt,
    ),
    index("channel_audit_events_org_occurred_idx").on(
      table.organizationId,
      table.occurredAt,
    ),
    check(
      "channel_audit_events_payload_hash_check",
      sql`length(${table.payloadSha256}) = 64 AND ${table.payloadSha256} = lower(${table.payloadSha256})`,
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

export const tngoEnquiryRouting = sqliteTable(
  "tngo_enquiry_routing",
  {
    organizationId: text("organization_id").notNull().references(() => organizations.id),
    enquiryId: text("enquiry_id").notNull().references(() => brandEnquiries.id),
    enquiryVersion: integer("enquiry_version").notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    destination: text("destination").notNull(),
    routeId: text("route_id").notNull(),
    consentConfirmed: integer("consent_confirmed", { mode: "boolean" }).notNull(),
    recordedAt: text("recorded_at").notNull(),
    sourceRequestSha256: text("source_request_sha256").notNull(),
    auditEventId: text("audit_event_id").notNull().references(() => auditEvents.id),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.enquiryId, table.enquiryVersion] }),
    uniqueIndex("tngo_enquiry_routing_audit_unique").on(table.auditEventId),
    check("tngo_enquiry_routing_org_check", sql`${table.organizationId} = 'org_tngo'`),
    check("tngo_enquiry_routing_version_check", sql`typeof(${table.enquiryVersion}) = 'integer' AND ${table.enquiryVersion} > 0`),
    check("tngo_enquiry_routing_schema_check", sql`${table.schemaVersion} = 1`),
    check("tngo_enquiry_routing_destination_check", sql`${table.destination} = 'tngo'`),
    check("tngo_enquiry_routing_route_check", sql`length(${table.routeId}) BETWEEN 1 AND 128`),
    check("tngo_enquiry_routing_consent_check", sql`${table.consentConfirmed} = 1`),
    check("tngo_enquiry_routing_hash_check", sql`length(${table.sourceRequestSha256}) = 64 AND ${table.sourceRequestSha256} NOT GLOB '*[^0-9a-f]*'`),
  ],
);

export const newsletterPreferences = sqliteTable(
  "newsletter_preferences",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    externalId: text("external_id").notNull(),
    status: text("status").notNull(),
    version: integer("version").notNull().default(1),
    source: text("source").notNull(),
    consentTextVersion: text("consent_text_version").notNull(),
    requestSha256: text("request_sha256").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("newsletter_preferences_org_email_unique").on(table.organizationId, table.email),
    uniqueIndex("newsletter_preferences_external_id_unique").on(table.externalId),
    index("newsletter_preferences_status_updated_idx").on(table.organizationId, table.status, table.updatedAt),
    check("newsletter_preferences_org_check", sql`${table.organizationId} = 'org_tngo'`),
    check("newsletter_preferences_status_check", sql`${table.status} IN ('subscribed','unsubscribed')`),
    check("newsletter_preferences_version_check", sql`typeof(${table.version}) = 'integer' AND ${table.version} > 0`),
    check("newsletter_preferences_hash_check", sql`length(${table.requestSha256}) = 64 AND ${table.requestSha256} NOT GLOB '*[^0-9a-f]*'`),
  ],
);

export const newsletterPreferenceReceipts = sqliteTable(
  "newsletter_preference_receipts",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    accountUserId: text("account_user_id").notNull(),
    requestKeySha256: text("request_key_sha256").notNull(),
    requestSha256: text("request_sha256").notNull(),
    preferenceId: text("preference_id").notNull().references(() => newsletterPreferences.id, { onDelete: "restrict" }),
    resultJson: text("result_json").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("newsletter_preference_receipts_principal_key_unique").on(table.organizationId, table.accountUserId, table.requestKeySha256),
    check("newsletter_preference_receipts_org_check", sql`${table.organizationId} = 'org_tngo'`),
    check("newsletter_preference_receipts_account_check", sql`length(${table.accountUserId}) BETWEEN 1 AND 200`),
    check("newsletter_preference_receipts_key_check", sql`length(${table.requestKeySha256}) = 64 AND ${table.requestKeySha256} NOT GLOB '*[^0-9a-f]*'`),
    check("newsletter_preference_receipts_payload_check", sql`length(${table.requestSha256}) = 64 AND ${table.requestSha256} NOT GLOB '*[^0-9a-f]*'`),
    check("newsletter_preference_receipts_result_check", sql`json_valid(${table.resultJson})`),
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

export const driveTransferConnections = sqliteTable(
  "drive_transfer_connections",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("google_drive"),
    status: text("status").notNull().default("not_connected"),
    accountLabel: text("account_label"),
    scopesJson: text("scopes_json").notNull().default("[]"),
    currentSecretRef: text("current_secret_ref"),
    tokenExpiresAt: text("token_expires_at"),
    lastVerifiedAt: text("last_verified_at"),
    lastErrorCode: text("last_error_code"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("drive_transfer_connections_org_provider_unique").on(
      table.organizationId,
      table.provider,
    ),
    check(
      "drive_transfer_connections_provider_check",
      sql`${table.provider} = 'google_drive'`,
    ),
    check(
      "drive_transfer_connections_status_check",
      sql`${table.status} IN ('not_connected', 'authorization_pending', 'connected', 'reauthorization_required', 'error', 'revoked')`,
    ),
    check(
      "drive_transfer_connections_version_check",
      sql`${table.version} >= 1`,
    ),
  ],
);

export const driveTransferSecretVersions = sqliteTable(
  "drive_transfer_secret_versions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    connectionId: text("connection_id")
      .notNull()
      .references(() => driveTransferConnections.id, { onDelete: "restrict" }),
    purpose: text("purpose").notNull(),
    secretVersion: integer("secret_version").notNull(),
    algorithm: text("algorithm").notNull().default("AES-256-GCM"),
    kdf: text("kdf").notNull().default("HKDF-SHA-256"),
    keyVersion: integer("key_version").notNull().default(1),
    kdfSalt: text("kdf_salt").notNull(),
    iv: text("iv").notNull(),
    aadSha256: text("aad_sha256").notNull(),
    ciphertext: text("ciphertext").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("drive_transfer_secret_version_unique").on(
      table.organizationId,
      table.connectionId,
      table.purpose,
      table.secretVersion,
    ),
    check(
      "drive_transfer_secret_purpose_check",
      sql`${table.purpose} = 'oauth_token_bundle'`,
    ),
    check(
      "drive_transfer_secret_algorithm_check",
      sql`${table.algorithm} = 'AES-256-GCM' AND ${table.kdf} = 'HKDF-SHA-256' AND ${table.keyVersion} = 1`,
    ),
    check(
      "drive_transfer_secret_version_check",
      sql`${table.secretVersion} >= 1`,
    ),
    check(
      "drive_transfer_secret_aad_check",
      sql`length(${table.aadSha256}) = 64 AND ${table.aadSha256} = lower(${table.aadSha256})`,
    ),
  ],
);

export const driveTransferOauthStates = sqliteTable(
  "drive_transfer_oauth_states",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    connectionId: text("connection_id")
      .notNull()
      .references(() => driveTransferConnections.id, { onDelete: "restrict" }),
    stateSha256: text("state_sha256").notNull(),
    initiatedBy: text("initiated_by").notNull(),
    status: text("status").notNull().default("pending"),
    expiresAt: text("expires_at").notNull(),
    consumedAt: text("consumed_at"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("drive_transfer_oauth_state_hash_unique").on(table.stateSha256),
    index("drive_transfer_oauth_actor_expiry_idx").on(
      table.initiatedBy,
      table.status,
      table.expiresAt,
    ),
    check(
      "drive_transfer_oauth_state_hash_check",
      sql`length(${table.stateSha256}) = 64 AND ${table.stateSha256} = lower(${table.stateSha256})`,
    ),
    check(
      "drive_transfer_oauth_state_status_check",
      sql`${table.status} IN ('pending', 'consumed', 'expired', 'revoked')`,
    ),
    check(
      "drive_transfer_oauth_state_consumed_check",
      sql`(${table.status} = 'consumed' AND ${table.consumedAt} IS NOT NULL) OR (${table.status} <> 'consumed' AND ${table.consumedAt} IS NULL)`,
    ),
  ],
);

export const driveTransferRuns = sqliteTable(
  "drive_transfer_runs",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    manifestSha256: text("manifest_sha256").notNull(),
    status: text("status").notNull().default("ready"),
    totalItems: integer("total_items").notNull(),
    totalBytes: integer("total_bytes").notNull(),
    automaticPublish: integer("automatic_publish").notNull().default(0),
    automaticSyndication: integer("automatic_syndication").notNull().default(0),
    version: integer("version").notNull().default(1),
    startedBy: text("started_by").notNull(),
    startedAt: text("started_at"),
    pausedAt: text("paused_at"),
    completedAt: text("completed_at"),
    lastCheckpointAt: text("last_checkpoint_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("drive_transfer_run_manifest_unique").on(
      table.organizationId,
      table.manifestSha256,
    ),
    check(
      "drive_transfer_run_manifest_check",
      sql`length(${table.manifestSha256}) = 64 AND ${table.manifestSha256} = lower(${table.manifestSha256})`,
    ),
    check(
      "drive_transfer_run_status_check",
      sql`${table.status} IN ('ready', 'running', 'paused', 'completed_with_errors', 'completed', 'cancelled')`,
    ),
    check(
      "drive_transfer_run_count_check",
      sql`${table.totalItems} > 0 AND ${table.totalBytes} > 0`,
    ),
    check(
      "drive_transfer_run_release_lock_check",
      sql`${table.automaticPublish} = 0 AND ${table.automaticSyndication} = 0`,
    ),
    check(
      "drive_transfer_run_version_check",
      sql`${table.version} >= 1`,
    ),
  ],
);

export const driveTransferItems = sqliteTable(
  "drive_transfer_items",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => driveTransferRuns.id, { onDelete: "restrict" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    mediaId: text("media_id")
      .notNull()
      .references(() => officialChannelMedia.id, { onDelete: "restrict" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "restrict" }),
    sourceFileId: text("source_file_id").notNull(),
    sourcePath: text("source_path").notNull(),
    sourceFilename: text("source_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    sourceSnapshotSha256: text("source_snapshot_sha256"),
    sourceRevisionId: text("source_revision_id"),
    sourceContentSha256: text("source_content_sha256"),
    archiveObjectVersion: text("archive_object_version"),
    archiveManifestSha256: text("archive_manifest_sha256"),
    uploadId: text("upload_id").references(() => mediaUploads.id, {
      onDelete: "restrict",
    }),
    status: text("status").notNull().default("waiting"),
    transferredBytes: integer("transferred_bytes").notNull().default(0),
    hashedParts: integer("hashed_parts").notNull().default(0),
    hashedBytes: integer("hashed_bytes").notNull().default(0),
    sha256: text("sha256"),
    attemptCount: integer("attempt_count").notNull().default(0),
    retryable: integer("retryable").notNull().default(1),
    lastErrorCode: text("last_error_code"),
    leaseToken: text("lease_token"),
    leaseClaimedAt: text("lease_claimed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("drive_transfer_item_run_media_unique").on(table.runId, table.mediaId),
    uniqueIndex("drive_transfer_item_upload_unique")
      .on(table.uploadId)
      .where(sql`${table.uploadId} IS NOT NULL`),
    index("drive_transfer_item_run_status_idx").on(
      table.runId,
      table.status,
      table.updatedAt,
    ),
    check(
      "drive_transfer_item_status_check",
      sql`${table.status} IN ('waiting', 'preflighted', 'initializing', 'transferring', 'completing', 'verifying', 'archived_private', 'rights_hold', 'failed', 'cancelled')`,
    ),
    check(
      "drive_transfer_item_bytes_check",
      sql`${table.byteSize} > 0 AND ${table.transferredBytes} BETWEEN 0 AND ${table.byteSize} AND ${table.hashedBytes} BETWEEN 0 AND ${table.byteSize} AND ${table.hashedParts} >= 0`,
    ),
    check(
      "drive_transfer_item_sha_check",
      sql`${table.sha256} IS NULL OR (length(${table.sha256}) = 64 AND ${table.sha256} = lower(${table.sha256}))`,
    ),
    check(
      "drive_transfer_item_snapshot_check",
      sql`${table.sourceSnapshotSha256} IS NULL OR (length(${table.sourceSnapshotSha256}) = 64 AND ${table.sourceSnapshotSha256} = lower(${table.sourceSnapshotSha256}))`,
    ),
    check(
      "drive_transfer_item_revision_check",
      sql`${table.sourceRevisionId} IS NULL OR length(${table.sourceRevisionId}) BETWEEN 1 AND 255`,
    ),
    check(
      "drive_transfer_item_source_hash_check",
      sql`${table.sourceContentSha256} IS NULL OR (length(${table.sourceContentSha256}) = 64 AND ${table.sourceContentSha256} = lower(${table.sourceContentSha256}))`,
    ),
    check(
      "drive_transfer_item_archive_version_check",
      sql`${table.archiveObjectVersion} IS NULL OR length(${table.archiveObjectVersion}) BETWEEN 1 AND 255`,
    ),
    check(
      "drive_transfer_item_archive_manifest_check",
      sql`${table.archiveManifestSha256} IS NULL OR (length(${table.archiveManifestSha256}) = 64 AND ${table.archiveManifestSha256} = lower(${table.archiveManifestSha256}))`,
    ),
    check(
      "drive_transfer_item_retry_check",
      sql`${table.retryable} IN (0, 1)`,
    ),
    check(
      "drive_transfer_item_archive_hash_check",
      sql`${table.status} NOT IN ('archived_private', 'rights_hold') OR (${table.sha256} IS NOT NULL AND ${table.sha256} = ${table.sourceContentSha256} AND ${table.sourceRevisionId} IS NOT NULL AND ${table.archiveObjectVersion} IS NOT NULL AND ${table.archiveManifestSha256} IS NOT NULL AND ${table.hashedBytes} = ${table.byteSize})`,
    ),
  ],
);

export const broadcastSecretSubjects = sqliteTable("broadcast_secret_subjects", {
  id: text("id").primaryKey(), organizationId: text("organization_id").notNull(), channelId: text("channel_id").notNull().references(() => channels.id, { onDelete: "restrict" }),
  subjectType: text("subject_type").notNull(), purpose: text("purpose").notNull(), createdBy: text("created_by").notNull(), createdAt: createdAt(),
});

export const broadcastDestinations = sqliteTable(
  "broadcast_destinations",
  {
    id: text("id").primaryKey(), organizationId: text("organization_id").notNull(), channelId: text("channel_id").notNull().references(() => channels.id, { onDelete: "restrict" }),
    provider: text("provider").notNull(), name: text("name").notNull(), rtmpsUrlRedacted: text("rtmps_url_redacted").notNull(),
    secretId: text("secret_id").notNull().references(() => channelSecretVersions.id, { onDelete: "restrict" }), secretVersion: integer("secret_version").notNull(),
    status: text("status").notNull().default("disabled"), policyAcknowledged: integer("policy_acknowledged", { mode: "boolean" }).notNull().default(false),
    configurationVersion: integer("configuration_version").notNull().default(1), forwardingEventId: text("forwarding_event_id"), activeEventId: text("active_event_id"), activeOperationKey: text("active_operation_key"),
    version: integer("version").notNull().default(1), createdBy: text("created_by").notNull(), updatedBy: text("updated_by").notNull(), createdAt: createdAt(), updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("broadcast_destination_provider_unique").on(table.organizationId, table.channelId, table.provider).where(sql`${table.status} <> 'revoked'`),
    check("broadcast_destination_version_check", sql`${table.version} > 0 AND ${table.configurationVersion} > 0 AND ${table.secretVersion} > 0`),
  ],
);

export const broadcastEvents = sqliteTable(
  "broadcast_events",
  {
    id: text("id").primaryKey(), organizationId: text("organization_id").notNull(), channelId: text("channel_id").notNull().references(() => channels.id, { onDelete: "restrict" }),
    title: text("title").notNull(), sourceType: text("source_type").notNull(), programmeId: text("programme_id"), scheduledFor: text("scheduled_for"), contentPolicy: text("content_policy").notNull(),
    cloudflareInputId: text("cloudflare_input_id"), ingestSecretId: text("ingest_secret_id").references(() => channelSecretVersions.id, { onDelete: "restrict" }), ingestSecretVersion: integer("ingest_secret_version"), status: text("status").notNull().default("draft"),
    playoutReady: integer("playout_ready", { mode: "boolean" }).notNull().default(false), destinationIdsJson: text("destination_ids_json").notNull().default("[]"),
    createIdempotencyKey: text("create_idempotency_key").notNull(), createRequestSha256: text("create_request_sha256").notNull(), activeOperationKey: text("active_operation_key"),
    activeOperationAction: text("active_operation_action"), activeOperationFromVersion: integer("active_operation_from_version"), providerAllocationKey: text("provider_allocation_key"), providerEvidenceAt: text("provider_evidence_at"),
    version: integer("version").notNull().default(1), createdBy: text("created_by").notNull(), updatedBy: text("updated_by").notNull(), createdAt: createdAt(), updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("broadcast_event_retry_unique").on(table.organizationId, table.createdBy, table.createIdempotencyKey), check("broadcast_event_version_check", sql`${table.version} > 0`) ],
);

export const broadcastEventDestinations = sqliteTable(
  "broadcast_event_destinations",
  {
    eventId: text("event_id").notNull().references(() => broadcastEvents.id, { onDelete: "restrict" }), destinationId: text("destination_id").notNull().references(() => broadcastDestinations.id, { onDelete: "restrict" }),
    destinationVersion: integer("destination_version").notNull(), secretId: text("secret_id").notNull(), secretVersion: integer("secret_version").notNull(), cloudflareOutputId: text("cloudflare_output_id"),
    status: text("status").notNull().default("disabled"), operationKey: text("operation_key"), version: integer("version").notNull().default(1), updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("broadcast_event_destination_unique").on(table.eventId, table.destinationId), check("broadcast_event_destination_versions_check", sql`${table.version} > 0 AND ${table.destinationVersion} > 0 AND ${table.secretVersion} > 0`) ],
);

export const broadcastOperationClaims = sqliteTable(
  "broadcast_operation_claims",
  {
    id: text("id").primaryKey(), idempotencyKey: text("idempotency_key").notNull(), organizationId: text("organization_id").notNull(), eventId: text("event_id").notNull().references(() => broadcastEvents.id, { onDelete: "restrict" }),
    action: text("action").notNull(), expectedEventVersion: integer("expected_event_version").notNull(), requestSha256: text("request_sha256").notNull(), outcomeStatus: text("outcome_status").notNull().default("claimed"),
    createdBy: text("created_by").notNull(), createdAt: createdAt(), completedAt: text("completed_at"),
  },
  (table) => [uniqueIndex("broadcast_operation_retry_unique").on(table.organizationId, table.createdBy, table.idempotencyKey), check("broadcast_operation_version_check", sql`${table.expectedEventVersion} > 0`) ],
);

export const academyMediaUploads = sqliteTable("academy_media_uploads", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id),
  courseId: text("course_id").notNull().references(() => academyCourses.programmeId),
  lessonId: text("lesson_id").references(() => academyLessons.episodeId),
  purpose: text("purpose").notNull(),
  assetId: text("asset_id").notNull().references(() => mediaAssets.id),
  accountUserId: text("account_user_id").notNull(),
  createdBy: text("created_by").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  requestSha256: text("request_sha256").notNull(),
  filename: text("filename").notNull(),
  byteSize: integer("byte_size").notNull(),
  mimeType: text("mime_type").notNull(),
  rightsOwner: text("rights_owner").notNull(),
  musicRights: text("music_rights").notNull(),
  providerAssetId: text("provider_asset_id"),
  uploadUrl: text("upload_url"),
  expiresAt: text("expires_at").notNull(),
  status: text("status").notNull().default("provisioning"),
  reviewedBy: text("reviewed_by"),
  reviewedAt: text("reviewed_at"),
  reviewNotes: text("review_notes"),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("academy_media_creator_request_unique").on(table.organizationId, table.accountUserId, table.idempotencyKey),
  uniqueIndex("academy_media_asset_unique").on(table.assetId),
  index("academy_media_course_status_idx").on(table.courseId, table.status),
  check("academy_media_target_check", sql`(${table.purpose} = 'trailer' AND ${table.lessonId} IS NULL) OR (${table.purpose} = 'lesson' AND ${table.lessonId} IS NOT NULL)`),
  check("academy_media_status_check", sql`${table.status} IN ('provisioning','uploading','quarantined','approved','rejected','failed')`),
  check("academy_media_music_check", sql`${table.musicRights} IN ('none','owned','licensed')`),
  check("academy_media_review_check", sql`${table.status} NOT IN ('approved','rejected') OR (${table.reviewedBy} IS NOT NULL AND ${table.reviewedAt} IS NOT NULL AND length(trim(${table.reviewNotes})) > 0)`),
]);

export const academyCourseCovers = sqliteTable("academy_course_covers", {
  assetId: text("asset_id").primaryKey().references(() => mediaAssets.id),
  organizationId: text("organization_id").notNull().references(() => organizations.id),
  courseId: text("course_id").notNull().references(() => academyCourses.programmeId),
  altText: text("alt_text").notNull(),
  rightsOwner: text("rights_owner").notNull(),
  accountUserId: text("account_user_id").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const academyMediaScreenings = sqliteTable("academy_media_screenings", {
  uploadId: text("upload_id").primaryKey().references(() => academyMediaUploads.id),
  assetId: text("asset_id").notNull().references(() => mediaAssets.id),
  providerAssetId: text("provider_asset_id").notNull(),
  mediaVersion: integer("media_version").notNull(),
  status: text("status").notNull().default("pending"),
  provider: text("provider").notNull().default("cloudflare_stream_identity"),
  jobId: text("job_id"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: text("next_attempt_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  leaseUntil: text("lease_until"),
  findingsJson: text("findings_json").notNull().default("[]"),
  lastError: text("last_error"),
  decision: text("decision"),
  decidedBy: text("decided_by"),
  decisionNotes: text("decision_notes"),
  decidedAt: text("decided_at"),
  revision: integer("revision").notNull().default(1),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  check("academy_screening_status_check", sql`${table.status} IN ('pending','running','retry_wait','manual_required','blocked','failed')`),
  check("academy_screening_attempts_check", sql`${table.attempts} BETWEEN 0 AND 3`),
  check("academy_screening_findings_check", sql`json_valid(${table.findingsJson})`),
  check("academy_screening_decision_check", sql`${table.decision} IS NULL OR (${table.decision} IN ('approve','reject') AND ${table.decidedBy} IS NOT NULL AND ${table.decidedAt} IS NOT NULL AND length(trim(${table.decisionNotes})) >= 10)`),
]);
export const academyUploadLimits = sqliteTable("academy_upload_limits", {
  key: text("key").primaryKey(),
  hits: integer("hits").notNull(),
  resetAt: integer("reset_at").notNull(),
});

export const academyBanners = sqliteTable("academy_banners", {
 slot:text("slot").primaryKey(),
 organizationId:text("organization_id").notNull().references(()=>organizations.id),
 assetId:text("asset_id").notNull().references(()=>mediaAssets.id),
 headline:text("headline").notNull(),altText:text("alt_text").notNull(),
 destination:text("destination").notNull().default(""),rightsOwner:text("rights_owner").notNull(),
 status:text("status").notNull().default("draft"),version:integer("version").notNull().default(1),
 updatedBy:text("updated_by").notNull(),updatedAt:text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
},table=>[check("academy_banner_status",sql`${table.status} IN ('draft','active','paused')`),check("academy_banner_version",sql`${table.version}>0`)]);

export const homepageDocuments = sqliteTable("homepage_documents", {
 organizationId:text("organization_id").primaryKey().references(()=>organizations.id),
 draftJson:text("draft_json").notNull(),publishedJson:text("published_json"),
 version:integer("version").notNull().default(1),publishedVersion:integer("published_version"),
 updatedBy:text("updated_by").notNull(),updatedAt:text("updated_at").notNull(),
 publishedBy:text("published_by"),publishedAt:text("published_at"),
},t=>[check("homepage_draft_json",sql`json_valid(${t.draftJson})`),check("homepage_published_json",sql`${t.publishedJson} IS NULL OR json_valid(${t.publishedJson})`),check("homepage_version",sql`${t.version}>0`)]);

// Central policy persistence. No release, template or active requirement is seeded.
export const policyReleases = sqliteTable("policy_releases", {
  id: text("id").primaryKey(),
  documents: text("documents").notNull(), // immutable exact Markdown + SHA-256 tuples
  publishedAt: text("published_at"),
}, t => [check("policy_release_json", sql`json_valid(${t.documents})`)]);
export const policyTemplates = sqliteTable("policy_templates", {
  version: text("version").primaryKey(),
  purpose: text("purpose").notNull(),
  content: text("content").notNull(), // immutable wording and required document actions
}, t => [check("policy_template_json", sql`json_valid(${t.content})`)]);
export const policyRequirements = sqliteTable("policy_requirements", {
  purpose: text("purpose").primaryKey(),
  generation: integer("generation").notNull(),
  releaseId: text("release_id").references(() => policyReleases.id),
  templateVersion: text("template_version").references(() => policyTemplates.version),
});
export const policyPresentations = sqliteTable("policy_presentations", {
  id: text("id").primaryKey(),
  actor: text("actor").notNull(),
  purpose: text("purpose").notNull(),
  scope: text("scope").notNull(),
  generation: integer("generation").notNull(),
  releaseId: text("release_id").notNull().references(() => policyReleases.id),
  templateVersion: text("template_version").notNull().references(() => policyTemplates.version),
  snapshot: text("snapshot").notNull(),
  expiresAt: text("expires_at").notNull(),
}, t => [index("policy_presentations_actor_expiry").on(t.actor, t.expiresAt)]);
export const policyReceiptBatches = sqliteTable("policy_receipt_batches", {
  id: text("id").primaryKey(),
  presentationId: text("presentation_id").notNull().references(() => policyPresentations.id),
  actor: text("actor").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  requestDigest: text("request_digest").notNull(),
  response: text("response").notNull(),
  recordedAt: text("recorded_at").notNull(),
}, t => [uniqueIndex("policy_batch_actor_key").on(t.actor, t.idempotencyKey), uniqueIndex("policy_batch_presentation").on(t.presentationId)]);
export const policyDocumentReceipts = sqliteTable("policy_document_receipts", {
  id: text("id").primaryKey(),
  batchId: text("batch_id").notNull().references(() => policyReceiptBatches.id),
  documentKey: text("document_key").notNull(),
  version: text("version").notNull(),
  sha256: text("sha256").notNull(),
  action: text("action").notNull(),
  recordedAt: text("recorded_at").notNull(),
}, t => [uniqueIndex("policy_receipt_batch_document").on(t.batchId, t.documentKey)]);

export const channelPublicProfiles = sqliteTable("channel_public_profiles", {
 channelId: text("channel_id").primaryKey().references(() => channels.id, { onDelete: "restrict" }),
 organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "restrict" }),
 draftJson: text("draft_json").notNull(),
 publishedJson: text("published_json"),
 status: text("status").notNull().default("draft"),
 version: integer("version").notNull().default(1),
 publicationToken: text("publication_token"),
 updatedBy: text("updated_by").notNull(),
 publishedBy: text("published_by"),
 publishedAt: text("published_at"),
 createdAt: text("created_at").notNull(),
 updatedAt: text("updated_at").notNull(),
}, table => [
 check("channel_public_profiles_draft_json_check", sql`json_valid(${table.draftJson})`),
 check("channel_public_profiles_published_json_check", sql`${table.publishedJson} IS NULL OR json_valid(${table.publishedJson})`),
 check("channel_public_profiles_status_check", sql`${table.status} IN ('draft','published','withdrawn')`),
 check("channel_public_profiles_version_check", sql`${table.version} >= 1`),
 check("channel_public_profiles_publication_check", sql`${table.status} <> 'published' OR (${table.publishedJson} IS NOT NULL AND ${table.publishedBy} IS NOT NULL AND ${table.publishedAt} IS NOT NULL AND ${table.publicationToken} IS NOT NULL)`),
]);


export const officialChannelVideoDetails = sqliteTable("official_channel_video_details", {
  mediaId: text("media_id").primaryKey().references(() => officialChannelMedia.id, { onDelete: "cascade" }),
  organizationId: text("organization_id").notNull().references(() => organizations.id),
  channelId: text("channel_id").notNull().references(() => channels.id),
  category: text("category", { enum: ["instructional", "product", "brand_story", "general"] }).notNull(),
  showOnChannel: integer("show_on_channel", { mode: "boolean" }).notNull().default(false),
  selectedAt: text("selected_at"),
  videoFormat: text("video_format", { enum: ["standard", "short_form"] }).notNull().default("standard"),
  version: integer("version").notNull().default(1),
  updatedBy: text("updated_by").notNull(),
  updatedAt: text("updated_at").notNull(),
}, table => [
  index("channel_video_format_idx").on(table.videoFormat, table.mediaId),
  index("official_channel_video_details_channel_idx").on(table.organizationId, table.channelId),
  check("official_channel_video_details_format_check", sql`${table.videoFormat} IN ('standard','short_form')`),
  check("official_channel_video_details_category_check", sql`${table.category} IN ('instructional','product','brand_story','general')`),
  check("official_channel_video_details_selected_check", sql`${table.showOnChannel} IN (0,1)`),
  check("official_channel_video_details_version_check", sql`${table.version} >= 1`),
  check("official_channel_video_details_selected_at_check", sql`(${table.showOnChannel}=0 AND ${table.selectedAt} IS NULL) OR (${table.showOnChannel}=1 AND ${table.selectedAt} IS NOT NULL)`),
]);

export const communityMemberProfiles = sqliteTable("community_member_profiles", {
  accountUserId: text("account_user_id").primaryKey().notNull(),
  displayName: text("display_name").notNull(),
  bio: text("bio").notNull().default(""),
  interestsJson: text("interests_json").notNull().default("[]"),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, table => [
  check("community_member_account_check", sql`length(trim(${table.accountUserId})) > 0`),
  check("community_member_name_check", sql`length(trim(${table.displayName})) BETWEEN 2 AND 50`),
  check("community_member_bio_check", sql`length(${table.bio}) <= 300`),
  check("community_member_interests_check", sql`json_valid(${table.interestsJson}) AND json_type(${table.interestsJson})='array' AND json_array_length(${table.interestsJson})<=5`),
  check("community_member_version_check", sql`${table.version} >= 1`),
]);

export const communityVerifications = sqliteTable("community_verifications", {
  accountUserId: text("account_user_id").primaryKey().notNull().references(() => communityMemberProfiles.accountUserId),
  status: text("status", { enum: ["pending", "approved", "rejected", "revoked"] }).notNull(),
  version: integer("version").notNull(),
  requestedAt: text("requested_at").notNull(),
  reviewedAt: text("reviewed_at"),
  reviewerAccountId: text("reviewer_account_id"),
  method: text("method"),
  evidenceReference: text("evidence_reference"),
  expiresAt: text("expires_at"),
}, table => [
  index("community_verifications_status").on(table.status, table.requestedAt, table.accountUserId),
  check("community_verification_status_check", sql`${table.status} IN ('pending','approved','rejected','revoked')`),
  check("community_verification_version_check", sql`${table.version} >= 1`),
  check("community_verification_self_review_check", sql`${table.reviewerAccountId} IS NULL OR ${table.reviewerAccountId} <> ${table.accountUserId}`),
  check("community_verification_approval_check", sql`${table.status} <> 'approved' OR (${table.reviewedAt} IS NOT NULL AND ${table.reviewerAccountId} IS NOT NULL AND ${table.method}='assisted_identity_review' AND ${table.evidenceReference} IS NOT NULL AND ${table.expiresAt} IS NOT NULL)`),
  check("community_verification_pending_check", sql`${table.status} <> 'pending' OR (${table.reviewedAt} IS NULL AND ${table.reviewerAccountId} IS NULL AND ${table.method} IS NULL AND ${table.evidenceReference} IS NULL AND ${table.expiresAt} IS NULL)`),
]);
export const communityVerificationAudit = sqliteTable("community_verification_audit", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountUserId: text("account_user_id").notNull(),
  version: integer("version").notNull(),
  previousStatus: text("previous_status"),
  status: text("status").notNull(),
  actorAccountId: text("actor_account_id").notNull(),
  occurredAt: text("occurred_at").notNull(),
  method: text("method"),
  evidenceReference: text("evidence_reference"),
  expiresAt: text("expires_at"),
}, table => [uniqueIndex("community_verification_audit_account_version").on(table.accountUserId, table.version)]);

export const mediaAssetVideoMetadata = sqliteTable("media_asset_video_metadata", {
  assetId: text("asset_id").primaryKey().notNull().references(() => mediaAssets.id),
  organizationId: text("organization_id").notNull(),
  providerAssetId: text("provider_asset_id").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  durationMs: integer("duration_ms").notNull(),
  verifiedAt: text("verified_at").notNull(),
}, table => [
  check("media_video_width_check", sql`${table.width} > 0`),
  check("media_video_height_check", sql`${table.height} > 0`),
  check("media_video_duration_check", sql`${table.durationMs} > 0`),
]);


// Migrations 0045/0046 own the immutable-history and authorization triggers.
// These declarations mirror their persisted tables; no public release is implicit.
export const channelArtworkApprovedVersions = sqliteTable("channel_artwork_approved_versions", {
  id: text("id").notNull().references(() => channelArtworkAssets.id, { onDelete: "restrict" }),
  version: integer("version").notNull(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "restrict" }),
  channelId: text("channel_id").notNull().references(() => channels.id, { onDelete: "restrict" }),
  slot: text("slot").notNull(),
  assetId: text("asset_id").notNull().references(() => mediaAssets.id, { onDelete: "restrict" }),
  altText: text("alt_text").notNull(),
  status: text("status", { enum: ["approved"] }).notNull().default("approved"),
  reviewedBy: text("reviewed_by").notNull(),
  reviewedAt: text("reviewed_at").notNull(),
}, table => [
  primaryKey({ columns: [table.id, table.version] }),
  index("channel_artwork_approved_versions_channel_idx").on(table.organizationId, table.channelId, table.slot),
  index("channel_artwork_approved_versions_asset_idx").on(table.assetId),
  check("channel_artwork_approved_versions_version_check", sql`${table.version} >= 1`),
  check("channel_artwork_approved_versions_status_check", sql`${table.status} = 'approved'`),
]);

export const channelArtworkRevocations = sqliteTable("channel_artwork_revocations", {
  artworkId: text("artwork_id").notNull(),
  artworkVersion: integer("artwork_version").notNull(),
  revokedBy: text("revoked_by").notNull(),
  revokedAt: text("revoked_at").notNull(),
}, table => [
  primaryKey({ columns: [table.artworkId, table.artworkVersion] }),
  foreignKey({
    columns: [table.artworkId, table.artworkVersion],
    foreignColumns: [channelArtworkApprovedVersions.id, channelArtworkApprovedVersions.version],
  }).onDelete("restrict"),
]);

// Managed by 0045: SELECT a.* FROM channel_artwork_approved_versions a WHERE
// NOT EXISTS a matching (artwork_id, artwork_version) in channel_artwork_revocations.
// Serving still requires the exact published snapshot and ready original media bytes.
export const channelArtworkPublicVersions = sqliteView("channel_artwork_public_versions", {
  id: text("id").notNull(),
  version: integer("version").notNull(),
  organizationId: text("organization_id").notNull(),
  channelId: text("channel_id").notNull(),
  slot: text("slot").notNull(),
  assetId: text("asset_id").notNull(),
  altText: text("alt_text").notNull(),
  status: text("status", { enum: ["approved"] }).notNull(),
  reviewedBy: text("reviewed_by").notNull(),
  reviewedAt: text("reviewed_at").notNull(),
}).existing();

export const creatorSubmissions = sqliteTable("creator_submissions", {
  id: text("id").primaryKey().notNull(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "restrict" }),
  channelId: text("channel_id").notNull().references(() => channels.id, { onDelete: "restrict" }),
  mediaId: text("media_id").notNull().references(() => officialChannelMedia.id, { onDelete: "restrict" }),
  status: text("status", { enum: ["draft", "submitted", "changes_requested", "approved"] }).notNull().default("draft"),
  version: integer("version").notNull().default(1),
  draftRevision: integer("draft_revision").notNull().default(1),
  submittedRevision: integer("submitted_revision"),
  submittedMediaFingerprint: text("submitted_media_fingerprint"),
  submittedAt: text("submitted_at"),
  reviewedAt: text("reviewed_at"),
  reviewNote: text("review_note").notNull().default(""),
  createdBy: text("created_by").notNull(),
  updatedBy: text("updated_by").notNull(),
  mutationId: text("mutation_id").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, table => [
  unique("creator_submissions_org_channel_media_unique").on(table.organizationId, table.channelId, table.mediaId),
  index("creator_submissions_channel_queue_idx").on(table.organizationId, table.channelId, sql`${table.updatedAt} DESC`, table.id),
  check("creator_submissions_status_check", sql`${table.status} IN ('draft','submitted','changes_requested','approved')`),
  check("creator_submissions_version_check", sql`${table.version} > 0`),
  check("creator_submissions_draft_revision_check", sql`${table.draftRevision} > 0`),
  check("creator_submissions_submitted_revision_check", sql`${table.submittedRevision} IS NULL OR ${table.submittedRevision} BETWEEN 1 AND ${table.draftRevision}`),
  check("creator_submissions_submission_check", sql`${table.status} = 'draft' OR (${table.submittedRevision} IS NOT NULL AND ${table.submittedAt} IS NOT NULL AND ${table.submittedMediaFingerprint} IS NOT NULL)`),
  check("creator_submissions_reviewed_revision_check", sql`${table.status} NOT IN ('submitted','approved') OR ${table.draftRevision} = ${table.submittedRevision}`),
]);

export const creatorSubmissionRevisions = sqliteTable("creator_submission_revisions", {
  submissionId: text("submission_id").notNull().references(() => creatorSubmissions.id, { onDelete: "restrict" }),
  revision: integer("revision").notNull(),
  title: text("title").notNull(),
  synopsis: text("synopsis").notNull(),
  revisionNotes: text("revision_notes").notNull(),
  captionStatus: text("caption_status", { enum: ["missing", "provided", "not_required"] }).notNull(),
  captionText: text("caption_text").notNull(),
  captionReason: text("caption_reason").notNull(),
  contentSha256: text("content_sha256").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
}, table => [
  primaryKey({ columns: [table.submissionId, table.revision] }),
  check("creator_submission_revisions_revision_check", sql`${table.revision} > 0`),
  check("creator_submission_revisions_title_check", sql`length(trim(${table.title})) BETWEEN 1 AND 200`),
  check("creator_submission_revisions_synopsis_check", sql`length(${table.synopsis}) <= 4000`),
  check("creator_submission_revisions_notes_check", sql`length(${table.revisionNotes}) <= 2000`),
  check("creator_submission_revisions_caption_status_check", sql`${table.captionStatus} IN ('missing','provided','not_required')`),
  check("creator_submission_revisions_caption_bytes_check", sql`length(CAST(${table.captionText} AS BLOB)) <= 49152`),
  check("creator_submission_revisions_caption_reason_check", sql`length(${table.captionReason}) <= 1000`),
  check("creator_submission_revisions_hash_check", sql`length(${table.contentSha256}) = 64`),
  check("creator_submission_revisions_captions_check", sql`(${table.captionStatus} = 'provided' AND length(${table.captionText}) > 0 AND ${table.captionReason} = '') OR
    (${table.captionStatus} = 'not_required' AND length(trim(${table.captionReason})) > 0 AND ${table.captionText} = '') OR
    (${table.captionStatus} = 'missing' AND ${table.captionText} = '' AND ${table.captionReason} = '')`),
]);

export const creatorSubmissionEvents = sqliteTable("creator_submission_events", {
  id: text("id").primaryKey().notNull(),
  submissionId: text("submission_id").notNull(),
  revision: integer("revision").notNull(),
  action: text("action", { enum: ["submitted", "changes_requested", "approved"] }).notNull(),
  actorEmail: text("actor_email").notNull(),
  reviewNote: text("review_note").notNull().default(""),
  mediaFingerprint: text("media_fingerprint").notNull(),
  createdAt: text("created_at").notNull(),
}, table => [
  foreignKey({
    columns: [table.submissionId, table.revision],
    foreignColumns: [creatorSubmissionRevisions.submissionId, creatorSubmissionRevisions.revision],
  }).onDelete("restrict"),
  check("creator_submission_events_action_check", sql`${table.action} IN ('submitted','changes_requested','approved')`),
]);

// Migrations 0050/0051 own scope and immutable evidence triggers.
export const mediaOriginalUploads = sqliteTable("media_original_uploads", {
  id: text("id").primaryKey().notNull(),
  organizationId: text("organization_id").notNull().references(() => organizations.id),
  scopeKind: text("scope_kind").notNull(),
  scopeId: text("scope_id").notNull(),
  actor: text("actor").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  requestSha256: text("request_sha256").notNull(),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  clientFingerprintSha256: text("client_fingerprint_sha256").notNull(),
  storageKey: text("storage_key").notNull(),
  multipartId: text("multipart_id"),
  partSize: integer("part_size").notNull(),
  totalParts: integer("total_parts").notNull(),
  status: text("status").notNull().default("provisioning"),
  objectEtag: text("object_etag"),
  manifestSha256: text("manifest_sha256"),
  verifiedAt: text("verified_at"),
  leaseToken: text("lease_token"),
  leaseUntil: text("lease_until"),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, table => [
  unique("media_original_storage_key_unique").on(table.storageKey),
  unique("media_original_actor_idempotency_unique").on(table.organizationId, table.actor, table.idempotencyKey),
  index("media_original_scope_idx").on(table.organizationId, table.scopeKind, table.scopeId, table.status),
  check("media_original_scope_check", sql.raw("scope_kind IN ('channel','course')")),
  check("media_original_request_hash_check", sql.raw("length(request_sha256)=64")),
  check("media_original_bytes_check", sql.raw("byte_size BETWEEN 1 AND 21474836480")),
  check("media_original_fingerprint_check", sql.raw("length(client_fingerprint_sha256)=64")),
  check("media_original_part_size_check", sql.raw("part_size=8388608")),
  check("media_original_part_count_check", sql.raw("total_parts BETWEEN 1 AND 2560")),
  check("media_original_status_check", sql.raw("status IN ('provisioning','uploading','verifying','verified','quarantined')")),
  check("media_original_verified_check", sql.raw("status <> 'verified' OR (object_etag IS NOT NULL AND length(manifest_sha256)=64 AND verified_at IS NOT NULL)")),
]);
export const mediaOriginalParts = sqliteTable("media_original_parts", {
  originalId: text("original_id").notNull().references(() => mediaOriginalUploads.id),
  partNumber: integer("part_number").notNull(),
  byteSize: integer("byte_size").notNull(),
  etag: text("etag").notNull(),
  sha256: text("sha256").notNull(),
  verifiedAt: text("verified_at"),
}, table => [
  primaryKey({ columns: [table.originalId, table.partNumber] }),
  check("media_original_part_number_check", sql.raw("part_number BETWEEN 1 AND 2560")),
  check("media_original_part_bytes_check", sql.raw("byte_size BETWEEN 1 AND 8388608")),
  check("media_original_part_hash_check", sql.raw("length(sha256)=64")),
]);
export const mediaOriginalReceipts = sqliteTable("media_original_receipts", {
  originalId: text("original_id").primaryKey().notNull().references(() => mediaOriginalUploads.id),
  organizationId: text("organization_id").notNull().references(() => organizations.id),
  scopeKind: text("scope_kind").notNull(),
  scopeId: text("scope_id").notNull(),
  actor: text("actor").notNull(),
  storageKey: text("storage_key").notNull(),
  objectEtag: text("object_etag").notNull(),
  byteSize: integer("byte_size").notNull(),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  checksumAlgorithm: text("checksum_algorithm").notNull(),
  checksum: text("checksum").notNull(),
  provenance: text("provenance").notNull(),
  verifiedAt: text("verified_at").notNull(),
}, table => [
  unique("media_original_receipt_storage_key_unique").on(table.storageKey),
  check("media_original_receipt_algorithm_check", sql.raw("checksum_algorithm='sha256_part_manifest_v1'")),
  check("media_original_receipt_checksum_check", sql.raw("length(checksum)=64")),
  check("media_original_receipt_provenance_check", sql.raw("provenance='authenticated_browser_original'")),
]);
export const mediaOriginalDeliveries = sqliteTable("media_original_deliveries", {
  id: text("id").primaryKey().notNull(),
  originalId: text("original_id").notNull().references(() => mediaOriginalReceipts.originalId),
  organizationId: text("organization_id").notNull().references(() => organizations.id),
  assetId: text("asset_id").notNull(),
  provider: text("provider").notNull(),
  status: text("status").notNull(),
  providerAssetId: text("provider_asset_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, table => [
  unique("media_original_delivery_asset_provider_unique").on(table.assetId, table.provider),
  check("media_original_delivery_provider_check", sql.raw("provider IN ('cloudflare_stream','mux','bunny_stream','aws_mediaconvert')")),
  check("media_original_delivery_status_check", sql.raw("status IN ('submitting','accepted','unconfirmed')")),
]);
export const brandCapabilities = sqliteTable("brand_capabilities", {
  channelId: text("channel_id").primaryKey().notNull().references(() => channels.id, { onDelete: "restrict" }),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "restrict" }),
  plan: text("plan").notNull(),
  version: integer("version").notNull(),
  updatedBy: text("updated_by").notNull(),
  reason: text("reason").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, table => [
  check("brand_capabilities_org_check", sql.raw("organization_id='org_tngo'")),
  check("brand_capabilities_plan_check", sql.raw("plan IN ('standard','premium')")),
  check("brand_capabilities_version_check", sql.raw("typeof(version)='integer' AND version>0")),
  check("brand_capabilities_actor_check", sql.raw("length(trim(updated_by))>0")),
  check("brand_capabilities_reason_check", sql.raw("length(trim(reason)) BETWEEN 8 AND 400")),
]);

// Exact 0053 table/schema appendix for integration into db/schema.ts.
// Uses existing sqliteTable/text/integer/check/uniqueIndex/unique/sql imports, organizations and channels.
// Trigger enforcement remains in 0053_creator_subscription_lifecycle.sql.

export const creatorSubscriptions = sqliteTable("creator_subscriptions", {
  id: text("id").primaryKey().notNull(),
  organizationId: text("organization_id").notNull().default("org_tngo").references(() => organizations.id, { onDelete: "restrict" }),
  companyId: integer("company_id").notNull().default(1),
  websiteId: integer("website_id").notNull().default(1),
  channelId: text("channel_id").notNull().references(() => channels.id, { onDelete: "restrict" }),
  accountUserId: text("account_user_id").notNull(),
  userEmail: text("user_email").notNull(),
  provider: text("provider").notNull().default("stripe"),
  mode: text("mode").notNull().default("test"),
  planId: text("plan_id").notNull().default("creator-usd100-monthly-v1"),
  priceMinor: integer("price_minor").notNull().default(10000),
  currency: text("currency").notNull().default("USD"),
  interval: text("interval").notNull().default("month"),
  acceptedTermsAt: text("accepted_terms_at").notNull(),
  createIdempotencyKey: text("create_idempotency_key").notNull(),
  createRequestSha256: text("create_request_sha256").notNull(),
  status: text("status").notNull().default("creating"),
  stripeCheckoutSessionId: text("stripe_checkout_session_id"),
  checkoutUrl: text("checkout_url"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  stripeCustomerId: text("stripe_customer_id"),
  latestInvoiceId: text("latest_invoice_id"),
  currentPeriodStart: integer("current_period_start"),
  currentPeriodEnd: integer("current_period_end"),
  cancelAtPeriodEnd: integer("cancel_at_period_end").notNull().default(0),
  lastEventCreated: integer("last_event_created").notNull().default(0),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("creator_subscription_session_unique").on(table.stripeCheckoutSessionId).where(sql.raw("stripe_checkout_session_id IS NOT NULL")),
  uniqueIndex("creator_subscription_stripe_unique").on(table.stripeSubscriptionId).where(sql.raw("stripe_subscription_id IS NOT NULL")),
  uniqueIndex("creator_subscription_active_account").on(table.organizationId,table.accountUserId).where(sql.raw("status NOT IN ('canceled','incomplete_expired','checkout_expired')")),
  uniqueIndex("creator_subscription_request_unique").on(table.organizationId,table.accountUserId,table.createIdempotencyKey),
  check("creator_subscription_scope", sql.raw("organization_id='org_tngo' AND company_id=1 AND website_id=1")),
  check("creator_subscription_terms", sql.raw("provider='stripe' AND mode='test' AND plan_id='creator-usd100-monthly-v1' AND price_minor=10000 AND currency='USD' AND interval='month'")),
  check("creator_subscription_identity", sql.raw("account_user_id GLOB 'clerk:user_*' AND length(account_user_id)<=200 AND user_email=lower(trim(user_email)) AND instr(user_email,'@')>1")),
  check("creator_subscription_hash", sql.raw("length(create_request_sha256)=64 AND create_request_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("creator_subscription_status", sql.raw("status IN ('creating','checkout_open','checkout_expired','incomplete','active','past_due','unpaid','canceled','incomplete_expired','paused')")),
  check("creator_subscription_period", sql.raw("(current_period_start IS NULL AND current_period_end IS NULL) OR (typeof(current_period_start)='integer' AND typeof(current_period_end)='integer' AND current_period_start>0 AND current_period_end>current_period_start)")),
  check("creator_subscription_revision", sql.raw("version>=1 AND typeof(version)='integer' AND cancel_at_period_end IN (0,1) AND last_event_created>=0")),
  check("creator_subscription_provider_binding", sql.raw("(stripe_subscription_id IS NULL AND stripe_customer_id IS NULL) OR (stripe_subscription_id GLOB 'sub_*' AND stripe_customer_id GLOB 'cus_*' AND stripe_checkout_session_id IS NOT NULL)")),
  check("creator_subscription_checkout", sql.raw("checkout_url IS NULL OR (stripe_checkout_session_id GLOB 'cs_test_*' AND checkout_url LIKE 'https://checkout.stripe.com/%')")),
]);

export const creatorSubscriptionInvoices = sqliteTable("creator_subscription_invoices", {
  id: text("id").primaryKey().notNull(),
  subscriptionId: text("subscription_id").notNull().references(() => creatorSubscriptions.id, { onDelete: "restrict" }),
  organizationId: text("organization_id").notNull().default("org_tngo"),
  companyId: integer("company_id").notNull().default(1),
  websiteId: integer("website_id").notNull().default(1),
  mode: text("mode").notNull().default("test"),
  currency: text("currency").notNull().default("USD"),
  totalMinor: integer("total_minor").notNull().default(10000),
  paidMinor: integer("paid_minor").notNull().default(0),
  refundedMinor: integer("refunded_minor").notNull().default(0),
  disputed: integer("disputed").notNull().default(0),
  status: text("status").notNull(),
  periodStart: integer("period_start").notNull(),
  periodEnd: integer("period_end").notNull(),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  stripeChargeId: text("stripe_charge_id"),
  sourceSha256: text("source_sha256").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("creator_invoice_charge_unique").on(table.stripeChargeId).where(sql.raw("stripe_charge_id IS NOT NULL")),
  uniqueIndex("creator_invoice_payment_unique").on(table.stripePaymentIntentId).where(sql.raw("stripe_payment_intent_id IS NOT NULL")),
  index("creator_invoice_subscription_idx").on(table.subscriptionId,table.periodEnd),
  check("creator_invoice_scope", sql.raw("organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'")),
  check("creator_invoice_money", sql.raw("currency='USD' AND total_minor=10000 AND paid_minor IN (0,10000) AND typeof(refunded_minor)='integer' AND refunded_minor BETWEEN 0 AND paid_minor AND disputed IN (0,1)")),
  check("creator_invoice_status", sql.raw("status IN ('draft','open','paid','void','uncollectible') AND (status<>'paid' OR (paid_minor=10000 AND stripe_payment_intent_id IS NOT NULL AND stripe_charge_id IS NOT NULL))")),
  check("creator_invoice_period", sql.raw("typeof(period_start)='integer' AND typeof(period_end)='integer' AND period_start>0 AND period_end>period_start")),
  check("creator_invoice_hash", sql.raw("length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("creator_invoice_version", sql.raw("typeof(version)='integer' AND version>=1")),
]);

export const creatorSubscriptionEvents = sqliteTable("creator_subscription_events", {
  eventId: text("event_id").primaryKey().notNull(),
  subscriptionId: text("subscription_id").notNull().references(() => creatorSubscriptions.id, { onDelete: "restrict" }),
  organizationId: text("organization_id").notNull().default("org_tngo"),
  mode: text("mode").notNull().default("test"),
  eventType: text("event_type").notNull(),
  payloadSha256: text("payload_sha256").notNull(),
  observedSha256: text("observed_sha256").notNull(),
  outcome: text("outcome").notNull(),
  providerCreated: integer("provider_created").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("creator_subscription_events_idx").on(table.subscriptionId,table.createdAt),
  check("creator_subscription_events_organization_id_check", sql.raw("organization_id='org_tngo'")),
  check("creator_subscription_events_mode_check", sql.raw("mode='test'")),
  check("creator_subscription_events_payload_sha256_check", sql.raw("length(payload_sha256)=64 AND payload_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("creator_subscription_events_observed_sha256_check", sql.raw("length(observed_sha256)=64 AND observed_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("creator_subscription_events_outcome_check", sql.raw("outcome IN ('applied','observed')")),
  check("creator_subscription_events_provider_created_check", sql.raw("provider_created>=0")),
]);

export const creatorSubscriptionCommands = sqliteTable("creator_subscription_commands", {
  id: text("id").primaryKey().notNull(),
  subscriptionId: text("subscription_id").notNull().references(() => creatorSubscriptions.id, { onDelete: "restrict" }),
  accountUserId: text("account_user_id").notNull(),
  action: text("action").notNull().default("cancel_at_period_end"),
  status: text("status").notNull().default("pending"),
  createdAt: text("created_at").notNull(),
  confirmedAt: text("confirmed_at"),
}, (table) => [
  unique("creator_subscription_commands_subscription_id_unique").on(table.subscriptionId),
  check("creator_subscription_commands_action_check", sql.raw("action='cancel_at_period_end'")),
  check("creator_subscription_commands_status_check", sql.raw("status IN ('pending','confirmed')")),
]);

export const creatorMediaPublications = sqliteTable("creator_media_publications", {
  mediaId: text("media_id").primaryKey().notNull().references(() => officialChannelMedia.id, { onDelete: "restrict" }),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "restrict" }),
  channelId: text("channel_id").notNull().references(() => channels.id, { onDelete: "restrict" }),
  submissionId: text("submission_id").notNull().references(() => creatorSubmissions.id, { onDelete: "restrict" }),
  submissionRevision: integer("submission_revision").notNull(),
  contentSha256: text("content_sha256").notNull(),
  mediaFingerprint: text("media_fingerprint").notNull(),
  mediaReleaseVersion: integer("media_release_version").notNull(),
  seriesTitle: text("series_title").notNull().default(""),
  videoFormat: text("video_format", { enum: ["film", "short_form"] }).notNull(),
  status: text("status", { enum: ["published", "withdrawn"] }).notNull(),
  version: integer("version").notNull(),
  publicationToken: text("publication_token").notNull(),
  publishedBy: text("published_by").notNull(),
  publishedAt: text("published_at").notNull(),
  updatedBy: text("updated_by").notNull(),
  updatedAt: text("updated_at").notNull(),
}, table => [
  foreignKey({
    columns: [table.submissionId, table.submissionRevision],
    foreignColumns: [creatorSubmissionRevisions.submissionId, creatorSubmissionRevisions.revision],
  }).onDelete("restrict"),
  index("creator_media_publications_channel_idx").on(table.organizationId, table.channelId, table.status, sql`${table.publishedAt} DESC`, table.mediaId),
  check("creator_media_publications_org_check", sql`${table.organizationId} = 'org_tngo'`),
  check("creator_media_publications_revision_check", sql`${table.submissionRevision} > 0`),
  check("creator_media_publications_hash_check", sql`length(${table.contentSha256}) = 64`),
  check("creator_media_publications_fingerprint_check", sql`json_valid(${table.mediaFingerprint})`),
  check("creator_media_publications_release_version_check", sql`${table.mediaReleaseVersion} > 0`),
  check("creator_media_publications_series_check", sql`length(${table.seriesTitle}) <= 100`),
  check("creator_media_publications_format_check", sql`${table.videoFormat} IN ('film','short_form')`),
  check("creator_media_publications_status_check", sql`${table.status} IN ('published','withdrawn')`),
  check("creator_media_publications_version_check", sql`${table.version} > 0`),
]);

// Exact 0056 schema appendix; append in root integration only.
// Reuses existing sqliteTable/text/integer/index/check/unique/sql, organizations and channels.
// Trigger enforcement stays in 0056_instructor_booking_usage.sql.

export const instructorBookingRecords = sqliteTable("instructor_booking_records", {
  id: text("id").primaryKey().notNull(),
  organizationId: text("organization_id").notNull().default("org_tngo").references(() => organizations.id, { onDelete: "restrict" }),
  companyId: integer("company_id").notNull().default(1),
  websiteId: integer("website_id").notNull().default(1),
  nativeEventId: integer("native_event_id").notNull(),
  nativeTypeId: integer("native_type_id").notNull(),
  nativePartnerId: integer("native_partner_id").notNull(),
  customerAccountUserId: text("customer_account_user_id").notNull(),
  instructorChannelId: text("instructor_channel_id").notNull().references(() => channels.id, { onDelete: "restrict" }),
  mappingRevision: integer("mapping_revision").notNull(),
  scheduleBasedOn: text("schedule_based_on").notNull(),
  assignmentId: integer("assignment_id").notNull(),
  status: text("status").notNull(),
  wasConfirmed: integer("was_confirmed").notNull().default(0),
  startsAt: text("starts_at").notNull(),
  endsAt: text("ends_at").notNull(),
  sourceUpdatedAt: text("source_updated_at").notNull(),
  sourceSha256: text("source_sha256").notNull(),
  observedAt: text("observed_at").notNull(),
  paymentStatus: text("payment_status").notNull(),
  sourceJson: text("source_json").notNull(),
  version: integer("version").notNull().default(1),
}, (table) => [
  unique("instructor_booking_native_event_unique").on(table.nativeEventId),
  check("instructor_booking_confirmation", sql.raw("was_confirmed IN (0,1)")),
  check("instructor_booking_scope", sql.raw("organization_id='org_tngo' AND company_id=1 AND website_id=1")),
  check("instructor_booking_ids", sql.raw("native_event_id>0 AND native_type_id>0 AND native_partner_id>0 AND assignment_id>0 AND mapping_revision>0")),
  check("instructor_booking_customer", sql.raw("customer_account_user_id GLOB 'clerk:user_*' AND length(customer_account_user_id)<=200")),
  check("instructor_booking_status", sql.raw("status IN ('request','booked','attended','no_show','cancelled')")),
  check("instructor_booking_assignment", sql.raw("schedule_based_on IN ('users','resources')")),
  check("instructor_booking_period", sql.raw("starts_at<ends_at AND julianday(starts_at) IS NOT NULL AND julianday(ends_at) IS NOT NULL")),
  check("instructor_booking_source", sql.raw("length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*' AND json_valid(source_json) AND version>0")),
  check("instructor_booking_payment", sql.raw("payment_status IN ('not_required','unverified')")),
  index("instructor_booking_channel_index").on(table.instructorChannelId,table.startsAt),
  index("instructor_booking_customer_index").on(table.customerAccountUserId,table.startsAt),
]);

export const instructorBookingCancellations = sqliteTable("instructor_booking_cancellations", {
  bookingId: text("booking_id").primaryKey().notNull().references(() => instructorBookingRecords.id, { onDelete: "restrict" }),
  accountUserId: text("account_user_id").notNull(),
  requestedAt: text("requested_at").notNull(),
  requestSha256: text("request_sha256").notNull(),
}, (table) => [
  check("instructor_booking_cancel_hash", sql.raw("length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^a-f0-9]*'")),
]);

export const instructorBookingUsage = sqliteTable("instructor_booking_usage", {
  id: text("id").primaryKey().notNull(),
  bookingId: text("booking_id").notNull().references(() => instructorBookingRecords.id, { onDelete: "restrict" }),
  provider: text("provider").notNull(),
  measurementId: text("measurement_id").notNull(),
  sourceVersion: integer("source_version").notNull(),
  quantityBytes: integer("quantity_bytes").notNull(),
  periodStart: text("period_start").notNull(),
  periodEnd: text("period_end").notNull(),
  observedAt: text("observed_at").notNull(),
  sourceSha256: text("source_sha256").notNull(),
  tariffId: text("tariff_id"),
  amountMinor: integer("amount_minor"),
  pricingStatus: text("pricing_status").notNull().default("unpriced"),
}, (table) => [
  unique("instructor_booking_usage_identity").on(table.provider,table.measurementId,table.sourceVersion),
  check("instructor_booking_usage_provider", sql.raw("provider IN ('cloudflare_stream','cloudflare_r2','mux')")),
  check("instructor_booking_usage_quantity", sql.raw("typeof(quantity_bytes)='integer' AND quantity_bytes>=0 AND quantity_bytes<=9007199254740991 AND source_version>0 AND typeof(source_version)='integer'")),
  check("instructor_booking_usage_period", sql.raw("period_start<period_end AND julianday(period_start) IS NOT NULL AND julianday(period_end) IS NOT NULL AND period_end<=observed_at")),
  check("instructor_booking_usage_source", sql.raw("length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("instructor_booking_usage_unpriced", sql.raw("tariff_id IS NULL AND amount_minor IS NULL AND pricing_status='unpriced'")),
]);

export const merchandiseCarts = sqliteTable("merchandise_carts", {
 organizationId: text("organization_id").notNull().default("org_tngo"),
 accountUserId: text("account_user_id").notNull(),
 version: integer("version").notNull(),
 linesJson: text("lines_json").notNull(),
 updatedAt: text("updated_at").notNull(),
}, table => [
 primaryKey({columns:[table.organizationId,table.accountUserId]}),
 check("merchandise_carts_org_check",sql.raw("organization_id='org_tngo'")),
 check("merchandise_carts_account_check",sql.raw("account_user_id LIKE 'clerk:user_%'")),
 check("merchandise_carts_version_check",sql.raw("version>0")),
 check("merchandise_carts_lines_check",sql.raw("json_valid(lines_json)")),
]);

export const merchandiseOrders = sqliteTable("merchandise_orders", {
 id: text("id").primaryKey().notNull(),
 organizationId: text("organization_id").notNull().default("org_tngo"),
 companyId: integer("company_id").notNull().default(1),
 websiteId: integer("website_id").notNull().default(1),
 mode: text("mode").notNull().default("test"),
 accountUserId: text("account_user_id").notNull(),
 idempotencyKey: text("idempotency_key").notNull(),
 requestSha256: text("request_sha256").notNull(),
 cartVersion: integer("cart_version").notNull(),
 version: integer("version").notNull().default(1),
 status: text("status").notNull(),
 basketJson: text("basket_json").notNull(),
 nativeJson: text("native_json"),
 checkoutJson: text("checkout_json"),
 settlementJson: text("settlement_json"),
 operationToken: text("operation_token").notNull(),
 createdAt: text("created_at").notNull(),
 updatedAt: text("updated_at").notNull(),
}, table => [
 unique("merchandise_orders_idempotency_unique").on(table.organizationId,table.accountUserId,table.idempotencyKey),
 unique("merchandise_orders_cart_unique").on(table.organizationId,table.accountUserId,table.cartVersion),
 index("merchandise_orders_account").on(table.organizationId,table.accountUserId,sql.raw("created_at DESC")),
 check("merchandise_orders_org_check",sql.raw("organization_id='org_tngo'")),
 check("merchandise_orders_company_check",sql.raw("company_id=1")),
 check("merchandise_orders_website_check",sql.raw("website_id=1")),
 check("merchandise_orders_mode_check",sql.raw("mode='test'")),
 check("merchandise_orders_account_check",sql.raw("account_user_id LIKE 'clerk:user_%'")),
 check("merchandise_orders_hash_check",sql.raw("length(request_sha256)=64")),
 check("merchandise_orders_cart_version_check",sql.raw("cart_version>0")),
 check("merchandise_orders_version_check",sql.raw("version>0")),
 check("merchandise_orders_status_check",sql.raw("status IN ('preparing','outcome_unknown','quoted','checkout_pending','payment_pending','paid','partially_refunded','refunded')")),
 check("merchandise_orders_basket_check",sql.raw("json_valid(basket_json)")),
 check("merchandise_orders_native_check",sql.raw("native_json IS NULL OR json_valid(native_json)")),
 check("merchandise_orders_checkout_check",sql.raw("checkout_json IS NULL OR json_valid(checkout_json)")),
 check("merchandise_orders_settlement_check",sql.raw("settlement_json IS NULL OR json_valid(settlement_json)")),
]);

export const merchandiseOrderEvents = sqliteTable("merchandise_order_events", {
 id: text("id").primaryKey().notNull(),
 organizationId: text("organization_id").notNull().default("org_tngo"),
 orderId: text("order_id").notNull().references(()=>merchandiseOrders.id),
 accountUserId: text("account_user_id").notNull(),
 action: text("action").notNull(),
 orderVersion: integer("order_version").notNull(),
 receiptSha256: text("receipt_sha256").notNull(),
 payloadJson: text("payload_json").notNull(),
 createdAt: text("created_at").notNull(),
}, table => [
 unique("merchandise_order_events_version_unique").on(table.orderId,table.orderVersion),
 check("merchandise_order_events_org_check",sql.raw("organization_id='org_tngo'")),
 check("merchandise_order_events_version_check",sql.raw("order_version>0")),
 check("merchandise_order_events_hash_check",sql.raw("length(receipt_sha256)=64")),
 check("merchandise_order_events_payload_check",sql.raw("json_valid(payload_json)")),
]);

// Append only after root integrates 0059_merchandise_shipping.sql.
// Uses the existing sqliteTable/text/integer/check/unique/sql imports.
export const merchandiseShipping = sqliteTable("merchandise_shipping", {
 orderId: text("order_id").primaryKey().notNull().references(()=>merchandiseOrders.id),
 organizationId: text("organization_id").notNull().default("org_tngo"),
 companyId: integer("company_id").notNull().default(1),
 websiteId: integer("website_id").notNull().default(1),
 accountUserId: text("account_user_id").notNull(),
 version: integer("version").notNull(),
 state: text("state").notNull(),
 draftJson: text("draft_json").notNull(),
 selectionJson: text("selection_json"),
 operationToken: text("operation_token").notNull(),
 createdAt: text("created_at").notNull(),
 updatedAt: text("updated_at").notNull(),
}, table=>[
 check("merchandise_shipping_org_check",sql.raw("organization_id='org_tngo'")),
 check("merchandise_shipping_company_check",sql.raw("company_id=1")),
 check("merchandise_shipping_website_check",sql.raw("website_id=1")),
 check("merchandise_shipping_account_check",sql.raw("account_user_id LIKE 'clerk:user_%'")),
 check("merchandise_shipping_version_check",sql.raw("version>0")),
 check("merchandise_shipping_state_check",sql.raw("state IN ('awaiting_delivery','rate_pending','rate_ready','confirmation_pending','applied')")),
 check("merchandise_shipping_draft_check",sql.raw("json_valid(draft_json)")),
 check("merchandise_shipping_selection_check",sql.raw("selection_json IS NULL OR json_valid(selection_json)")),
]);
export const merchandiseShippingEvents = sqliteTable("merchandise_shipping_events", {
 id: text("id").primaryKey().notNull(),
 organizationId: text("organization_id").notNull().default("org_tngo"),
 orderId: text("order_id").notNull().references(()=>merchandiseShipping.orderId),
 accountUserId: text("account_user_id").notNull(),
 shippingVersion: integer("shipping_version").notNull(),
 action: text("action").notNull(),
 receiptSha256: text("receipt_sha256").notNull(),
 payloadJson: text("payload_json").notNull(),
 createdAt: text("created_at").notNull(),
}, table=>[
 unique("merchandise_shipping_events_version_unique").on(table.orderId,table.shippingVersion),
 check("merchandise_shipping_events_org_check",sql.raw("organization_id='org_tngo'")),
 check("merchandise_shipping_events_version_check",sql.raw("shipping_version>0")),
 check("merchandise_shipping_events_hash_check",sql.raw("length(receipt_sha256)=64")),
 check("merchandise_shipping_events_payload_check",sql.raw("json_valid(payload_json)")),
]);
// SQL scope triggers are preserved by migration; Drizzle does not model triggers.
// Journal index 59 / tag 0059_merchandise_shipping; root chooses monotonic time.
// No existing table data is rebuilt or deleted.

// Append to db/schema.ts after the existing declarations. Existing sql/check/index/integer/text/unique/uniqueIndex imports suffice.
// SQL-only immutable and monotonic triggers remain authoritative in migration 0060.

export const advertisingAccountingContracts = sqliteTable("advertising_accounting_contracts", {
  id: text("id").notNull().primaryKey(),
  organizationId: text("organization_id").notNull().default("org_tngo").references(() => organizations.id, { onDelete: "restrict" }),
  companyId: integer("company_id").notNull().default(1),
  websiteId: integer("website_id").notNull().default(1),
  mode: text("mode").notNull().default("test"),
  messageId: text("message_id").notNull().references(() => partnerMessages.id, { onDelete: "restrict" }),
  messageVersion: integer("message_version").notNull(),
  contentSha256: text("content_sha256").notNull(),
  contentJson: text("content_json").notNull(),
  sponsorAccountUserId: text("sponsor_account_user_id").notNull(),
  sponsorChannelId: text("sponsor_channel_id").notNull().references(() => channels.id, { onDelete: "restrict" }),
  nativeOrderId: integer("native_order_id").notNull().unique(),
  reference: text("reference").notNull().unique(),
  mappingJson: text("mapping_json").notNull(),
  mappingSha256: text("mapping_sha256").notNull(),
  grossMinor: integer("gross_minor").notNull(),
  currency: text("currency").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [
  check("advertising_contract_scope", sql`organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'`),
  check("advertising_contract_revision", sql`message_version>0 AND native_order_id>0`),
  check("advertising_contract_account", sql`sponsor_account_user_id GLOB 'clerk:user_*' AND length(sponsor_account_user_id)<=200`),
  check("advertising_contract_money", sql`gross_minor>0 AND gross_minor<=9007199254740991 AND length(currency)=3 AND currency=upper(currency)`),
  check("advertising_contract_hash", sql`length(content_sha256)=64 AND content_sha256 NOT GLOB '*[^a-f0-9]*' AND length(mapping_sha256)=64 AND mapping_sha256 NOT GLOB '*[^a-f0-9]*'`),
  check("advertising_contract_json", sql`json_valid(content_json) AND json_valid(mapping_json)`),
  index("advertising_contract_account_index").on(table.sponsorAccountUserId, table.createdAt, table.id),
  uniqueIndex("advertising_contract_review_unique").on(table.messageId, table.messageVersion),
]);

export const advertisingAccountingObservations = sqliteTable("advertising_accounting_observations", {
  id: text("id").notNull().primaryKey(),
  contractId: text("contract_id").notNull().references(() => advertisingAccountingContracts.id, { onDelete: "restrict" }),
  sourceSha256: text("source_sha256").notNull(),
  mappingSha256: text("mapping_sha256").notNull(),
  sourceUpdatedAt: text("source_updated_at").notNull(),
  observedAt: text("observed_at").notNull(),
  sequence: integer("sequence").notNull(),
  grossMinor: integer("gross_minor").notNull(),
  paidMinor: integer("paid_minor").notNull(),
  refundedMinor: integer("refunded_minor").notNull(),
  disputed: integer("disputed").notNull(),
  paymentState: text("payment_state").notNull(),
  observationJson: text("observation_json").notNull(),
  allocationJson: text("allocation_json").notNull(),
}, (table) => [
  check("advertising_observation_hash", sql`length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*' AND length(mapping_sha256)=64 AND mapping_sha256 NOT GLOB '*[^a-f0-9]*'`),
  check("advertising_observation_money", sql`gross_minor>0 AND gross_minor<=9007199254740991 AND paid_minor IN (0,gross_minor) AND refunded_minor BETWEEN 0 AND paid_minor AND disputed IN (0,1)`),
  check("advertising_observation_state", sql`payment_state IN ('pending','paid','partially_refunded','refunded','disputed') AND sequence>0`),
  check("advertising_observation_json", sql`json_valid(observation_json) AND json_valid(allocation_json)`),
  unique("advertising_observation_sequence_unique").on(table.contractId, table.sequence),
]);

// Append after instructorBookingRecords in db/schema.ts. Root owns schema and journal.
// Immutable/current-booking/monotonic triggers remain in 0061_instructor_booking_payments.sql.
export const instructorBookingPaymentContracts = sqliteTable("instructor_booking_payment_contracts", {
 id:text("id").notNull().primaryKey(),
 bookingId:text("booking_id").notNull().unique().references(()=>instructorBookingRecords.id,{onDelete:"restrict"}),
 organizationId:text("organization_id").notNull().default("org_tngo").references(()=>organizations.id,{onDelete:"restrict"}),
 companyId:integer("company_id").notNull().default(1),websiteId:integer("website_id").notNull().default(1),mode:text("mode").notNull().default("test"),
 customerAccountUserId:text("customer_account_user_id").notNull(),
 instructorChannelId:text("instructor_channel_id").notNull().references(()=>channels.id,{onDelete:"restrict"}),
 nativeEventId:integer("native_event_id").notNull().unique(),nativeBookingId:integer("native_booking_id").notNull().unique(),
 nativeOrderId:integer("native_order_id").notNull().unique(),nativeOrderLineId:integer("native_order_line_id").notNull().unique(),
 nativeInvoiceId:integer("native_invoice_id").notNull().unique(),mappingJson:text("mapping_json").notNull(),mappingSha256:text("mapping_sha256").notNull(),
 grossMinor:integer("gross_minor").notNull(),currency:text("currency").notNull(),createdAt:text("created_at").notNull(),
},()=>[
 check("booking_payment_contract_scope",sql`organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'`),
 check("booking_payment_contract_ids",sql`native_event_id>0 AND native_booking_id>0 AND native_order_id>0 AND native_order_line_id>0 AND native_invoice_id>0`),
 check("booking_payment_contract_money",sql`typeof(gross_minor)='integer' AND gross_minor>0 AND gross_minor<=9007199254740991 AND length(currency)=3 AND currency=upper(currency)`),
 check("booking_payment_contract_hash",sql`length(mapping_sha256)=64 AND mapping_sha256 NOT GLOB '*[^a-f0-9]*' AND json_valid(mapping_json)`),
]);
export const instructorBookingPaymentObservations = sqliteTable("instructor_booking_payment_observations",{
 id:text("id").notNull().primaryKey(),
 contractId:text("contract_id").notNull().references(()=>instructorBookingPaymentContracts.id,{onDelete:"restrict"}),
 sequence:integer("sequence").notNull(),bookingVersion:integer("booking_version").notNull(),bookingSourceSha256:text("booking_source_sha256").notNull(),
 nativeSourceSha256:text("native_source_sha256").notNull(),sourceUpdatedAt:text("source_updated_at").notNull(),observedAt:text("observed_at").notNull(),
 grossMinor:integer("gross_minor").notNull(),paidMinor:integer("paid_minor").notNull(),refundedMinor:integer("refunded_minor").notNull(),
 disputed:integer("disputed").notNull(),paymentState:text("payment_state").notNull(),observationJson:text("observation_json").notNull(),allocationJson:text("allocation_json").notNull(),
},table=>[
 unique("booking_payment_sequence_unique").on(table.contractId,table.sequence),
 check("booking_payment_observation_hash",sql`length(booking_source_sha256)=64 AND booking_source_sha256 NOT GLOB '*[^a-f0-9]*' AND length(native_source_sha256)=64 AND native_source_sha256 NOT GLOB '*[^a-f0-9]*'`),
 check("booking_payment_observation_money",sql`typeof(gross_minor)='integer' AND gross_minor>0 AND gross_minor<=9007199254740991 AND paid_minor IN (0,gross_minor) AND refunded_minor BETWEEN 0 AND paid_minor AND disputed IN (0,1)`),
 check("booking_payment_observation_state",sql`payment_state IN ('pending','paid','partially_refunded','refunded','disputed') AND sequence>0 AND booking_version>0`),
 check("booking_payment_observation_json",sql`json_valid(observation_json) AND json_valid(allocation_json)`),
]);

export const broadcastCaptureSessions = sqliteTable("broadcast_capture_sessions", {
  id: text("id").notNull().primaryKey(),
  organizationId: text("organization_id").notNull(),
  channelId: text("channel_id").notNull(),
  eventId: text("event_id").notNull().references(() => broadcastEvents.id, { onDelete: "restrict" }),
  startClaimId: text("start_claim_id").notNull().references(() => broadcastOperationClaims.id, { onDelete: "restrict" }),
  startClaimKey: text("start_claim_key").notNull(),
  startClaimSha256: text("start_claim_sha256").notNull(),
  startClaimEventVersion: integer("start_claim_event_version").notNull(),
  initiatedBy: text("initiated_by").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  requestSha256: text("request_sha256").notNull(),
  sourceEventVersion: integer("source_event_version").notNull(),
  providerInputId: text("provider_input_id").notNull(),
  ingestSecretId: text("ingest_secret_id").notNull().references(() => channelSecretVersions.id, { onDelete: "restrict" }),
  ingestSecretVersion: integer("ingest_secret_version").notNull(),
  container: text("container").notNull(),
  contextSha256: text("context_sha256").notNull(),
  status: text("status").notNull().default("reserved"),
  boundEventVersion: integer("bound_event_version").notNull(),
  leaseUntil: text("lease_until").notNull(),
  version: integer("version").notNull().default(1),
  lastReceiptIndex: integer("last_receipt_index").notNull().default(0),
  nextSegment: integer("next_segment").notNull().default(1),
  retainedBytes: integer("retained_bytes").notNull().default(0),
  acknowledgedBytes: integer("acknowledged_bytes").notNull().default(0),
  receiptHeadSha256: text("receipt_head_sha256").notNull().default("0000000000000000000000000000000000000000000000000000000000000000"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  unique("broadcast_capture_sessions_organization_id_initiated_by_idempotency_key_unique").on(table.organizationId, table.initiatedBy, table.idempotencyKey),
  unique("broadcast_capture_sessions_event_id_start_claim_id_unique").on(table.eventId, table.startClaimId),
  check("broadcast_capture_sessions_check_1", sql.raw("organization_id='org_tngo'")),
  check("broadcast_capture_sessions_check_2", sql.raw("channel_id='channel_tngo_originals'")),
  check("broadcast_capture_sessions_check_3", sql.raw("start_claim_event_version>0")),
  check("broadcast_capture_sessions_check_4", sql.raw("source_event_version>0")),
  check("broadcast_capture_sessions_check_5", sql.raw("length(provider_input_id)=32")),
  check("broadcast_capture_sessions_check_6", sql.raw("ingest_secret_version>0")),
  check("broadcast_capture_sessions_check_7", sql.raw("container IN ('video/x-flv','video/mp2t','video/x-matroska')")),
  check("broadcast_capture_sessions_check_8", sql.raw("length(context_sha256)=64")),
  check("broadcast_capture_sessions_check_9", sql.raw("status IN ('reserved','capturing','interrupted','source_eof')")),
  check("broadcast_capture_sessions_check_10", sql.raw("bound_event_version>0")),
  check("broadcast_capture_sessions_check_11", sql.raw("version>0")),
  check("broadcast_capture_sessions_check_12", sql.raw("last_receipt_index>=0")),
  check("broadcast_capture_sessions_check_13", sql.raw("next_segment>0")),
  check("broadcast_capture_sessions_check_14", sql.raw("retained_bytes BETWEEN 0 AND 21474836480")),
  check("broadcast_capture_sessions_check_15", sql.raw("acknowledged_bytes>=0 AND acknowledged_bytes<=retained_bytes")),
  check("broadcast_capture_sessions_check_16", sql.raw("length(id)=36 AND length(start_claim_sha256)=64 AND length(request_sha256)=64 AND length(receipt_head_sha256)=64")),
  uniqueIndex("broadcast_capture_event_active_unique").on(table.eventId).where(sql.raw("status IN ('reserved','capturing')"))
]);

export const broadcastCaptureReceipts = sqliteTable("broadcast_capture_receipts", {
  sessionId: text("session_id").notNull().references(() => broadcastCaptureSessions.id, { onDelete: "restrict" }),
  receiptIndex: integer("receipt_index").notNull(),
  sessionVersion: integer("session_version").notNull(),
  eventVersion: integer("event_version").notNull(),
  kind: text("kind").notNull(),
  mode: text("mode").notNull(),
  previousSha256: text("previous_sha256").notNull(),
  receiptSha256: text("receipt_sha256").notNull(),
  bodyJson: text("body_json").notNull(),
  resultStatus: text("result_status").notNull(),
  nextSegment: integer("next_segment").notNull(),
  retainedBytes: integer("retained_bytes").notNull(),
  acknowledgedBytes: integer("acknowledged_bytes").notNull(),
  observedBy: text("observed_by").notNull(),
  observedAt: text("observed_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.sessionId, table.receiptIndex] }),
  unique("broadcast_capture_receipts_session_id_receipt_sha256_unique").on(table.sessionId, table.receiptSha256),
  check("broadcast_capture_receipts_check_1", sql.raw("receipt_index>0")),
  check("broadcast_capture_receipts_check_2", sql.raw("session_version>0")),
  check("broadcast_capture_receipts_check_3", sql.raw("event_version>0")),
  check("broadcast_capture_receipts_check_4", sql.raw("kind IN ('capture_started','original_segment','forward_acknowledged','source_eof','interrupted')")),
  check("broadcast_capture_receipts_check_5", sql.raw("mode IN ('live','recovery')")),
  check("broadcast_capture_receipts_check_6", sql.raw("length(previous_sha256)=64")),
  check("broadcast_capture_receipts_check_7", sql.raw("length(receipt_sha256)=64")),
  check("broadcast_capture_receipts_check_8", sql.raw("json_valid(body_json) AND length(body_json)<=8192")),
  check("broadcast_capture_receipts_check_9", sql.raw("result_status IN ('capturing','interrupted','source_eof')")),
  check("broadcast_capture_receipts_check_10", sql.raw("next_segment>0")),
  check("broadcast_capture_receipts_check_11", sql.raw("retained_bytes BETWEEN 0 AND 21474836480")),
  check("broadcast_capture_receipts_check_12", sql.raw("acknowledged_bytes>=0 AND acknowledged_bytes<=retained_bytes")),
  check("broadcast_capture_receipts_check_13", sql.raw("json_extract(body_json,'$.kind')=kind")),
  check("broadcast_capture_receipts_check_14", sql.raw("json_extract(body_json,'$.previousReceiptSha256')=previous_sha256")),
  check("broadcast_capture_receipts_check_15", sql.raw("json_extract(body_json,'$.receiptSha256')=receipt_sha256")),
  check("broadcast_capture_receipts_check_16", sql.raw("(kind='source_eof' AND result_status='source_eof') OR\n       (kind<>'source_eof' AND result_status=CASE WHEN mode='recovery' OR kind='interrupted' THEN 'interrupted' ELSE 'capturing' END)"))
]);

export const instructorBookingOperations = sqliteTable("instructor_booking_operations", {
  id: text("id").primaryKey().notNull(),
  organizationId: text("organization_id").notNull().default("org_tngo").references(() => organizations.id, {onDelete:"restrict"}),
  companyId: integer("company_id").notNull().default(1),
  websiteId: integer("website_id").notNull().default(1),
  accountUserId: text("account_user_id").notNull(),
  instructorChannelId: text("instructor_channel_id").notNull().references(() => channels.id, {onDelete:"restrict"}),
  requestKey: text("request_key").notNull(),
  operationKind: text("operation_kind").notNull(),
  bookingId: text("booking_id").references(() => instructorBookingRecords.id, {onDelete:"restrict"}),
  requestSha256: text("request_sha256").notNull(),
  requestJson: text("request_json").notNull(),
  status: text("status").notNull().default("prepared"),
  claimToken: text("claim_token"),
  outcomeJson: text("outcome_json"),
  errorCode: text("error_code"),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  unique("instructor_booking_operation_identity").on(table.accountUserId, table.requestKey),
  index("instructor_booking_operation_account").on(table.accountUserId, table.createdAt),
  check("instructor_booking_operation_scope", sql.raw("organization_id='org_tngo' AND company_id=1 AND website_id=1")),
  check("instructor_booking_operation_subject", sql.raw("account_user_id GLOB 'clerk:user_*' AND length(account_user_id)<=200")),
  check("instructor_booking_operation_key", sql.raw("length(request_key) BETWEEN 16 AND 100")),
  check("instructor_booking_operation_kind", sql.raw("operation_kind IN ('reserve','cancel') AND (operation_kind<>'cancel' OR booking_id IS NOT NULL)")),
  check("instructor_booking_operation_hash", sql.raw("length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^a-f0-9]*' AND json_valid(request_json)")),
  check("instructor_booking_operation_state", sql.raw("status IN ('prepared','executing','outcome_unknown','confirmed','rejected')")),
  check("instructor_booking_operation_claim", sql.raw("(status='prepared' AND claim_token IS NULL) OR (status<>'prepared' AND claim_token IS NOT NULL AND length(claim_token)=36)")),
  check("instructor_booking_operation_outcome", sql.raw("(status='confirmed' AND outcome_json IS NOT NULL AND json_valid(outcome_json)) OR (status<>'confirmed' AND outcome_json IS NULL)")),
  check("instructor_booking_operation_error", sql.raw("error_code IS NULL OR length(error_code) BETWEEN 3 AND 100")),
  check("instructor_booking_operation_version", sql.raw("typeof(version)='integer' AND version>0")),
  check("instructor_booking_operation_dates", sql.raw("julianday(created_at) IS NOT NULL AND julianday(updated_at) IS NOT NULL AND updated_at>=created_at")),
]);

export const instructorBookingMappings = sqliteTable("instructor_booking_mappings", {
  id: text("id").primaryKey().notNull(),
  organizationId: text("organization_id").notNull().default("org_tngo").references(() => organizations.id, {onDelete:"restrict"}),
  companyId: integer("company_id").notNull().default(1),
  websiteId: integer("website_id").notNull().default(1),
  mode: text("mode").notNull().default("test"),
  accountUserId: text("account_user_id").notNull(),
  accountEmail: text("account_email").notNull(),
  instructorChannelId: text("instructor_channel_id").notNull().references(() => channels.id, {onDelete:"restrict"}),
  nativePartnerId: integer("native_partner_id").notNull(),
  mappingRevision: integer("mapping_revision").notNull(),
  mappingJson: text("mapping_json").notNull(),
  mappingSha256: text("mapping_sha256").notNull(),
  status: text("status").notNull().default("pending"),
  nativeEvidenceJson: text("native_evidence_json"),
  nativeEvidenceSha256: text("native_evidence_sha256"),
  verifiedAt: text("verified_at"),
  version: integer("version").notNull().default(1),
  reviewedBy: text("reviewed_by").notNull(),
  reviewReason: text("review_reason").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  unique("instructor_booking_mapping_pair").on(table.accountUserId, table.instructorChannelId),
  index("instructor_booking_mapping_channel").on(table.instructorChannelId, table.status, table.updatedAt),
  check("instructor_booking_mapping_scope", sql.raw("organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'")),
  check("instructor_booking_mapping_account", sql.raw("account_user_id GLOB 'clerk:user_*' AND length(account_user_id)<=200\n  AND account_email=lower(trim(account_email)) AND instr(account_email,'@')>1")),
  check("instructor_booking_mapping_revision", sql.raw("typeof(mapping_revision)='integer' AND mapping_revision>0 AND typeof(version)='integer' AND version>0")),
  check("instructor_booking_mapping_payload", sql.raw("json_valid(mapping_json) AND length(mapping_json)<=4096\n  AND COALESCE(json_extract(mapping_json,'$.customerAccountUserId')=account_user_id\n  AND json_extract(mapping_json,'$.instructorChannelId')=instructor_channel_id\n  AND json_extract(mapping_json,'$.customerPartnerId')=native_partner_id\n  AND json_extract(mapping_json,'$.mappingRevision')=mapping_revision\n  AND json_extract(mapping_json,'$.organizationId')='org_tngo'\n  AND json_extract(mapping_json,'$.companyId')=1 AND json_extract(mapping_json,'$.websiteId')=1,0)\n  AND typeof(native_partner_id)='integer' AND native_partner_id>0")),
  check("instructor_booking_mapping_digest", sql.raw("length(mapping_sha256)=64 AND mapping_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("instructor_booking_mapping_state", sql.raw("status IN ('pending','verified','revoked')")),
  check("instructor_booking_mapping_evidence", sql.raw("\n  (status='verified' AND native_evidence_json IS NOT NULL AND json_valid(native_evidence_json) AND length(native_evidence_json)<=32768\n   AND native_evidence_sha256 IS NOT NULL AND length(native_evidence_sha256)=64 AND native_evidence_sha256 NOT GLOB '*[^a-f0-9]*'\n   AND verified_at IS NOT NULL AND julianday(verified_at) IS NOT NULL\n   AND COALESCE(json_extract(native_evidence_json,'$.mappingSha256')=mapping_sha256 AND json_extract(native_evidence_json,'$.observedAt')=verified_at,0))\n  OR (status<>'verified' AND native_evidence_json IS NULL AND native_evidence_sha256 IS NULL AND verified_at IS NULL)")),
  check("instructor_booking_mapping_review", sql.raw("length(reviewed_by)>3 AND length(review_reason) BETWEEN 8 AND 400")),
  check("instructor_booking_mapping_dates", sql.raw("julianday(created_at) IS NOT NULL AND julianday(updated_at) IS NOT NULL AND updated_at>=created_at")),
]);

export const broadcastCaptureControlAttempts = sqliteTable("broadcast_capture_control_attempts", {
  sessionId: text("session_id").primaryKey().notNull().references(() => broadcastCaptureSessions.id, {onDelete:"restrict"}),
  eventId: text("event_id").notNull().references(() => broadcastEvents.id, {onDelete:"restrict"}),
  startClaimId: text("start_claim_id").notNull().references(() => broadcastOperationClaims.id, {onDelete:"restrict"}),
  eventVersion: integer("event_version").notNull(),
  receiptIndex: integer("receipt_index").notNull(),
  receiptSha256: text("receipt_sha256").notNull(),
  initiatedBy: text("initiated_by").notNull(),
  status: text("status").notNull().default("pending"),
  createdAt: text("created_at").notNull(),
  completedAt: text("completed_at"),
}, () => [
  check("broadcast_capture_control_event_version", sql.raw("event_version>0")),
  check("broadcast_capture_control_receipt_index", sql.raw("receipt_index>0")),
  check("broadcast_capture_control_receipt_sha256", sql.raw("length(receipt_sha256)=64")),
  check("broadcast_capture_control_status", sql.raw("status IN ('pending','completed','uncertain')")),
  check("broadcast_capture_control_completion", sql.raw("(status='pending' AND completed_at IS NULL) OR (status<>'pending' AND completed_at IS NOT NULL)")),
]);

export const merchandisePaymentOperations = sqliteTable("merchandise_payment_operations", {
  id: text("id").primaryKey().notNull(),
  organizationId: text("organization_id").notNull().default("org_tngo"),
  companyId: integer("company_id").notNull().default(1),
  websiteId: integer("website_id").notNull().default(1),
  mode: text("mode").notNull().default("test"),
  orderId: text("order_id").notNull().references(() => merchandiseOrders.id),
  accountUserId: text("account_user_id").notNull(),
  sourceOrderVersion: integer("source_order_version").notNull(),
  sourceJson: text("source_json").notNull(),
  sourceSha256: text("source_sha256").notNull(),
  preparationJson: text("preparation_json").notNull(),
  preparationSha256: text("preparation_sha256").notNull(),
  bindingJson: text("binding_json").notNull(),
  bindingSha256: text("binding_sha256").notNull(),
  version: integer("version").notNull(),
  phase: text("phase").notNull(),
  nativeTransactionId: integer("native_transaction_id"),
  paymentIntentId: text("payment_intent_id"),
  leaseToken: text("lease_token"),
  leaseUntil: integer("lease_until"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  unique("merchandise_payment_operations_order").on(table.organizationId,table.orderId),
  index("merchandise_payment_operations_account").on(table.organizationId,table.accountUserId,table.createdAt),
  check("merchandise_payment_operations_check_0",sql.raw("organization_id='org_tngo'")),
  check("merchandise_payment_operations_check_1",sql.raw("company_id=1")),
  check("merchandise_payment_operations_check_2",sql.raw("website_id=1")),
  check("merchandise_payment_operations_check_3",sql.raw("mode='test'")),
  check("merchandise_payment_operations_check_4",sql.raw("account_user_id LIKE 'clerk:user_%'")),
  check("merchandise_payment_operations_check_5",sql.raw("source_order_version>0")),
  check("merchandise_payment_operations_check_6",sql.raw("json_valid(source_json) AND length(source_json)<=65536")),
  check("merchandise_payment_operations_check_7",sql.raw("length(source_sha256)=64")),
  check("merchandise_payment_operations_check_8",sql.raw("json_valid(preparation_json) AND length(preparation_json)<=24000")),
  check("merchandise_payment_operations_check_9",sql.raw("length(preparation_sha256)=64 AND json_extract(preparation_json,'$.requestSha256')=preparation_sha256")),
  check("merchandise_payment_operations_check_10",sql.raw("json_valid(binding_json) AND length(binding_json)<=4096")),
  check("merchandise_payment_operations_check_11",sql.raw("length(binding_sha256)=64")),
  check("merchandise_payment_operations_check_12",sql.raw("version>0")),
  check("merchandise_payment_operations_check_13",sql.raw("phase IN ('accepted','native_prepared','claimed','processed')")),
  check("merchandise_payment_operations_check_14",sql.raw("native_transaction_id IS NULL OR native_transaction_id>0")),
  check("merchandise_payment_operations_check_15",sql.raw("payment_intent_id IS NULL OR (payment_intent_id LIKE 'pi_%' AND length(payment_intent_id)<=183)")),
  check("merchandise_payment_operations_check_16",sql.raw("(phase='accepted' AND native_transaction_id IS NULL AND payment_intent_id IS NULL)\n  OR (phase IN ('native_prepared','claimed') AND native_transaction_id IS NOT NULL AND payment_intent_id IS NULL)\n  OR (phase='processed' AND native_transaction_id IS NOT NULL AND payment_intent_id IS NOT NULL)")),
  check("merchandise_payment_operations_check_17",sql.raw("(lease_token IS NULL AND lease_until IS NULL) OR (lease_token IS NOT NULL AND lease_until IS NOT NULL AND length(lease_token)=36 AND lease_until>0)")),
]);

export const merchandiseRefundOperations = sqliteTable("merchandise_refund_operations", {
  id: text("id").primaryKey().notNull(),
  organizationId: text("organization_id").notNull().default("org_tngo"),
  companyId: integer("company_id").notNull().default(1),
  websiteId: integer("website_id").notNull().default(1),
  mode: text("mode").notNull().default("test"),
  orderId: text("order_id").notNull().references(() => merchandiseOrders.id),
  accountUserId: text("account_user_id").notNull(),
  sourceOrderVersion: integer("source_order_version").notNull(),
  reviewJson: text("review_json").notNull(),
  reviewSha256: text("review_sha256").notNull(),
  sourceJson: text("source_json").notNull(),
  sourceSha256: text("source_sha256").notNull(),
  bindingJson: text("binding_json").notNull(),
  bindingSha256: text("binding_sha256").notNull(),
  requestJson: text("request_json").notNull(),
  requestSha256: text("request_sha256").notNull(),
  evidenceJson: text("evidence_json").notNull(),
  evidenceSha256: text("evidence_sha256").notNull(),
  reviewedByEmail: text("reviewed_by_email").notNull(),
  reviewedByAccountUserId: text("reviewed_by_account_user_id").notNull(),
  updatedByEmail: text("updated_by_email").notNull(),
  updatedByAccountUserId: text("updated_by_account_user_id").notNull(),
  version: integer("version").notNull(),
  phase: text("phase").notNull(),
  nativeRefundTransactionId: integer("native_refund_transaction_id"),
  providerRefundId: text("provider_refund_id"),
  providerStatus: text("provider_status"),
  observationJson: text("observation_json"),
  creditRequestJson: text("credit_request_json"),
  creditRequestSha256: text("credit_request_sha256"),
  creditNoteId: integer("credit_note_id"),
  leaseToken: text("lease_token"),
  leaseUntil: integer("lease_until"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  unique("merchandise_refund_operations_child").on(table.organizationId,table.nativeRefundTransactionId),
  unique("merchandise_refund_operations_provider").on(table.organizationId,table.providerRefundId),
  uniqueIndex("merchandise_refund_operations_unresolved").on(table.organizationId,table.orderId).where(sql.raw("phase!=\'accounting_verified\'")),
  index("merchandise_refund_operations_account").on(table.organizationId,table.accountUserId,table.createdAt),
  check("merchandise_refund_operations_check_0",sql.raw("organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'")),
  check("merchandise_refund_operations_check_1",sql.raw("id LIKE 'merch_refund_%' AND length(id)=77")),
  check("merchandise_refund_operations_check_2",sql.raw("account_user_id LIKE 'clerk:user_%' AND length(account_user_id)<=191")),
  check("merchandise_refund_operations_check_3",sql.raw("source_order_version>0 AND version>0")),
  check("merchandise_refund_operations_check_4",sql.raw("json_valid(review_json) AND length(review_json)<=4096")),
  check("merchandise_refund_operations_check_5",sql.raw("json_valid(source_json) AND length(source_json)<=262144")),
  check("merchandise_refund_operations_check_6",sql.raw("json_valid(binding_json) AND length(binding_json)<=4096")),
  check("merchandise_refund_operations_check_7",sql.raw("json_valid(request_json) AND length(request_json)<=24000 AND json_extract(request_json,'$.requestSha256')=request_sha256")),
  check("merchandise_refund_operations_check_8",sql.raw("json_valid(evidence_json) AND length(evidence_json)<=16384")),
  check("merchandise_refund_operations_check_9",sql.raw("reviewed_by_account_user_id LIKE 'clerk:user_%' AND updated_by_account_user_id LIKE 'clerk:user_%'")),
  check("merchandise_refund_operations_check_10",sql.raw("length(reviewed_by_email) BETWEEN 3 AND 254 AND length(updated_by_email) BETWEEN 3 AND 254")),
  check("merchandise_refund_operations_check_11",sql.raw("phase IN ('reviewed','native_claimed','provider_observed','accounting_verified')")),
  check("merchandise_refund_operations_check_12",sql.raw("native_refund_transaction_id IS NULL OR native_refund_transaction_id>0")),
  check("merchandise_refund_operations_check_13",sql.raw("provider_refund_id IS NULL OR (provider_refund_id LIKE 're_%' AND length(provider_refund_id)<=183)")),
  check("merchandise_refund_operations_check_14",sql.raw("provider_status IS NULL OR provider_status IN ('pending','requires_action','succeeded','failed','canceled')")),
  check("merchandise_refund_operations_check_15",sql.raw("observation_json IS NULL OR (json_valid(observation_json) AND length(observation_json)<=4096)")),
  check("merchandise_refund_operations_check_16",sql.raw("(phase='reviewed' AND native_refund_transaction_id IS NULL AND provider_refund_id IS NULL AND provider_status IS NULL AND observation_json IS NULL) OR (phase='native_claimed' AND native_refund_transaction_id IS NOT NULL AND provider_refund_id IS NULL AND provider_status IS NULL AND observation_json IS NULL) OR (phase IN ('provider_observed','accounting_verified') AND native_refund_transaction_id IS NOT NULL AND provider_refund_id IS NOT NULL AND provider_status IS NOT NULL AND observation_json IS NOT NULL)")),
  check("merchandise_refund_operations_check_17",sql.raw("(credit_request_json IS NULL AND credit_request_sha256 IS NULL) OR (credit_request_json IS NOT NULL AND credit_request_sha256 IS NOT NULL AND json_valid(credit_request_json) AND length(credit_request_json)<=24000 AND length(credit_request_sha256)=64 AND credit_request_sha256 NOT GLOB '*[^a-f0-9]*')")),
  check("merchandise_refund_operations_check_18",sql.raw("credit_note_id IS NULL OR (credit_note_id>0 AND credit_request_json IS NOT NULL)")),
  check("merchandise_refund_operations_check_19",sql.raw("phase<>'accounting_verified' OR (credit_request_json IS NOT NULL AND credit_note_id IS NOT NULL)")),
  check("merchandise_refund_operations_check_20",sql.raw("(lease_token IS NULL AND lease_until IS NULL) OR (lease_token IS NOT NULL AND lease_until IS NOT NULL AND length(lease_token)=36 AND lease_until>0)")),
  check("merchandise_refund_operations_check_21",sql.raw("julianday(created_at) IS NOT NULL AND julianday(updated_at) IS NOT NULL AND updated_at>=created_at")),
  check("merchandise_refund_operations_check_22",sql.raw("length(review_sha256)=64 AND review_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("merchandise_refund_operations_check_23",sql.raw("length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("merchandise_refund_operations_check_24",sql.raw("length(binding_sha256)=64 AND binding_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("merchandise_refund_operations_check_25",sql.raw("length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("merchandise_refund_operations_check_26",sql.raw("length(evidence_sha256)=64 AND evidence_sha256 NOT GLOB '*[^a-f0-9]*'")),
]);

export const merchandiseRefundCreditOperations = sqliteTable("merchandise_refund_credit_operations", {
  id: text("id").primaryKey().notNull(),
  organizationId: text("organization_id").notNull().default("org_tngo"),
  companyId: integer("company_id").notNull().default(1),
  websiteId: integer("website_id").notNull().default(1),
  mode: text("mode").notNull().default("test"),
  refundOperationId: text("refund_operation_id").notNull().references(() => merchandiseRefundOperations.id),
  orderId: text("order_id").notNull().references(() => merchandiseOrders.id),
  accountUserId: text("account_user_id").notNull(),
  sourceRefundVersion: integer("source_refund_version").notNull(),
  requestReviewJson: text("request_review_json").notNull(),
  requestReviewSha256: text("request_review_sha256").notNull(),
  sourceJson: text("source_json").notNull(),
  sourceSha256: text("source_sha256").notNull(),
  requestJson: text("request_json").notNull(),
  requestSha256: text("request_sha256").notNull(),
  requestedByEmail: text("requested_by_email").notNull(),
  requestedByAccountUserId: text("requested_by_account_user_id").notNull(),
  updatedByEmail: text("updated_by_email").notNull(),
  updatedByAccountUserId: text("updated_by_account_user_id").notNull(),
  version: integer("version").notNull(),
  phase: text("phase").notNull(),
  nativeCreditId: integer("native_credit_id"),
  snapshotJson: text("snapshot_json"),
  snapshotSha256: text("snapshot_sha256"),
  approvalJson: text("approval_json"),
  approvalSha256: text("approval_sha256"),
  approvedByEmail: text("approved_by_email"),
  approvedByAccountUserId: text("approved_by_account_user_id"),
  appliedResultJson: text("applied_result_json"),
  appliedResultSha256: text("applied_result_sha256"),
  leaseToken: text("lease_token"),
  leaseUntil: integer("lease_until"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  unique("merchandise_refund_credit_operations_refund").on(table.refundOperationId),
  unique("merchandise_refund_credit_operations_native").on(table.organizationId,table.nativeCreditId),
  index("merchandise_refund_credit_operations_account").on(table.organizationId,table.accountUserId,table.createdAt),
  check("merchandise_refund_credit_operations_check_0",sql.raw("organization_id='org_tngo' AND company_id=1 AND website_id=1 AND mode='test'")),
  check("merchandise_refund_credit_operations_check_1",sql.raw("id LIKE 'merch_credit_%' AND length(id)=77")),
  check("merchandise_refund_credit_operations_check_2",sql.raw("account_user_id LIKE 'clerk:user_%' AND length(account_user_id)<=191")),
  check("merchandise_refund_credit_operations_check_3",sql.raw("source_refund_version>0 AND version>0")),
  check("merchandise_refund_credit_operations_check_4",sql.raw("json_valid(request_review_json) AND length(request_review_json)<=4096")),
  check("merchandise_refund_credit_operations_check_5",sql.raw("json_valid(source_json) AND length(source_json)<=262144")),
  check("merchandise_refund_credit_operations_check_6",sql.raw("json_valid(request_json) AND length(request_json)<=24000 AND json_extract(request_json,'$.requestSha256')=request_sha256")),
  check("merchandise_refund_credit_operations_check_7",sql.raw("requested_by_account_user_id LIKE 'clerk:user_%' AND updated_by_account_user_id LIKE 'clerk:user_%'")),
  check("merchandise_refund_credit_operations_check_8",sql.raw("length(requested_by_email) BETWEEN 3 AND 254 AND length(updated_by_email) BETWEEN 3 AND 254")),
  check("merchandise_refund_credit_operations_check_9",sql.raw("phase IN ('request_retained','draft_claimed','review_approved','applied')")),
  check("merchandise_refund_credit_operations_check_10",sql.raw("native_credit_id IS NULL OR native_credit_id>0")),
  check("merchandise_refund_credit_operations_check_11",sql.raw("(phase='request_retained' AND native_credit_id IS NULL AND snapshot_json IS NULL AND approval_json IS NULL AND applied_result_json IS NULL) OR (phase='draft_claimed' AND native_credit_id IS NOT NULL AND snapshot_json IS NOT NULL AND approval_json IS NULL AND applied_result_json IS NULL) OR (phase='review_approved' AND native_credit_id IS NOT NULL AND snapshot_json IS NOT NULL AND approval_json IS NOT NULL AND applied_result_json IS NULL) OR (phase='applied' AND native_credit_id IS NOT NULL AND snapshot_json IS NOT NULL AND approval_json IS NOT NULL AND applied_result_json IS NOT NULL)")),
  check("merchandise_refund_credit_operations_check_12",sql.raw("(approval_json IS NULL AND approved_by_email IS NULL AND approved_by_account_user_id IS NULL) OR (approval_json IS NOT NULL AND approved_by_email IS NOT NULL AND length(approved_by_email) BETWEEN 3 AND 254 AND approved_by_account_user_id IS NOT NULL AND approved_by_account_user_id LIKE 'clerk:user_%')")),
  check("merchandise_refund_credit_operations_check_13",sql.raw("(lease_token IS NULL AND lease_until IS NULL) OR (lease_token IS NOT NULL AND lease_until IS NOT NULL AND length(lease_token)=36 AND lease_until>0)")),
  check("merchandise_refund_credit_operations_check_14",sql.raw("julianday(created_at) IS NOT NULL AND julianday(updated_at) IS NOT NULL AND updated_at>=created_at")),
  check("merchandise_refund_credit_operations_check_15",sql.raw("(snapshot_json IS NULL AND snapshot_sha256 IS NULL) OR (snapshot_json IS NOT NULL AND snapshot_sha256 IS NOT NULL AND json_valid(snapshot_json) AND length(snapshot_json)<=24000 AND length(snapshot_sha256)=64 AND snapshot_sha256 NOT GLOB '*[^a-f0-9]*')")),
  check("merchandise_refund_credit_operations_check_16",sql.raw("(approval_json IS NULL AND approval_sha256 IS NULL) OR (approval_json IS NOT NULL AND approval_sha256 IS NOT NULL AND json_valid(approval_json) AND length(approval_json)<=4096 AND length(approval_sha256)=64 AND approval_sha256 NOT GLOB '*[^a-f0-9]*')")),
  check("merchandise_refund_credit_operations_check_17",sql.raw("(applied_result_json IS NULL AND applied_result_sha256 IS NULL) OR (applied_result_json IS NOT NULL AND applied_result_sha256 IS NOT NULL AND json_valid(applied_result_json) AND length(applied_result_json)<=4096 AND length(applied_result_sha256)=64 AND applied_result_sha256 NOT GLOB '*[^a-f0-9]*')")),
  check("merchandise_refund_credit_operations_check_18",sql.raw("length(request_review_sha256)=64 AND request_review_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("merchandise_refund_credit_operations_check_19",sql.raw("length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*'")),
  check("merchandise_refund_credit_operations_check_20",sql.raw("length(request_sha256)=64 AND request_sha256 NOT GLOB '*[^a-f0-9]*'")),
]);

/** Watch film state is distinct from Flare reactions and scoped to a hashed verified viewer. */
export const watchFilmActions = sqliteTable("watch_film_actions", {
  filmId: text("film_id").notNull().references(() => officialChannelMedia.id, { onDelete: "cascade" }),
  viewerHash: text("viewer_hash").notNull(),
  reaction: text("reaction", { enum: ["hit", "miss"] }),
  bunker: integer("bunker").notNull().default(0),
  flipped: integer("flipped").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.filmId, table.viewerHash] }),
  index("watch_film_actions_viewer").on(table.viewerHash, table.updatedAt),
  check("watch_film_actions_reaction", sql`${table.reaction} IS NULL OR ${table.reaction} IN ('hit','miss')`),
  check("watch_film_actions_bunker", sql`${table.bunker} IN (0,1)`),
  check("watch_film_actions_flipped", sql`${table.flipped} IN (0,1)`),
]);
export const watchPublicRevision = sqliteTable("watch_public_revision", {
  id: integer("id").primaryKey(),
  version: integer("version").notNull(),
}, (table) => [check("watch_public_revision_singleton", sql`${table.id}=1`)]);

// TNGO additions linked to native Odoo IDs; no local course or enrolment copy.
export const academyOdooAnnotations = sqliteTable("academy_odoo_annotations", {
  id: text("id").primaryKey().notNull(),
  accountUserId: text("account_user_id").notNull(),
  odooSlideId: integer("odoo_slide_id").notNull(),
  kind: text("kind").notNull(),
  timestampMs: integer("timestamp_ms").notNull(),
  body: text("body").notNull().default(""),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index("academy_odoo_annotations_owner").on(table.accountUserId, table.odooSlideId, table.timestampMs),
  check("academy_odoo_annotation_slide", sql`odoo_slide_id > 0`),
  check("academy_odoo_annotation_kind", sql`kind IN ('note', 'bookmark')`),
  check("academy_odoo_annotation_time", sql`timestamp_ms >= 0`),
  check("academy_odoo_annotation_body", sql`length(body) <= 10000`),
]);
export const academyOdooInteractions = sqliteTable("academy_odoo_interactions", {
  id: text("id").primaryKey().notNull(),
  odooSlideId: integer("odoo_slide_id").notNull(),
  kind: text("kind").notNull(),
  startMs: integer("start_ms").notNull(),
  endMs: integer("end_ms").notNull(),
  payloadJson: text("payload_json").notNull(),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull(),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index("academy_odoo_interactions_slide").on(table.odooSlideId, table.startMs),
  check("academy_odoo_interaction_slide", sql`odoo_slide_id > 0`),
  check("academy_odoo_interaction_kind", sql`kind IN ('hotspot', 'pip', 'checkpoint', 'chapter', 'pause')`),
  check("academy_odoo_interaction_start", sql`start_ms >= 0`),
  check("academy_odoo_interaction_end", sql`end_ms >= start_ms`),
  check("academy_odoo_interaction_payload", sql`json_valid(payload_json)`),
]);
export const academyOdooViewEvents = sqliteTable("academy_odoo_view_events", {
  id: text("id").primaryKey().notNull(),
  odooChannelId: integer("odoo_channel_id").notNull(),
  odooSlideId: integer("odoo_slide_id").notNull(),
  kind: text("kind").notNull(),
  viewedAt: text("viewed_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index("academy_odoo_views_period").on(table.odooChannelId, table.viewedAt, table.kind),
  check("academy_odoo_view_kind", sql`kind IN ('intro', 'free_lesson')`),
]);

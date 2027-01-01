/** Static ownership predicates and reviewed schema manifest: no table, column or SQL fragment comes from a request. */
export type AccountScope = { table: string; where: string; values: string[] };

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** Synchronous FIPS 180-4 SHA-256 hex digest matching WebCrypto sha256Hex. */
export function sha256HexSync(value: string): string {
  const bytes = new TextEncoder().encode(value);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0,
      b = h1,
      c = h2,
      d = h3,
      e = h4,
      f = h5,
      g = h6,
      h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, "0")).join("");
}

export function watchViewerHash(accountUserId: string): string {
  return sha256HexSync(`watch\n${accountUserId}`);
}

export function searchViewerHash(accountUserId: string): string {
  return sha256HexSync(`search\n${accountUserId}`);
}

export async function accountTables(db: D1Database) {
  const result = await db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all<{ name: string }>();
  return new Set((result.results ?? []).map((row) => row.name));
}

const directAccountTables = [
  "account_identity_bindings",
  "account_preferences",
  "newsletter_preferences",
  "devices",
  "playback_progress",
  "playback_progress_events",
  "playback_sessions",
  "organization_memberships",
  "community_member_profiles",
  "community_verifications",
  "community_verification_audit",
  "brand_channel_follows",
  "channel_memberships",
  "creator_subscriptions",
  "creator_subscription_commands",
  "merchandise_carts",
  "merchandise_orders",
  "merchandise_order_events",
  "merchandise_payment_operations",
  "merchandise_refund_operations",
  "merchandise_refund_credit_operations",
  "merchandise_shipping",
  "merchandise_shipping_events",
  "instructor_booking_cancellations",
  "instructor_booking_mappings",
  "instructor_booking_operations",
  "newsletter_preference_receipts",
  "enrolments",
  "lesson_annotations",
  "lesson_resume",
  "academy_application_uploads",
] as const;

const watchViewerTables = [
  "watch_film_progress",
  "watch_progress_limits",
  "watch_time_sessions",
  "watch_film_actions",
] as const;

export function ownedAccountScopes(
  tables: Set<string>,
  user: { accountUserId: string; email: string },
): AccountScope[] {
  if (!user.accountUserId || user.accountUserId !== user.accountUserId.trim())
    throw new Error("Account subject required");
  // Trigger deliberately supplies no contact email. Never turn an absent contact
  // into an ownership predicate matching every redacted/anonymous legacy row.
  const legacyEmail = user.email?.trim() || null;
  const scopes: AccountScope[] = directAccountTables
    .filter((table) => tables.has(table))
    .map((table) => ({ table, where: "account_user_id=?", values: [user.accountUserId] }));
  for (const table of ["invitation_waitlist", "invitation_delivery_queue"])
    if (legacyEmail && tables.has(table))
      scopes.push({ table, where: "email=?", values: [legacyEmail] });
  for (const table of ["sponsor_billing_orders", "advertising_accounting_contracts"])
    if (tables.has(table))
      scopes.push({ table, where: "sponsor_account_user_id=?", values: [user.accountUserId] });
  for (const table of ["instructor_booking_records", "instructor_booking_payment_contracts"])
    if (tables.has(table))
      scopes.push({ table, where: "customer_account_user_id=?", values: [user.accountUserId] });
  if (tables.has("courses"))
    scopes.push({ table: "courses", where: "instructor_user_id=?", values: [user.accountUserId] });
  if (tables.has("course_leads")) {
    scopes.push({
      table: "course_leads",
      where: "account_user_id=?",
      values: [user.accountUserId],
    });
    if (tables.has("academy_instructor_applications_d1"))
      scopes.push({
        table: "academy_instructor_applications_d1",
        where: "lead_id IN (SELECT id FROM course_leads WHERE account_user_id=?)",
        values: [user.accountUserId],
      });
  }
  if (tables.has("enrolments"))
    for (const table of ["lesson_progress", "quiz_attempts", "certificates", "course_reviews"])
      if (tables.has(table))
        scopes.push({
          table,
          where: "enrolment_id IN (SELECT id FROM enrolments WHERE account_user_id=?)",
          values: [user.accountUserId],
        });
  const watchHash = watchViewerHash(user.accountUserId);
  for (const table of watchViewerTables)
    if (tables.has(table)) scopes.push({ table, where: "viewer_hash=?", values: [watchHash] });
  if (tables.has("tngo_search_limits"))
    scopes.push({
      table: "tngo_search_limits",
      where: "viewer_hash=?",
      values: [searchViewerHash(user.accountUserId)],
    });
  return scopes;
}

/** These contain private member data, not immutable financial or shared publication evidence. */
export const privatePurgeOrder = [
  "account_identity_bindings",
  "lesson_progress",
  "quiz_attempts",
  "certificates",
  "course_reviews",
  "lesson_annotations",
  "lesson_resume",
  "academy_application_uploads",
  "academy_instructor_applications_d1",
  "course_leads",
  "enrolments",
  "brand_channel_follows",
  "newsletter_preference_receipts",
  "playback_progress_events",
  "playback_progress",
  "playback_sessions",
  "watch_film_progress",
  "watch_progress_limits",
  "watch_time_sessions",
  "watch_film_actions",
  "tngo_search_limits",
  "account_preferences",
  "community_verifications",
  "community_verification_audit",
  "community_member_profiles",
  "invitation_delivery_queue",
  "invitation_waitlist",
  "devices",
  "organization_memberships",
] as const;

export type OwnershipManifestEntry =
  | { kind: "control" }
  | { kind: "none" }
  | { kind: "hashed"; hash: "watch" | "search" | "member_day_salt"; column: "viewer_hash" }
  | {
      kind: "exact";
      columns: readonly string[];
      jsonPaths?: Record<string, readonly string[]>;
    };

/**
 * Reviewed ownership manifest covering every table in drizzle/ migrations.
 * Uses exact scalar matches, hashed viewer-key matches, and explicit json_extract
 * paths rather than broad instr() substring scans (preventing prefix false positives
 * such as trigger:user_1 matching trigger:user_10).
 */
export const OWNERSHIP_MANIFEST: Record<string, OwnershipManifestEntry> = {
  // Control tables managed by account deletion lifecycle
  account_deletions: { kind: "control" },
  account_erasure_acknowledgements: { kind: "control" },
  account_external_erasure_links: { kind: "control" },

  // Hashed viewer-key tables (W27)
  watch_film_progress: { kind: "hashed", hash: "watch", column: "viewer_hash" },
  watch_progress_limits: { kind: "hashed", hash: "watch", column: "viewer_hash" },
  watch_time_sessions: { kind: "hashed", hash: "watch", column: "viewer_hash" },
  watch_film_actions: { kind: "hashed", hash: "watch", column: "viewer_hash" },
  tngo_search_limits: { kind: "hashed", hash: "search", column: "viewer_hash" },
  film_view_marks: { kind: "hashed", hash: "member_day_salt", column: "viewer_hash" },

  // Exact ownership & attribution tables
  academy_application_uploads: { kind: "exact", columns: ["account_user_id"] },
  academy_banners: { kind: "exact", columns: ["updated_by"] },
  academy_d1_checkouts: { kind: "exact", columns: ["account_user_id"] },
  academy_h5p_drafts: { kind: "exact", columns: ["created_by"] },
  academy_h5p_publications: { kind: "exact", columns: ["reviewed_by"] },
  academy_instructor_applications_d1: {
    kind: "exact",
    columns: [],
    jsonPaths: {
      payload_json: ["$.email", "$.accountUserId", "$.userId"],
      onboarding_json: ["$.email", "$.accountUserId", "$.userId"],
    },
  },
  academy_instructor_profiles: {
    kind: "exact",
    columns: ["created_by", "updated_by", "actor_account_user_id"],
  },
  account_identity_bindings: { kind: "exact", columns: ["account_user_id"] },
  account_preferences: { kind: "exact", columns: ["account_user_id"] },
  advertising_accounting_contracts: {
    kind: "exact",
    columns: ["sponsor_account_user_id", "created_by"],
  },
  audit_events: {
    kind: "exact",
    columns: ["actor_email"],
    jsonPaths: {
      payload_json: [
        "$.accountUserId",
        "$.account_user_id",
        "$.userId",
        "$.user_id",
        "$.email",
        "$.actorEmail",
        "$.actor_email",
      ],
    },
  },
  billing_availability: { kind: "exact", columns: ["instructor_account_user_id"] },
  billing_connect_accounts: { kind: "exact", columns: ["account_user_id"] },
  billing_orders: { kind: "exact", columns: ["account_user_id", "beneficiary_account_user_id"] },
  billing_settlements: { kind: "exact", columns: ["account_user_id"] },
  brand_capabilities: { kind: "exact", columns: ["updated_by", "actor_account_user_id"] },
  brand_channel_follows: { kind: "exact", columns: ["account_user_id"] },
  brand_enquiries: { kind: "exact", columns: ["recipient_email", "reply_email"] },
  brand_flares: { kind: "exact", columns: ["created_by"] },
  brand_onboarding_packs: { kind: "exact", columns: ["contact_email"] },
  broadcast_destinations: { kind: "exact", columns: ["created_by", "updated_by"] },
  broadcast_events: { kind: "exact", columns: ["created_by", "updated_by"] },
  broadcast_operation_claims: { kind: "exact", columns: ["created_by"] },
  broadcast_secret_subjects: { kind: "exact", columns: ["created_by"] },
  channel_artwork_approved_versions: { kind: "exact", columns: ["reviewed_by"] },
  channel_artwork_assets: { kind: "exact", columns: ["submitted_by", "reviewed_by"] },
  channel_artwork_revocations: { kind: "exact", columns: ["revoked_by"] },
  channel_audit_events: {
    kind: "exact",
    columns: ["actor_email", "actor_account_user_id"],
    jsonPaths: {
      payload_json: [
        "$.accountUserId",
        "$.account_user_id",
        "$.actorAccountUserId",
        "$.userId",
        "$.email",
        "$.invitedEmail",
      ],
    },
  },
  channel_distribution_connections: {
    kind: "exact",
    columns: ["created_by", "updated_by", "revoked_by"],
  },
  channel_distribution_destinations: { kind: "exact", columns: ["created_by", "updated_by"] },
  channel_invitations: {
    kind: "exact",
    columns: ["invited_email", "invited_by", "accepted_by", "revoked_by"],
  },
  channel_memberships: {
    kind: "exact",
    columns: [
      "user_email",
      "account_user_id",
      "invited_by",
      "activated_by",
      "suspended_by",
      "revoked_by",
    ],
  },
  channel_public_profiles: { kind: "exact", columns: ["updated_by", "published_by"] },
  channel_relationship_disclosures: { kind: "exact", columns: ["recorded_by"] },
  channel_secret_versions: { kind: "exact", columns: ["created_by"] },
  channel_social_links: {
    kind: "exact",
    columns: ["created_by", "updated_by", "actor_account_user_id"],
  },
  channel_studio_workspaces: { kind: "exact", columns: ["created_by", "updated_by"] },
  community_member_profiles: { kind: "exact", columns: ["account_user_id"] },
  community_verification_audit: { kind: "exact", columns: ["account_user_id", "actor_account_id"] },
  community_verifications: { kind: "exact", columns: ["account_user_id", "reviewer_account_id"] },
  content_revisions: { kind: "exact", columns: ["created_by"] },
  course_leads: { kind: "exact", columns: ["account_user_id", "email"] },
  courses: { kind: "exact", columns: ["instructor_user_id"] },
  creator_media_publications: { kind: "exact", columns: ["published_by", "updated_by"] },
  creator_onboarding_applications: { kind: "exact", columns: ["account_user_id", "email"] },
  creator_submission_events: { kind: "exact", columns: ["actor_email"] },
  creator_submission_revisions: { kind: "exact", columns: ["created_by"] },
  creator_submissions: { kind: "exact", columns: ["created_by", "updated_by"] },
  creator_subscription_commands: { kind: "exact", columns: ["account_user_id"] },
  creator_subscriptions: { kind: "exact", columns: ["account_user_id", "user_email"] },
  device_authorizations: { kind: "exact", columns: ["approved_by"] },
  devices: { kind: "exact", columns: ["user_email", "account_user_id"] },
  e2ee_devices: { kind: "exact", columns: ["user_id"] },
  enrolments: { kind: "exact", columns: ["account_user_id"] },
  episodes: { kind: "exact", columns: ["created_by"] },
  events: { kind: "exact", columns: ["updated_by"] },
  homepage_documents: { kind: "exact", columns: ["updated_by", "published_by"] },
  instructor_booking_cancellations: { kind: "exact", columns: ["account_user_id"] },
  instructor_booking_mappings: {
    kind: "exact",
    columns: ["account_user_id", "account_email", "reviewed_by"],
  },
  instructor_booking_operations: { kind: "exact", columns: ["account_user_id"] },
  instructor_booking_payment_contracts: { kind: "exact", columns: ["customer_account_user_id"] },
  instructor_booking_records: { kind: "exact", columns: ["customer_account_user_id"] },
  invitation_membership_decisions: { kind: "exact", columns: ["actor_id"] },
  invitation_delivery_queue: { kind: "exact", columns: ["email", "actor"] },
  invitation_waitlist: { kind: "exact", columns: ["email"] },
  invitations: { kind: "exact", columns: ["email", "invited_by", "accepted_user_id"] },
  lesson_annotations: { kind: "exact", columns: ["account_user_id"] },
  lesson_interactions: { kind: "exact", columns: ["created_by"] },
  lesson_resume: { kind: "exact", columns: ["account_user_id"] },
  live_events: { kind: "exact", columns: ["created_by"] },
  live_shows: { kind: "exact", columns: ["created_by", "updated_by"] },
  media_asset_events: {
    kind: "exact",
    columns: ["actor_email"],
    jsonPaths: { payload_json: ["$.accountUserId", "$.email", "$.actorEmail"] },
  },
  media_assets: { kind: "exact", columns: ["created_by"] },
  media_distribution_approval_events: { kind: "exact", columns: ["actor_email"] },
  media_distribution_final_confirmations: { kind: "exact", columns: ["actor_email"] },
  media_distribution_plan_versions: { kind: "exact", columns: ["created_by"] },
  media_distribution_plans: { kind: "exact", columns: ["created_by", "updated_by", "revoked_by"] },
  media_original_receipts: { kind: "exact", columns: ["actor"] },
  media_original_uploads: { kind: "exact", columns: ["actor"] },
  media_processing_jobs: { kind: "exact", columns: ["requested_by"] },
  media_rights_declarations: { kind: "exact", columns: ["declarant_email"] },
  membership_checkout_attempts: { kind: "exact", columns: ["account_user_id"] },
  membership_events: { kind: "exact", columns: ["account_user_id"] },
  membership_payments: { kind: "exact", columns: ["account_user_id"] },
  memberships: { kind: "exact", columns: ["account_user_id"] },
  merchandise_carts: { kind: "exact", columns: ["account_user_id"] },
  merchandise_order_events: {
    kind: "exact",
    columns: ["account_user_id"],
    jsonPaths: { payload_json: ["$.accountUserId", "$.email"] },
  },
  merchandise_orders: { kind: "exact", columns: ["account_user_id"] },
  merchandise_payment_operations: { kind: "exact", columns: ["account_user_id"] },
  merchandise_refund_credit_operations: {
    kind: "exact",
    columns: [
      "account_user_id",
      "requested_by_email",
      "requested_by_account_user_id",
      "updated_by_email",
      "updated_by_account_user_id",
      "approved_by_email",
      "approved_by_account_user_id",
    ],
  },
  merchandise_refund_operations: {
    kind: "exact",
    columns: [
      "account_user_id",
      "reviewed_by_email",
      "reviewed_by_account_user_id",
      "updated_by_email",
      "updated_by_account_user_id",
    ],
  },
  merchandise_shipping: { kind: "exact", columns: ["account_user_id"] },
  merchandise_shipping_events: { kind: "exact", columns: ["account_user_id"] },
  newsletter_preference_receipts: { kind: "exact", columns: ["account_user_id"] },
  newsletter_preferences: { kind: "exact", columns: ["email", "account_user_id"] },
  newsroom_roles: { kind: "exact", columns: ["account_user_id"] },
  official_channel_media: { kind: "exact", columns: ["public_approved_by"] },
  official_channel_media_editorial_versions: {
    kind: "exact",
    columns: ["created_by", "approved_by"],
  },
  official_channel_video_details: { kind: "exact", columns: ["updated_by"] },
  organization_memberships: { kind: "exact", columns: ["user_email", "account_user_id"] },
  partner_messages: { kind: "exact", columns: ["created_by", "updated_by"] },
  payment_customers_v2: { kind: "exact", columns: ["account_user_id"] },
  payment_orders_v2: { kind: "exact", columns: ["account_user_id"] },
  playback_progress: { kind: "exact", columns: ["user_email", "account_user_id"] },
  playback_progress_events: { kind: "exact", columns: ["user_email", "account_user_id"] },
  playback_sessions: { kind: "exact", columns: ["user_email", "account_user_id"] },
  policy_presentations: { kind: "exact", columns: ["actor"] },
  policy_receipt_batches: { kind: "exact", columns: ["actor"] },
  preroll_spots: { kind: "exact", columns: ["created_by", "updated_by"] },
  programmes: { kind: "exact", columns: ["created_by"] },
  shop_cart_items: { kind: "exact", columns: ["account_user_id"] },
  shop_guest_checkouts: { kind: "exact", columns: ["email"] },
  shop_hotspot_scenes: { kind: "exact", columns: ["created_by", "updated_by"] },
  shop_loyalty_ledger: { kind: "exact", columns: ["account_user_id"] },
  shop_orders: {
    kind: "exact",
    columns: ["account_user_id"],
    jsonPaths: { shipping_json: ["$.email", "$.accountUserId"] },
  },
  shop_refund_requests: { kind: "exact", columns: ["requested_by"] },
  shop_storefront_cms: { kind: "exact", columns: ["updated_by"] },
  social_profiles: { kind: "exact", columns: ["account_user_id"] },
  social_warnings: { kind: "exact", columns: ["issued_by"] },
  sponsor_billing_orders: { kind: "exact", columns: ["sponsor_account_user_id", "created_by"] },
  studio_flare_reviews: { kind: "exact", columns: ["reviewed_by"] },
  studio_media_captions: { kind: "exact", columns: ["updated_by"] },
  studio_media_mail: { kind: "exact", columns: ["recipient_email"] },
  studio_media_reviews: { kind: "exact", columns: ["reviewed_by"] },
  studio_mux_uploads: { kind: "exact", columns: ["actor"] },
  watch_featured: { kind: "exact", columns: ["updated_by"] },

  // Non-identity / profile-cascaded / anonymous-device / catalog / system tables
  academy_d1_payment_events: { kind: "none" },
  academy_lead_rate_limits: { kind: "none" },
  academy_lesson_views: { kind: "none" },
  academy_upload_limits: { kind: "none" },
  advertising_accounting_observations: { kind: "none" },
  alert_phones: { kind: "none" },
  billing_payment_events: { kind: "none" },
  brand_flare_reactions: { kind: "none" },
  brand_flare_visitors: { kind: "none" },
  broadcast_event_destinations: { kind: "none" },
  certificates: { kind: "none" },
  channel_oauth_states: { kind: "none" },
  channels: { kind: "none" },
  chat_devices: { kind: "none" },
  chat_key_packages: { kind: "none" },
  chat_members: { kind: "none" },
  chats: { kind: "none" },
  course_channels: { kind: "none" },
  course_lesson_content_checks: { kind: "none" },
  course_reviews: { kind: "none" },
  course_sections: { kind: "none" },
  creator_subscription_events: { kind: "none" },
  creator_subscription_invoices: { kind: "none" },
  device_authorization_attempts: { kind: "none" },
  distribution_destinations: { kind: "none" },
  e2ee_group_members: { kind: "none" },
  e2ee_groups: { kind: "none" },
  film_view_totals: { kind: "none" },
  free_preview_media: { kind: "none" },
  free_view_devices: { kind: "none" },
  free_view_grants: { kind: "none" },
  free_view_salts: { kind: "none" },
  funnel_events: { kind: "none" },
  funnel_subjects: { kind: "none" },
  home_media: { kind: "none" },
  instructor_booking_payment_observations: { kind: "none" },
  instructor_booking_usage: { kind: "none" },
  invitation_delivery_control: { kind: "none" },
  invitation_feedback_pending: { kind: "none" },
  invitation_rate_limits: { kind: "none" },
  lesson_progress: { kind: "none" },
  lesson_resources: { kind: "none" },
  lessons: { kind: "none" },
  live_show_message_reports: { kind: "none" },
  live_show_messages: { kind: "none" },
  live_show_products: { kind: "none" },
  media_asset_mux_playback: { kind: "none" },
  media_asset_video_metadata: { kind: "none" },
  media_bindings: { kind: "none" },
  media_distribution_plan_version_destinations: { kind: "none" },
  media_original_deliveries: { kind: "none" },
  media_original_parts: { kind: "none" },
  media_recovery_checks: { kind: "none" },
  media_recovery_runs: { kind: "none" },
  media_upload_parts: { kind: "none" },
  media_uploads: { kind: "none" },
  membership_duplicate_resolutions: { kind: "none" },
  membership_reversals: { kind: "none" },
  news_articles: { kind: "none" },
  news_sync_state: { kind: "none" },
  official_channel_media_playback: { kind: "none" },
  official_channel_media_presentation: { kind: "none" },
  organizations: { kind: "none" },
  outbound_clicks: { kind: "none" },
  partner_events: { kind: "none" },
  payment_contexts_v2: { kind: "none" },
  payment_events_v2: { kind: "none" },
  payment_postings_v2: { kind: "none" },
  policy_document_receipts: { kind: "none" },
  policy_releases: { kind: "none" },
  policy_requirements: { kind: "none" },
  policy_templates: { kind: "none" },
  preroll_daily_stats: { kind: "none" },
  preroll_tickets: { kind: "none" },
  public_page_revisions: { kind: "none" },
  quiz_answers: { kind: "none" },
  quiz_attempts: { kind: "none" },
  quiz_questions: { kind: "none" },
  quizzes: { kind: "none" },
  shop_credits: { kind: "none" },
  shop_ffl_dealers: { kind: "none" },
  shop_hotspot_pins: { kind: "none" },
  shop_order_items: { kind: "none" },
  shop_product_images: { kind: "none" },
  shop_products: { kind: "none" },
  shop_request_limits: { kind: "none" },
  shop_webhook_events: { kind: "none" },
  social_blocks: { kind: "none" },
  social_bunker: { kind: "none" },
  social_comment_reactions: { kind: "none" },
  social_comments: { kind: "none" },
  social_conversations: { kind: "none" },
  social_flares: { kind: "none" },
  social_flips: { kind: "none" },
  social_follows: { kind: "none" },
  social_images: { kind: "none" },
  social_message_reads: { kind: "none" },
  social_message_reports: { kind: "none" },
  social_messages: { kind: "none" },
  social_notifications: { kind: "none" },
  social_rate_limits: { kind: "none" },
  social_reactions: { kind: "none" },
  social_reports: { kind: "none" },
  social_stories: { kind: "none" },
  social_story_reactions: { kind: "none" },
  social_story_views: { kind: "none" },
  tngo_enquiry_routing: { kind: "none" },
  tngo_search_documents: { kind: "none" },
  watch_public_revision: { kind: "none" },
};

/** Detect remaining identity pointers using the reviewed exact ownership manifest (zero instr() substring scans). */
export async function remainingAccountData(
  db: D1Database,
  tables: Set<string>,
  user: { accountUserId: string; email: string },
) {
  if (!user.accountUserId || user.accountUserId !== user.accountUserId.trim())
    throw new Error("Account subject required");
  const identities = [
    ...new Set([user.accountUserId, user.email].filter((value) => value?.trim())),
  ];
  const watchHash = watchViewerHash(user.accountUserId);
  const searchHash = searchViewerHash(user.accountUserId);
  const placeholders = identities.map(() => "?").join(",");
  const pending: string[] = [];

  for (const table of tables) {
    if (
      !/^[a-z_][a-z0-9_]*$/.test(table) ||
      table.startsWith("sqlite_") ||
      table.startsWith("tngo_search_fts")
    )
      continue;

    const entry = Object.hasOwn(OWNERSHIP_MANIFEST, table) ? OWNERSHIP_MANIFEST[table] : null;
    if (entry?.kind === "control" || entry?.kind === "none") continue;

    if (entry?.kind === "hashed") {
      if (entry.hash === "watch" || entry.hash === "search") {
        const hash = entry.hash === "watch" ? watchHash : searchHash;
        const row = await db
          .prepare(`SELECT 1 FROM "${table}" WHERE "${entry.column}"=? LIMIT 1`)
          .bind(hash)
          .first();
        if (row) pending.push(table);
      } else if (entry.hash === "member_day_salt" && tables.has("free_view_salts")) {
        const salts = await db
          .prepare("SELECT day, salt FROM free_view_salts")
          .all<{ day: string; salt: string }>();
        for (const s of salts.results ?? []) {
          const memberHash = sha256HexSync(`${s.salt}:member:${user.accountUserId}`);
          const row = await db
            .prepare(`SELECT 1 FROM "${table}" WHERE day=? AND "${entry.column}"=? LIMIT 1`)
            .bind(s.day, memberHash)
            .first();
          if (row) {
            pending.push(table);
            break;
          }
        }
      }
      continue;
    }

    const info = await db
      .prepare(`PRAGMA table_info("${table}")`)
      .all<{ name: string; type: string }>();
    const available = new Set((info.results ?? []).map((c) => c.name));
    const conditions: string[] = [];
    const values: string[] = [];

    if (entry?.kind === "exact") {
      for (const col of entry.columns) {
        if (!available.has(col)) continue;
        conditions.push(`"${col}" IN (${placeholders})`);
        values.push(...identities);
      }
      if (entry.jsonPaths) {
        for (const [col, paths] of Object.entries(entry.jsonPaths)) {
          if (!available.has(col)) continue;
          for (const path of paths) {
            conditions.push(
              `(json_valid("${col}") AND json_extract("${col}",?) IN (${placeholders}))`,
            );
            values.push(path, ...identities);
          }
        }
      }
    } else {
      // Unknown/unregistered domain table: fail closed using exact column equality
      // and exact JSON string-leaf equality (json_tree), never substring instr().
      const candidateCols = (info.results ?? []).filter(
        (column) =>
          /^[a-z_][a-z0-9_]*$/.test(column.name) &&
          (/email|user_id|account_id|(?:created|updated|invited|accepted|activated|revoked)_by/.test(
            column.name,
          ) ||
            /actor|declarant|reviewer|_json|snapshot|payload/.test(column.name)),
      );
      for (const column of candidateCols) {
        conditions.push(`"${column.name}" IN (${placeholders})`);
        values.push(...identities);
        if (/_json|snapshot|payload/.test(column.name)) {
          conditions.push(
            `(json_valid("${column.name}") AND EXISTS (SELECT 1 FROM json_tree("${column.name}") WHERE type='text' AND value IN (${placeholders})))`,
          );
          values.push(...identities);
        }
      }
    }

    if (!conditions.length) continue;
    const row = await db
      .prepare(
        `SELECT 1 FROM "${table}" WHERE ${conditions.map((part) => `(${part})`).join(" OR ")} LIMIT 1`,
      )
      .bind(...values)
      .first();
    if (row) pending.push(table);
  }
  return pending;
}

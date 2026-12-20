/** Static ownership predicates: no table, column or SQL fragment comes from a request. */
export type AccountScope = { table: string; where: string; values: string[] };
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
  if (tables.has("course_leads"))
    scopes.push({
      table: "course_leads",
      where: "account_user_id=?",
      values: [user.accountUserId],
    });
  if (tables.has("enrolments"))
    for (const table of ["lesson_progress", "quiz_attempts", "certificates", "course_reviews"])
      if (tables.has(table))
        scopes.push({
          table,
          where: "enrolment_id IN (SELECT id FROM enrolments WHERE account_user_id=?)",
          values: [user.accountUserId],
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
  "course_leads",
  "enrolments",
  "brand_channel_follows",
  "newsletter_preference_receipts",
  "playback_progress_events",
  "playback_progress",
  "playback_sessions",
  "account_preferences",
  "community_verifications",
  "community_verification_audit",
  "community_member_profiles",
  "invitation_delivery_queue",
  "invitation_waitlist",
  "devices",
  "organization_memberships",
] as const;
/** Detect remaining identity pointers instead of claiming success over unknown/immutable domains. */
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
  const pending: string[] = [];
  for (const table of tables) {
    if (table === "account_deletions" || !/^[a-z_][a-z0-9_]*$/.test(table)) continue;
    const info = await db
      .prepare(`PRAGMA table_info("${table}")`)
      .all<{ name: string; type: string }>();
    const columns = (info.results ?? []).filter(
      (column) =>
        /^[a-z_][a-z0-9_]*$/.test(column.name) &&
        (/email|user_id|account_id|(?:created|updated|invited|accepted|activated|revoked)_by/.test(
          column.name,
        ) ||
          /actor|declarant|reviewer|_json|snapshot|payload/.test(column.name)),
    );
    if (!columns.length) continue;
    const conditions: string[] = [],
      values: string[] = [];
    for (const column of columns) {
      conditions.push(`"${column.name}" IN (${identities.map(() => "?").join(",")})`);
      values.push(...identities);
      if (/_json|snapshot|payload/.test(column.name)) {
        for (const identity of identities) {
          conditions.push(`instr("${column.name}",?)>0`);
          values.push(identity);

        }
      }
    }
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

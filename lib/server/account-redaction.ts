import { sha256Hex } from "./crypto";
/** Static reviewed attribution columns. Unknown/embedded identities remain pending. */
const attribution: Record<string, readonly string[]> = {
  channel_invitations: ["invited_email", "invited_by", "accepted_by", "revoked_by"],
  channel_memberships: [
    "user_email",
    "account_user_id",
    "invited_by",
    "activated_by",
    "suspended_by",
    "revoked_by",
  ],
  channel_public_profiles: ["updated_by", "published_by"],
  channel_studio_workspaces: ["created_by", "updated_by"],
  channel_artwork_assets: ["submitted_by", "reviewed_by"],
  channel_artwork_approved_versions: ["reviewed_by"],
  channel_artwork_revocations: ["revoked_by"],
  channel_relationship_disclosures: ["recorded_by"],
  channel_audit_events: ["actor_email"],
  creator_submissions: ["created_by", "updated_by"],
  creator_submission_revisions: ["created_by"],
  creator_submission_events: ["actor_email"],
  creator_media_publications: ["published_by", "updated_by"],
  brand_flares: ["created_by"],
  courses: ["instructor_user_id"],
  academy_d1_checkouts: ["account_user_id"],
  shop_orders: ["account_user_id"],
  billing_orders: ["account_user_id", "beneficiary_account_user_id"],
  billing_availability: ["instructor_account_user_id"],
  billing_connect_accounts: ["account_user_id"],
  billing_settlements: ["account_user_id"],
  creator_subscriptions: ["account_user_id", "user_email"],
  creator_subscription_commands: ["account_user_id"],
  merchandise_orders: ["account_user_id"],
  merchandise_order_events: ["account_user_id"],
  merchandise_shipping: ["account_user_id"],
  merchandise_shipping_events: ["account_user_id"],
  merchandise_payment_operations: ["account_user_id"],
  merchandise_refund_operations: [
    "account_user_id",
    "reviewed_by_email",
    "reviewed_by_account_user_id",
    "updated_by_email",
    "updated_by_account_user_id",
  ],
  merchandise_refund_credit_operations: [
    "account_user_id",
    "requested_by_email",
    "requested_by_account_user_id",
    "updated_by_email",
    "updated_by_account_user_id",
    "approved_by_email",
    "approved_by_account_user_id",
  ],
};
export type AccountErasureHooks = {
  /** Must acknowledge actual provider erasure; absent hooks never count as success. */
  eraseNewsletter?: (reference: { id: string; externalId: string }) => Promise<boolean>;
  eraseCommerce?: (reference: { table: string; id: string }) => Promise<boolean>;
};
export async function redactSharedAccountData(
  db: D1Database,
  user: { accountUserId: string; email: string },
  tables: Set<string>,
  hooks: AccountErasureHooks = {},
) {
  const deletionColumns = await db
    .prepare("PRAGMA table_info(account_deletions)")
    .all<{ name: string }>();
  if (!(deletionColumns.results ?? []).some((c) => c.name === "redaction_user_id")) return [];
  const subject = `clerk:user_deleted_${await sha256Hex(user.accountUserId)}`,
    email = `${subject}@deleted.invalid`;
  await db
    .prepare(
      "UPDATE account_deletions SET redaction_user_id=?,redaction_email=? WHERE account_user_id=? AND clerk_deleted_at IS NOT NULL AND purged_at IS NULL AND julianday(purge_after)<=julianday('now')",
    )
    .bind(subject, email, user.accountUserId)
    .run();
  const pending: string[] = [];
  for (const [table, columns] of Object.entries(attribution)) {
    if (!tables.has(table)) continue;
    const present = new Set(
      (await db.prepare(`PRAGMA table_info("${table}")`).all<{ name: string }>()).results.map(
        (c) => c.name,
      ),
    );
    const fields = columns.filter((c) => present.has(c));
    if (!fields.length) continue;
    const assignments = fields.map(
      (c) => `"${c}"=CASE WHEN "${c}"=? THEN ? WHEN ?<>'' AND "${c}"=? THEN ? ELSE "${c}" END`,
    );
    const condition = fields.map((c) => `("${c}"=? OR (?<>'' AND "${c}"=?))`).join(" OR ");
    await db
      .prepare(
        `UPDATE "${table}" SET ${assignments.join(",")} WHERE (${condition}) AND EXISTS (SELECT 1 FROM account_deletions WHERE account_user_id=? AND redaction_user_id=? AND julianday(purge_after)<=julianday('now') AND clerk_deleted_at IS NOT NULL AND purged_at IS NULL)`,
      )
      .bind(
        ...fields.flatMap(() => [user.accountUserId, subject, user.email, user.email, email]),
        ...fields.flatMap(() => [user.accountUserId, user.email, user.email]),
        user.accountUserId,
        subject,
      )
      .run();
    if (table === "courses")
      await db
        .prepare(
          "UPDATE courses SET instructor_name='Deleted instructor' WHERE instructor_user_id=?",
        )
        .bind(subject)
        .run();
  }
  if (tables.has("newsletter_preferences")) {
    const rows = await db
      .prepare(
        "SELECT id,external_id externalId FROM newsletter_preferences WHERE account_user_id=?",
      )
      .bind(user.accountUserId)
      .all<{ id: string; externalId: string }>();
    for (const row of rows.results) {
      if (!hooks.eraseNewsletter || !(await hooks.eraseNewsletter(row))) {
        pending.push("newsletter_preferences:external_erasure");
        continue;
      }
      await db.batch([
        db.prepare("DELETE FROM newsletter_preference_receipts WHERE preference_id=?").bind(row.id),
        db
          .prepare("DELETE FROM newsletter_preferences WHERE id=? AND account_user_id=?")
          .bind(row.id, user.accountUserId),
      ]);
    }
  }
  // Provider-linked commerce needs its owning service's explicit acknowledgement. Local financial
  // terms and receipt identifiers remain intact; replacing an account pointer is not provider erasure.
  for (const table of [
    "shop_orders",
    "billing_orders",
    "academy_d1_checkouts",
    "merchandise_orders",
    "creator_subscriptions",
  ]) {
    if (!tables.has(table)) continue;
    const rows = await db
      .prepare(`SELECT id FROM "${table}" WHERE account_user_id IN (?,?)`)
      .bind(user.accountUserId, subject)
      .all<{ id: string }>();
    for (const row of rows.results)
      if (!hooks.eraseCommerce || !(await hooks.eraseCommerce({ table, id: row.id })))
        pending.push(`${table}:external_erasure`);
  }
  return [...new Set(pending)];
}

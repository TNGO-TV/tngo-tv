import { logError } from "./log";
import {
  accountTables,
  ownedAccountScopes,
  privatePurgeOrder,
  remainingAccountData,
} from "./account-data";
import { sha256Hex } from "./crypto";
import { eraseSocialAccount } from "./social-account-deletion";
/** Durable tombstone is committed before calling Clerk, allowing safe retries. */
export async function requestAccountDeletion(
  db: D1Database,
  user: { accountUserId: string; email: string },
  deleteClerk: (id: string) => Promise<unknown>,
) {
  const at = new Date().toISOString(),
    purge = new Date(Date.now() + 30 * 86400000).toISOString();
  await db.batch([
    db
      .prepare(
        "INSERT INTO account_deletions(account_user_id,email,requested_at,purge_after) VALUES(?,?,?,?) ON CONFLICT(account_user_id) DO NOTHING",
      )
      .bind(user.accountUserId, user.email, at, purge),
    db
      .prepare(
        "UPDATE social_profiles SET status='deleted',name='',bio='',privacy='private',settings_json='{}',interests_json='[]',updated_at=? WHERE account_user_id=?",
      )
      .bind(at, user.accountUserId),
    db
      .prepare("UPDATE devices SET status='revoked',updated_at=? WHERE user_email=?")
      .bind(at, user.email),
    db
      .prepare(
        "UPDATE channel_memberships SET status='revoked',revoked_by=?,revoked_at=?,revocation_reason='Account deleted',version=version+1,updated_at=? WHERE account_user_id=? AND status IN ('active','invited','suspended')",
      )
      .bind(user.email, at, at, user.accountUserId),
    db
      .prepare(
        "UPDATE organization_memberships SET status='revoked' WHERE user_email=? AND status='active'",
      )
      .bind(user.email),
  ]);
  const stored = await db
    .prepare("SELECT purge_after FROM account_deletions WHERE account_user_id=?")
    .bind(user.accountUserId)
    .first<{ purge_after: string }>();
  const deleted = await completeClerkDeletion(db, user.accountUserId, deleteClerk);
  return {
    deleted,
    ...(!deleted ? { pending: true } : {}),
    purgeAfter: stored?.purge_after ?? purge,
  };
}
/** Purges owned private data after 30 days; unknown/shared domain pointers keep the job pending. */
export async function purgeAccountPrivateData(
  db: D1Database,
  bucket: R2Bucket,
  userId: string,
  at = new Date().toISOString(),
) {
  const row = await db
    .prepare(
      "SELECT email FROM account_deletions WHERE account_user_id=? AND purge_after<=? AND clerk_deleted_at IS NOT NULL AND purged_at IS NULL",
    )
    .bind(userId, at)
    .first<{ email: string }>();
  if (!row) return { purged: false };
  const tables = await accountTables(db);
  const files = await db
    .prepare(
      "SELECT screenshot_key key FROM member_feedback WHERE account_user_id=? AND screenshot_key IS NOT NULL",
    )
    .bind(userId)
    .all<{ key: string }>();
  const keys = (files.results ?? []).map((file) => file.key);
  for (let offset = 0; offset < keys.length; offset += 1000)
    await bucket.delete(keys.slice(offset, offset + 1000));
  await eraseSocialAccount(userId);
  const invitations = await db
    .prepare("SELECT id FROM invitations WHERE accepted_user_id=? OR email=?")
    .bind(userId, row.email)
    .all<{ id: string }>();
  if (tables.has("funnel_subjects"))
    for (const invite of invitations.results ?? [])
      await db
        .prepare("DELETE FROM funnel_subjects WHERE subject_key=?")
        .bind(await sha256Hex(invite.id))
        .run();
  const redacted = `deleted_${await sha256Hex(userId)}`;
  const scopes = ownedAccountScopes(tables, { accountUserId: userId, email: row.email });
  const statements = privatePurgeOrder.flatMap((table) => {
    const scope = scopes.find((scope) => scope.table === table);
    return scope
      ? [db.prepare(`DELETE FROM "${table}" WHERE ${scope.where}`).bind(...scope.values)]
      : [];
  });
  statements.push(
    db
      .prepare("DELETE FROM invitations WHERE accepted_user_id=? OR email=?")
      .bind(userId, row.email),
  );
  for (const key of [
    `feedback:${userId}`,
    `feedback-body:${userId}`,
    `funnel:${userId}`,
    `export:${userId}`,
    `owner:invites:${row.email}`,
    `waitlist:email:${await sha256Hex(row.email)}`,
  ])
    if (tables.has("invitation_rate_limits"))
      statements.push(db.prepare("DELETE FROM invitation_rate_limits WHERE key=?").bind(key));
  await db.batch(statements);
  const pending = await remainingAccountData(db, tables, {
    accountUserId: userId,
    email: row.email,
  });
  if (pending.length) {
    await db
      .prepare(
        "UPDATE account_deletions SET failure='Domain data purge pending' WHERE account_user_id=?",
      )
      .bind(userId)
      .run();
    return { purged: false, privateDataPurged: true, pendingDomains: pending };
  }
  await db
    .prepare(
      "UPDATE account_deletions SET account_user_id=?,email='',purged_at=?,failure=NULL WHERE account_user_id=? AND purged_at IS NULL",
    )
    .bind(redacted, at, userId)
    .run();
  return { purged: true, privateDataPurged: true, pendingDomains: [] };
}

/** A 404 is an acknowledgement for a previously deleted Clerk user, making retries safe. */
export async function completeClerkDeletion(
  db: D1Database,
  userId: string,
  deleteClerk: (id: string) => Promise<unknown>,
) {
  try {
    await deleteClerk(userId.replace(/^clerk:/, ""));
  } catch (error) {
    if (!error || typeof error !== "object" || !("status" in error) || error.status !== 404) {
      const providerStatus = Number((error as { status?: number } | null)?.status);
      if (
        !(providerStatus >= 400 && providerStatus < 500) &&
        (error as { name?: string } | null)?.name !== "AbortError"
      )
        logError("public.deletion.clerk", error);
      await db
        .prepare(
          "UPDATE account_deletions SET failure='Clerk deletion pending' WHERE account_user_id=?",
        )
        .bind(userId)
        .run();
      return false;
    }
  }
  await db
    .prepare(
      "UPDATE account_deletions SET clerk_deleted_at=?,failure=NULL WHERE account_user_id=? AND clerk_deleted_at IS NULL",
    )
    .bind(new Date().toISOString(), userId)
    .run();
  return true;
}
/** Existing owner scheduler can call this batch without storing an owner browser session. */
export async function runAccountPurgeBatch(
  db: D1Database,
  bucket: R2Bucket,
  deleteClerk: (id: string) => Promise<unknown>,
  at = new Date().toISOString(),
) {
  const pending = await db
    .prepare(
      "SELECT account_user_id id FROM account_deletions WHERE clerk_deleted_at IS NULL AND purged_at IS NULL ORDER BY requested_at LIMIT 10",
    )
    .all<{ id: string }>();
  let clerkCompleted = 0;
  for (const row of pending.results ?? [])
    if (await completeClerkDeletion(db, row.id, deleteClerk)) clerkCompleted++;
  const due = await db
    .prepare(
      "SELECT account_user_id id FROM account_deletions WHERE purge_after<=? AND clerk_deleted_at IS NOT NULL AND purged_at IS NULL ORDER BY purge_after LIMIT 10",
    )
    .bind(at)
    .all<{ id: string }>();
  let purged = 0,
    privateDataPurged = 0;
  const pendingDomains = new Set<string>();
  for (const row of due.results ?? []) {
    try {
      const result = await purgeAccountPrivateData(db, bucket, row.id, at);
      if (result.purged) purged++;
      if (result.privateDataPurged) privateDataPurged++;
      for (const domain of result.pendingDomains ?? []) pendingDomains.add(domain);
    } catch (error) {
      if ((error as { name?: string } | null)?.name !== "AbortError")
        logError("studio.deletion.purge", error);
      await db
        .prepare(
          "UPDATE account_deletions SET failure='Private data purge pending' WHERE account_user_id=? AND purged_at IS NULL",
        )
        .bind(row.id)
        .run();
    }
  }
  const remaining = await db
    .prepare("SELECT count(*) count FROM account_deletions WHERE purged_at IS NULL")
    .first<{ count: number }>();
  return {
    clerkCompleted,
    purged,
    privateDataPurged,
    pendingDomains: [...pendingDomains],
    remaining: remaining?.count ?? 0,
  };
}

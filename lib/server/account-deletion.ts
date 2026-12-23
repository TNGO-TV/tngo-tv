import { redactSharedAccountData, type AccountErasureHooks } from "./account-redaction";
import { logError } from "./log";
import {
  accountTables,
  ownedAccountScopes,
  privatePurgeOrder,
  remainingAccountData,
} from "./account-data";
import { sha256Hex } from "./crypto";
import { eraseSocialAccount, eraseSocialChats } from "./social-account-deletion";
/** Durable app disablement precedes external erasure; retries retain the original deadline. */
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
      .prepare("UPDATE devices SET status='revoked',updated_at=? WHERE account_user_id=?")
      .bind(at, user.accountUserId),
    db
      .prepare(
        "UPDATE channel_memberships SET status='revoked',revoked_by=?,revoked_at=?,revocation_reason='Account deleted',version=version+1,updated_at=? WHERE account_user_id=? AND status IN ('active','invited','suspended')",
      )
      .bind(user.email, at, at, user.accountUserId),
    db
      .prepare(
        "UPDATE organization_memberships SET status='revoked' WHERE account_user_id=? AND status='active'",
      )
      .bind(user.accountUserId),
  ]);
  try {
    await eraseSocialChats(user.accountUserId);
  } catch (error) {
    // The account is off already, and the purge does this again before it finishes.
    logError("account.deletion.chats", error);
  }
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
  userId: string,
  at = new Date().toISOString(),
  hooks: AccountErasureHooks = {},
) {
  const row = await db
    .prepare(
      "SELECT email FROM account_deletions WHERE account_user_id=? AND purge_after<=? AND clerk_deleted_at IS NOT NULL AND purged_at IS NULL AND EXISTS(SELECT 1 FROM account_erasure_acknowledgements a WHERE a.account_user_id=account_deletions.account_user_id)",
    )
    .bind(userId, at)
    .first<{ email: string }>();
  if (!row) return { purged: false };
  const tables = await accountTables(db);
  // This subject-bound erasure receipt is control state, like the deletion
  // tombstone; keep it until completion, then replace its opaque subject below.
  tables.delete("account_erasure_acknowledgements");
  await eraseSocialAccount(userId);
  const invitations = await db
    .prepare("SELECT id FROM invitations WHERE accepted_user_id=?")
    .bind(userId)
    .all<{ id: string }>();
  if (tables.has("funnel_subjects"))
    for (const invite of invitations.results ?? [])
      await db
        .prepare("DELETE FROM funnel_subjects WHERE subject_key=?")
        .bind(await sha256Hex(invite.id))
        .run();
  const redacted = `deleted_${await sha256Hex(userId)}`;
  const externalPending = await redactSharedAccountData(
    db,
    { accountUserId: userId, email: row.email },
    tables,
    hooks,
  );
  const scopes = ownedAccountScopes(tables, { accountUserId: userId, email: row.email });
  const statements = privatePurgeOrder.flatMap((table) => {
    const scope = scopes.find((scope) => scope.table === table);
    return scope
      ? [db.prepare(`DELETE FROM "${table}" WHERE ${scope.where}`).bind(...scope.values)]
      : [];
  });
  statements.push(db.prepare("DELETE FROM invitations WHERE accepted_user_id=?").bind(userId));
  for (const key of [`funnel:${userId}`, `export:${userId}`])
    if (tables.has("invitation_rate_limits"))
      statements.push(db.prepare("DELETE FROM invitation_rate_limits WHERE key=?").bind(key));
  await db.batch(statements);
  const pending = await remainingAccountData(db, tables, {
    accountUserId: userId,
    email: row.email,
  });
  pending.push(...externalPending);
  if (pending.length) {
    await db
      .prepare(
        "UPDATE account_deletions SET failure='Domain data purge pending' WHERE account_user_id=?",
      )
      .bind(userId)
      .run();
    return { purged: false, privateDataPurged: true, pendingDomains: pending };
  }
  await db.batch([
    db
      .prepare(
        "UPDATE account_erasure_acknowledgements SET account_user_id=? WHERE account_user_id=?",
      )
      .bind(redacted, userId),
    db
      .prepare(
        "UPDATE account_deletions SET account_user_id=?,email='',purged_at=?,failure=NULL WHERE account_user_id=? AND purged_at IS NULL",
      )
      .bind(redacted, at, userId),
  ]);
  return { purged: true, privateDataPurged: true, pendingDomains: [] };
}

/** The historical function/column name is retained for compatibility. Completion
 * requires explicit subject-bound vault AND issuer acknowledgements, never HTTP 404. */
export async function completeClerkDeletion(
  db: D1Database,
  userId: string,
  deleteClerk: (id: string) => Promise<unknown>,
) {
  try {
    const acknowledgement = await deleteClerk(userId);
    if (
      !acknowledgement ||
      typeof acknowledgement !== "object" ||
      !("accountUserId" in acknowledgement) ||
      acknowledgement.accountUserId !== userId ||
      !("vaultPurged" in acknowledgement) ||
      acknowledgement.vaultPurged !== true ||
      !("issuerDeleted" in acknowledgement) ||
      acknowledgement.issuerDeleted !== true ||
      !("sessionsRevoked" in acknowledgement) ||
      acknowledgement.sessionsRevoked !== true
    )
      throw new Error("Account erasure acknowledgement pending");
  } catch (error) {
    const providerStatus = Number((error as { status?: number } | null)?.status);
    if (
      !(providerStatus >= 400 && providerStatus < 500) &&
      (error as { name?: string } | null)?.name !== "AbortError"
    )
      logError("public.deletion.identity", error);
    await db
      .prepare(
        "UPDATE account_deletions SET failure='Vault and identity erasure pending' WHERE account_user_id=? AND clerk_deleted_at IS NULL",
      )
      .bind(userId)
      .run();
    return false;
  }
  const acknowledgedAt = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        "INSERT INTO account_erasure_acknowledgements(account_user_id,vault_purged_at,issuer_deleted_at,sessions_revoked_at,acknowledged_at) VALUES(?,?,?,?,?) ON CONFLICT(account_user_id) DO NOTHING",
      )
      .bind(userId, acknowledgedAt, acknowledgedAt, acknowledgedAt, acknowledgedAt),
    db
      .prepare(
        "UPDATE account_deletions SET clerk_deleted_at=COALESCE(clerk_deleted_at,?),failure=NULL WHERE account_user_id=? AND purged_at IS NULL",
      )
      .bind(acknowledgedAt, userId),
  ]);
  return true;
}
/** Existing owner scheduler can call this batch without storing an owner browser session. */
export async function runAccountPurgeBatch(
  db: D1Database,
  deleteClerk: (id: string) => Promise<unknown>,
  at = new Date().toISOString(),
  hooks: AccountErasureHooks = {},
) {
  const pending = await db
    .prepare(
      "SELECT account_user_id id FROM account_deletions WHERE purged_at IS NULL AND NOT EXISTS(SELECT 1 FROM account_erasure_acknowledgements a WHERE a.account_user_id=account_deletions.account_user_id) ORDER BY requested_at LIMIT 10",
    )
    .all<{ id: string }>();
  let clerkCompleted = 0;
  for (const row of pending.results ?? [])
    if (await completeClerkDeletion(db, row.id, deleteClerk)) clerkCompleted++;
  const due = await db
    .prepare(
      "SELECT account_user_id id FROM account_deletions WHERE purge_after<=? AND clerk_deleted_at IS NOT NULL AND purged_at IS NULL AND EXISTS(SELECT 1 FROM account_erasure_acknowledgements a WHERE a.account_user_id=account_deletions.account_user_id) ORDER BY purge_after LIMIT 10",
    )
    .bind(at)
    .all<{ id: string }>();
  let purged = 0,
    privateDataPurged = 0;
  const pendingDomains = new Set<string>();
  for (const row of due.results ?? []) {
    try {
      const result = await purgeAccountPrivateData(db, row.id, at, hooks);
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

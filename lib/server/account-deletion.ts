import { redactSharedAccountData, type AccountErasureHooks } from "./account-redaction";
import { logError } from "./log";
import {
  accountTables,
  ownedAccountScopes,
  privatePurgeOrder,
  remainingAccountData,
  sha256HexSync,
} from "./account-data";
import { sha256Hex } from "./crypto";
import { wroteRow } from "./d1-changes";
import { getMediaBucket } from "./storage";
import { eraseSocialAccount, eraseSocialChats } from "./social-account-deletion";

export type AccountErasureAcknowledgement = {
  accountUserId: string;
  vaultPurged: boolean;
  issuerDeleted: boolean;
  sessionsRevoked: boolean;
  vaultStatus?: string;
  issuerStatus?: string;
  sessionsStatus?: string;
  vaultPurgedAt?: string;
  issuerDeletedAt?: string;
  sessionsRevokedAt?: string;
  localSessionOnly?: boolean;
  receipt?: Record<string, unknown>;
};

const LEASE_MS = 5 * 60 * 1000;
const BASE_BACKOFF_MS = 60 * 1000;
const MAX_BACKOFF_MS = 24 * 60 * 60 * 1000;
const DISALLOWED_STATUSES = new Set([
  "local_only",
  "local_session_only",
  "not_confirmed",
  "not_revoked",
  "failed",
  "pending",
]);

function retryDelayMs(nextRetryCount: number): number {
  const exp = Math.min(Math.max(nextRetryCount - 1, 0), 10);
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, exp));
}

async function tableColumnSet(db: D1Database, table: string): Promise<Set<string>> {
  const info = await db.prepare(`PRAGMA table_info("${table}")`).all<{ name: string }>();
  return new Set((info.results ?? []).map((c) => c.name));
}

function isMissingR2Object(error: unknown): boolean {
  const status = Number((error as { status?: number } | null)?.status);
  const code = String((error as { code?: string; name?: string } | null)?.code ?? "");
  return status === 404 || code === "NoSuchKey";
}

function sanitizeReceiptMetadata(input: AccountErasureAcknowledgement): string {
  const raw = input.receipt && typeof input.receipt === "object" ? input.receipt : {};
  const allowedKeys = [
    "source",
    "vault",
    "identity",
    "sessions",
    "vaultStatus",
    "issuerStatus",
    "sessionsStatus",
    "localSessionCleared",
    "requestId",
  ] as const;
  const safe: Record<string, string | boolean | number> = {
    vaultStatus: input.vaultStatus ?? "purged",
    issuerStatus: input.issuerStatus ?? "deleted",
    sessionsStatus: input.sessionsStatus ?? "issuer_revoked",
  };
  for (const key of allowedKeys) {
    const val = raw[key];
    if (typeof val === "boolean" || typeof val === "number") safe[key] = val;
    else if (typeof val === "string" && val.length <= 128 && !/[\x00-\x1f\x7f]/.test(val))
      safe[key] = val;
  }
  return JSON.stringify(safe);
}

/**
 * Persist a durable resumable deletion intent BEFORE calling any external issuer or vault API.
 * Never disables local account state on retryable 5xx/network failure before issuer confirmation,
 * and preserves the single original purge_after deadline across retries.
 */
export async function recordAccountDeletionIntent(
  db: D1Database,
  user: { accountUserId: string; email: string },
) {
  const at = new Date().toISOString();
  const purge = new Date(Date.now() + 30 * 86400000).toISOString();
  const cols = await tableColumnSet(db, "account_deletions");
  if (cols.has("last_stage")) {
    await db
      .prepare(
        "INSERT INTO account_deletions(account_user_id,email,requested_at,purge_after,last_stage) VALUES(?,?,?,?,'intent_pending') ON CONFLICT(account_user_id) DO NOTHING",
      )
      .bind(user.accountUserId, user.email, at, purge)
      .run();
  } else {
    await db
      .prepare(
        "INSERT INTO account_deletions(account_user_id,email,requested_at,purge_after) VALUES(?,?,?,?) ON CONFLICT(account_user_id) DO NOTHING",
      )
      .bind(user.accountUserId, user.email, at, purge)
      .run();
  }
  const stored = await db
    .prepare("SELECT requested_at, purge_after FROM account_deletions WHERE account_user_id=?")
    .bind(user.accountUserId)
    .first<{ requested_at: string; purge_after: string }>();
  return {
    requestedAt: stored?.requested_at ?? at,
    purgeAfter: stored?.purge_after ?? purge,
  };
}

/** Disable local access and memberships once deletion is committed or confirmed. */
export async function disableLocalAccountAccess(
  db: D1Database,
  user: { accountUserId: string; email: string },
  at = new Date().toISOString(),
) {
  const cols = await tableColumnSet(db, "account_deletions");
  const statements: D1PreparedStatement[] = [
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
  ];
  if (cols.has("last_stage")) {
    statements.push(
      db
        .prepare(
          "UPDATE account_deletions SET last_stage=CASE WHEN last_stage='purged' THEN 'purged' ELSE 'local_disabled' END WHERE account_user_id=? AND purged_at IS NULL",
        )
        .bind(user.accountUserId),
    );
  }
  await db.batch(statements);
  try {
    await eraseSocialChats(user.accountUserId);
  } catch (error) {
    // The account is off already, and the purge does this again before it finishes.
    logError("account.deletion.chats", error);
  }
}

/** Durable app disablement precedes external erasure; retries retain the original deadline. */
export async function requestAccountDeletion(
  db: D1Database,
  user: { accountUserId: string; email: string },
  deleteIdentity: (id: string) => Promise<unknown>,
) {
  const at = new Date().toISOString(),
    purge = new Date(Date.now() + 30 * 86400000).toISOString();
  const cols = await tableColumnSet(db, "account_deletions");
  const statements: D1PreparedStatement[] = [
    cols.has("last_stage")
      ? db
          .prepare(
            "INSERT INTO account_deletions(account_user_id,email,requested_at,purge_after,last_stage) VALUES(?,?,?,?,'local_disabled') ON CONFLICT(account_user_id) DO UPDATE SET last_stage=CASE WHEN account_deletions.last_stage='purged' THEN 'purged' ELSE 'local_disabled' END",
          )
          .bind(user.accountUserId, user.email, at, purge)
      : db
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
  ];
  await db.batch(statements);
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
  const deleted = await completeIdentityDeletion(db, user.accountUserId, deleteIdentity);
  return {
    deleted,
    ...(!deleted ? { pending: true } : {}),
    purgeAfter: stored?.purge_after ?? purge,
  };
}

async function deleteInstructorApplicationR2Objects(
  db: D1Database,
  tables: Set<string>,
  userId: string,
  bucket?: Pick<R2Bucket, "delete">,
) {
  const keys = new Set<string>();
  if (tables.has("academy_instructor_applications_d1") && tables.has("course_leads")) {
    const appRows = await db
      .prepare(
        "SELECT a.attachments_json FROM academy_instructor_applications_d1 a JOIN course_leads l ON l.id=a.lead_id WHERE l.account_user_id=?",
      )
      .bind(userId)
      .all<{ attachments_json: string }>();
    for (const appRow of appRows.results ?? []) {
      try {
        const parsed = JSON.parse(appRow.attachments_json) as unknown;
        if (Array.isArray(parsed)) {
          for (const entry of parsed) {
            const key =
              entry && typeof entry === "object" && "key" in entry
                ? (entry as { key?: unknown }).key
                : null;
            if (typeof key === "string" && key.startsWith("academy/applications/")) keys.add(key);
          }
        }
      } catch {
        /* Ignore malformed JSON; non-empty rows still deleted in D1. */
      }
    }
  }
  if (tables.has("academy_application_uploads")) {
    const uploadRows = await db
      .prepare("SELECT object_key FROM academy_application_uploads WHERE account_user_id=?")
      .bind(userId)
      .all<{ object_key: string }>();
    for (const row of uploadRows.results ?? []) {
      if (row.object_key && row.object_key.startsWith("academy/applications/"))
        keys.add(row.object_key);
    }
  }
  if (!keys.size) return;
  const targetBucket = bucket ?? getMediaBucket();
  for (const key of keys) {
    try {
      await targetBucket.delete(key);
    } catch (error) {
      if (!isMissingR2Object(error)) throw error;
    }
  }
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
  // Subject-bound erasure receipts are control state, like the deletion tombstone;
  // keep them until completion, then replace their opaque subject below.
  tables.delete("account_erasure_acknowledgements");
  const hasExternalLinks = tables.has("account_external_erasure_links");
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
  // W31: Delete referenced R2 instructor attachments BEFORE deleting D1 application & course_leads rows.
  // Fails safely on R2 outage while preserving original purge_after and D1 pointers for retry.
  await deleteInstructorApplicationR2Objects(db, tables, userId, hooks.bucket);

  const scopes = ownedAccountScopes(tables, { accountUserId: userId, email: row.email });
  const statements = privatePurgeOrder.flatMap((table) => {
    const scope = scopes.find((s) => s.table === table);
    return scope
      ? [db.prepare(`DELETE FROM "${table}" WHERE ${scope.where}`).bind(...scope.values)]
      : [];
  });
  if (tables.has("film_view_marks") && tables.has("free_view_salts")) {
    const salts = await db
      .prepare("SELECT day, salt FROM free_view_salts")
      .all<{ day: string; salt: string }>();
    for (const s of salts.results ?? []) {
      const memberHash = sha256HexSync(`${s.salt}:member:${userId}`);
      statements.push(
        db
          .prepare("DELETE FROM film_view_marks WHERE day=? AND viewer_hash=?")
          .bind(s.day, memberHash),
      );
    }
  }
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
  const delCols = await tableColumnSet(db, "account_deletions");
  const finalBatch: D1PreparedStatement[] = [
    db
      .prepare(
        "UPDATE account_erasure_acknowledgements SET account_user_id=? WHERE account_user_id=?",
      )
      .bind(redacted, userId),
  ];
  if (hasExternalLinks) {
    finalBatch.push(
      db
        .prepare(
          "UPDATE account_external_erasure_links SET account_user_id=? WHERE account_user_id=?",
        )
        .bind(redacted, userId),
    );
  }
  finalBatch.push(
    delCols.has("last_stage")
      ? db
          .prepare(
            "UPDATE account_deletions SET account_user_id=?,email='',purged_at=?,failure=NULL,next_retry_at=NULL,lease_until=NULL,last_stage='purged' WHERE account_user_id=? AND purged_at IS NULL",
          )
          .bind(redacted, at, userId)
      : db
          .prepare(
            "UPDATE account_deletions SET account_user_id=?,email='',purged_at=?,failure=NULL WHERE account_user_id=? AND purged_at IS NULL",
          )
          .bind(redacted, at, userId),
  );
  await db.batch(finalBatch);
  return { purged: true, privateDataPurged: true, pendingDomains: [] };
}

/** The historical function/column name is retained for compatibility. Completion
 * requires explicit subject-bound vault, issuer, AND issuer-wide session revocation
 * acknowledgements — never HTTP 404 and never local browser cookie clearing alone. */
export async function completeIdentityDeletion(
  db: D1Database,
  userId: string,
  deleteIdentity: (id: string) => Promise<unknown>,
) {
  let ack: AccountErasureAcknowledgement;
  try {
    const raw = await deleteIdentity(userId);
    if (
      !raw ||
      typeof raw !== "object" ||
      !("accountUserId" in raw) ||
      (raw as AccountErasureAcknowledgement).accountUserId !== userId ||
      !("vaultPurged" in raw) ||
      (raw as AccountErasureAcknowledgement).vaultPurged !== true ||
      !("issuerDeleted" in raw) ||
      (raw as AccountErasureAcknowledgement).issuerDeleted !== true ||
      !("sessionsRevoked" in raw) ||
      (raw as AccountErasureAcknowledgement).sessionsRevoked !== true
    )
      throw new Error("Account erasure acknowledgement pending");
    ack = raw as AccountErasureAcknowledgement;
    if (
      ack.localSessionOnly === true ||
      (ack.vaultStatus && DISALLOWED_STATUSES.has(ack.vaultStatus)) ||
      (ack.issuerStatus && DISALLOWED_STATUSES.has(ack.issuerStatus)) ||
      (ack.sessionsStatus && DISALLOWED_STATUSES.has(ack.sessionsStatus))
    )
      throw new Error("Account erasure acknowledgement incomplete");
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
  const vaultPurgedAt = ack.vaultPurgedAt ?? acknowledgedAt;
  const issuerDeletedAt = ack.issuerDeletedAt ?? acknowledgedAt;
  const sessionsRevokedAt = ack.sessionsRevokedAt ?? acknowledgedAt;
  const vaultStatus = ack.vaultStatus ?? "purged";
  const issuerStatus = ack.issuerStatus ?? "deleted";
  const sessionsStatus = ack.sessionsStatus ?? "issuer_revoked";
  const receiptJson = sanitizeReceiptMetadata(ack);

  const delCols = await tableColumnSet(db, "account_deletions");
  if (delCols.has("last_stage")) {
    const existing = await db
      .prepare("SELECT email, last_stage FROM account_deletions WHERE account_user_id=?")
      .bind(userId)
      .first<{ email: string; last_stage: string | null }>();
    if (existing?.last_stage === "intent_pending") {
      await disableLocalAccountAccess(
        db,
        { accountUserId: userId, email: existing.email },
        acknowledgedAt,
      );
    }
  }

  const ackCols = await tableColumnSet(db, "account_erasure_acknowledgements");
  const ackStatement = ackCols.has("vault_status")
    ? db
        .prepare(
          `INSERT INTO account_erasure_acknowledgements
            (account_user_id,vault_purged_at,issuer_deleted_at,sessions_revoked_at,acknowledged_at,vault_status,issuer_status,sessions_status,receipt_json)
           VALUES(?,?,?,?,?,?,?,?,?)
           ON CONFLICT(account_user_id) DO NOTHING`,
        )
        .bind(
          userId,
          vaultPurgedAt,
          issuerDeletedAt,
          sessionsRevokedAt,
          acknowledgedAt,
          vaultStatus,
          issuerStatus,
          sessionsStatus,
          receiptJson,
        )
    : db
        .prepare(
          "INSERT INTO account_erasure_acknowledgements(account_user_id,vault_purged_at,issuer_deleted_at,sessions_revoked_at,acknowledged_at) VALUES(?,?,?,?,?) ON CONFLICT(account_user_id) DO NOTHING",
        )
        .bind(userId, vaultPurgedAt, issuerDeletedAt, sessionsRevokedAt, acknowledgedAt);

  const deletionUpdate = delCols.has("next_retry_at")
    ? db
        .prepare(
          "UPDATE account_deletions SET clerk_deleted_at=COALESCE(clerk_deleted_at,?),failure=NULL,retry_count=0,next_retry_at=NULL,lease_until=NULL,last_stage='acknowledged' WHERE account_user_id=? AND purged_at IS NULL",
        )
        .bind(acknowledgedAt, userId)
    : db
        .prepare(
          "UPDATE account_deletions SET clerk_deleted_at=COALESCE(clerk_deleted_at,?),failure=NULL WHERE account_user_id=? AND purged_at IS NULL",
        )
        .bind(acknowledgedAt, userId);

  await db.batch([ackStatement, deletionUpdate]);
  return true;
}

function ageSeconds(oldestIso: string | null | undefined, nowMs: number): number | null {
  if (!oldestIso) return null;
  const parsed = Date.parse(oldestIso);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Math.floor((nowMs - parsed) / 1000));
}

/**
 * Runs scheduled/owner account purge batches.
 * - W01: Already-acknowledged due purges ALWAYS run even when no background issuer admin adapter is configured.
 * - W03: Uses lease claims + exponential retry backoff independent of purge_after so failing accounts never starve newer deletions.
 */
export async function runAccountPurgeBatch(
  db: D1Database,
  deleteIdentity?: ((id: string) => Promise<unknown>) | null,
  at = new Date().toISOString(),
  hooks: AccountErasureHooks = {},
) {
  const nowMs = Number.isFinite(Date.parse(at)) ? Date.parse(at) : Date.now();
  const leaseUntil = new Date(nowMs + LEASE_MS).toISOString();
  const delCols = await tableColumnSet(db, "account_deletions");
  const hasQueueCols =
    delCols.has("next_retry_at") &&
    delCols.has("retry_count") &&
    delCols.has("lease_until") &&
    delCols.has("last_stage");

  const claimLease = async (id: string, stage: string): Promise<boolean> => {
    if (!hasQueueCols) return true;
    const res = await db
      .prepare(
        `UPDATE account_deletions SET lease_until=?,
           last_stage=CASE WHEN last_stage='intent_pending' THEN last_stage ELSE ? END
         WHERE account_user_id=? AND purged_at IS NULL AND (lease_until IS NULL OR lease_until<=?)
           AND (next_retry_at IS NULL OR next_retry_at<=?)
           AND EXISTS(SELECT 1 FROM account_erasure_acknowledgements a
                      WHERE a.account_user_id=account_deletions.account_user_id)=?`,
      )
      .bind(leaseUntil, stage, id, at, at, stage === "purging" ? 1 : 0)
      .run();
    return wroteRow(res);
  };

  const scheduleBackoff = async (
    id: string,
    previousRetryCount: number,
    failure: string,
    stage: string,
  ) => {
    if (!hasQueueCols) {
      await db
        .prepare(
          "UPDATE account_deletions SET failure=? WHERE account_user_id=? AND purged_at IS NULL",
        )
        .bind(failure, id)
        .run();
      return;
    }
    const nextCount = previousRetryCount + 1;
    const nextRetryAt = new Date(nowMs + retryDelayMs(nextCount)).toISOString();
    await db
      .prepare(
        "UPDATE account_deletions SET failure=?,retry_count=?,next_retry_at=?,lease_until=NULL,last_stage=CASE WHEN last_stage='intent_pending' THEN last_stage ELSE ? END WHERE account_user_id=? AND purged_at IS NULL AND lease_until=?",
      )
      .bind(failure, nextCount, nextRetryAt, stage, id, leaseUntil)
      .run();
  };

  let identityCompleted = 0;
  let leasedSkipped = 0;
  const issuerAdapterConfigured = typeof deleteIdentity === "function";

  if (issuerAdapterConfigured) {
    const pending = hasQueueCols
      ? await db
          .prepare(
            `SELECT account_user_id id, COALESCE(retry_count,0) retryCount FROM account_deletions
             WHERE purged_at IS NULL
               AND NOT EXISTS(SELECT 1 FROM account_erasure_acknowledgements a WHERE a.account_user_id=account_deletions.account_user_id)
               AND (next_retry_at IS NULL OR next_retry_at<=?)
               AND (lease_until IS NULL OR lease_until<=?)
             ORDER BY COALESCE(next_retry_at, requested_at) ASC, requested_at ASC, account_user_id ASC
             LIMIT 10`,
          )
          .bind(at, at)
          .all<{ id: string; retryCount: number }>()
      : await db
          .prepare(
            `SELECT account_user_id id, 0 retryCount FROM account_deletions
             WHERE purged_at IS NULL
               AND NOT EXISTS(SELECT 1 FROM account_erasure_acknowledgements a WHERE a.account_user_id=account_deletions.account_user_id)
             ORDER BY requested_at
             LIMIT 10`,
          )
          .all<{ id: string; retryCount: number }>();

    for (const row of pending.results ?? []) {
      if (!(await claimLease(row.id, "issuer_reconciling"))) {
        leasedSkipped++;
        continue;
      }
      if (await completeIdentityDeletion(db, row.id, deleteIdentity)) {
        identityCompleted++;
      } else {
        await scheduleBackoff(
          row.id,
          row.retryCount ?? 0,
          "Vault and identity erasure pending",
          "issuer_backoff",
        );
      }
    }
  }

  // Always run due acknowledged purges regardless of whether TRIGGER_ACCOUNT_ADMIN is bound.
  const due = hasQueueCols
    ? await db
        .prepare(
          `SELECT account_user_id id, COALESCE(retry_count,0) retryCount FROM account_deletions
           WHERE purge_after<=?
             AND clerk_deleted_at IS NOT NULL
             AND purged_at IS NULL
             AND EXISTS(SELECT 1 FROM account_erasure_acknowledgements a WHERE a.account_user_id=account_deletions.account_user_id)
             AND (next_retry_at IS NULL OR next_retry_at<=?)
             AND (lease_until IS NULL OR lease_until<=?)
           ORDER BY COALESCE(next_retry_at, purge_after) ASC, purge_after ASC, account_user_id ASC
           LIMIT 10`,
        )
        .bind(at, at, at)
        .all<{ id: string; retryCount: number }>()
    : await db
        .prepare(
          `SELECT account_user_id id, 0 retryCount FROM account_deletions
           WHERE purge_after<=?
             AND clerk_deleted_at IS NOT NULL
             AND purged_at IS NULL
             AND EXISTS(SELECT 1 FROM account_erasure_acknowledgements a WHERE a.account_user_id=account_deletions.account_user_id)
           ORDER BY purge_after
           LIMIT 10`,
        )
        .bind(at)
        .all<{ id: string; retryCount: number }>();

  let purged = 0,
    privateDataPurged = 0;
  const pendingDomains = new Set<string>();
  for (const row of due.results ?? []) {
    if (!(await claimLease(row.id, "purging"))) {
      leasedSkipped++;
      continue;
    }
    try {
      const result = await purgeAccountPrivateData(db, row.id, at, hooks);
      if (result.purged) {
        purged++;
      } else {
        await scheduleBackoff(
          row.id,
          row.retryCount ?? 0,
          "Domain data purge pending",
          "domain_pending",
        );
      }
      if (result.privateDataPurged) privateDataPurged++;
      for (const domain of result.pendingDomains ?? []) pendingDomains.add(domain);
    } catch (error) {
      if ((error as { name?: string } | null)?.name !== "AbortError")
        logError("studio.deletion.purge", error);
      await scheduleBackoff(
        row.id,
        row.retryCount ?? 0,
        "Private data purge pending",
        "purge_backoff",
      );
    }
  }

  const remainingStats = await db
    .prepare(
      "SELECT count(*) count, MIN(requested_at) oldestRequested FROM account_deletions WHERE purged_at IS NULL",
    )
    .first<{ count: number; oldestRequested: string | null }>();
  const unacknowledgedStats = await db
    .prepare(
      `SELECT count(*) count FROM account_deletions
       WHERE purged_at IS NULL
         AND NOT EXISTS(SELECT 1 FROM account_erasure_acknowledgements a WHERE a.account_user_id=account_deletions.account_user_id)`,
    )
    .first<{ count: number }>();
  const dueStats = await db
    .prepare(
      `SELECT count(*) count, MIN(purge_after) oldestDue FROM account_deletions
       WHERE purge_after<=?
         AND clerk_deleted_at IS NOT NULL
         AND purged_at IS NULL
         AND EXISTS(SELECT 1 FROM account_erasure_acknowledgements a WHERE a.account_user_id=account_deletions.account_user_id)`,
    )
    .bind(at)
    .first<{ count: number; oldestDue: string | null }>();

  const missingBindings = [
    ...(hooks.missingBindings ?? []),
    ...(!issuerAdapterConfigured ? ["TRIGGER_ACCOUNT_ADMIN"] : []),
  ];

  return {
    identityCompleted,
    purged,
    privateDataPurged,
    pendingDomains: [...pendingDomains],
    remaining: remainingStats?.count ?? 0,
    unacknowledgedPending: unacknowledgedStats?.count ?? 0,
    duePending: dueStats?.count ?? 0,
    leasedSkipped,
    oldestPendingAgeSeconds: ageSeconds(remainingStats?.oldestRequested, nowMs),
    oldestDueAgeSeconds: ageSeconds(dueStats?.oldestDue, nowMs),
    issuerAdapterConfigured,
    missingBindings: [...new Set(missingBindings)],
  };
}

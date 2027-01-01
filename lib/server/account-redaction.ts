import { sha256Hex } from "./crypto";

/** Static reviewed attribution columns. Unknown/embedded identities remain pending. */
const attribution: Record<string, readonly string[]> = {
  invitation_membership_decisions: ["actor_id"],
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
  channel_audit_events: ["actor_email", "actor_account_user_id"],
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

export type ExternalProviderLinkStatus = "local_only" | "linked" | "erased" | "pending_review";
export type AccountErasureHookResult = boolean | { erased: boolean; receiptId?: string | null };

export type AccountErasureHooks = {
  /** Must acknowledge actual provider erasure; absent hooks never count as success for linked rows. */
  eraseNewsletter?: (reference: {
    id: string;
    externalId: string;
    linkStatus?: ExternalProviderLinkStatus;
  }) => Promise<AccountErasureHookResult>;
  eraseCommerce?: (reference: {
    table: string;
    id: string;
    provider?: string;
    externalRef?: string;
    linkStatus?: ExternalProviderLinkStatus;
  }) => Promise<AccountErasureHookResult>;
  bucket?: Pick<R2Bucket, "delete">;
  missingBindings?: string[];
};

export type ExternalErasureEnvironment = {
  BUCKET?: Pick<R2Bucket, "delete">;
  TNGO_EXTERNAL_ERASURE_ADAPTER?: Fetcher;
};

function parseHookResult(result: AccountErasureHookResult | undefined): {
  erased: boolean;
  receiptId: string | null;
} {
  if (result === true) return { erased: true, receiptId: null };
  if (result && typeof result === "object" && result.erased === true) {
    const id =
      typeof result.receiptId === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(result.receiptId)
        ? result.receiptId
        : null;
    return { erased: true, receiptId: id };
  }
  return { erased: false, receiptId: null };
}

/** Build scoped external erasure hooks from Worker bindings; never fakes provider acks. */
export function createExternalErasureHooks(
  env: ExternalErasureEnvironment = {},
): AccountErasureHooks {
  const adapter = env.TNGO_EXTERNAL_ERASURE_ADAPTER;
  const hooks: AccountErasureHooks = {
    ...(env.BUCKET ? { bucket: env.BUCKET } : {}),
  };
  if (!adapter) return hooks;
  const invoke = async (payload: {
    domain: "newsletter" | "commerce";
    table: string;
    id: string;
    externalRef: string;
    provider: string;
  }): Promise<AccountErasureHookResult> => {
    const response = await adapter.fetch(
      new Request("https://erasure-adapter.internal/v1/erase", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload),
      }),
    );
    if (response.status !== 200) return false;
    const body = (await response.json().catch(() => null)) as {
      erased?: unknown;
      table?: unknown;
      id?: unknown;
      receiptId?: unknown;
    } | null;
    if (!body || body.erased !== true || body.table !== payload.table || body.id !== payload.id)
      return false;
    return {
      erased: true,
      receiptId: typeof body.receiptId === "string" ? body.receiptId : null,
    };
  };
  hooks.eraseNewsletter = (ref) =>
    invoke({
      domain: "newsletter",
      table: "newsletter_preferences",
      id: ref.id,
      externalRef: ref.externalId,
      provider: "newsletter_crm",
    });
  hooks.eraseCommerce = (ref) =>
    invoke({
      domain: "commerce",
      table: ref.table,
      id: ref.id,
      externalRef: ref.externalRef ?? "",
      provider: ref.provider ?? "commerce",
    });
  return hooks;
}

const COMMERCE_EXTERNAL_COLS: Record<string, readonly string[]> = {
  shop_orders: ["stripe_session_id", "stripe_intent_id", "stripe_charge_id"],
  billing_orders: ["stripe_session_id", "stripe_invoice_id", "stripe_payment_intent_id"],
  academy_d1_checkouts: ["stripe_session_id", "stripe_intent_id"],
  creator_subscriptions: [
    "stripe_checkout_session_id",
    "stripe_subscription_id",
    "stripe_customer_id",
    "latest_invoice_id",
  ],
  merchandise_orders: ["checkout_json", "settlement_json", "native_json"],
};

function extractCommerceExternalRef(
  table: string,
  row: Record<string, unknown>,
): { provider: string; externalRef: string } | null {
  if (table === "merchandise_orders") {
    for (const field of ["checkout_json", "settlement_json", "native_json"]) {
      const raw = row[field];
      if (typeof raw !== "string" || !raw.trim() || raw === "{}") continue;
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown> | null;
        if (!parsed || typeof parsed !== "object") continue;
        for (const key of [
          "stripeSessionId",
          "stripePaymentIntentId",
          "stripeCustomerId",
          "providerSessionId",
          "externalId",
          "checkoutSessionId",
        ]) {
          const v = parsed[key];
          if (typeof v === "string" && v.trim()) {
            return { provider: "commerce", externalRef: v.trim().slice(0, 200) };
          }
        }
      } catch {
        /* Ignore malformed JSON and rely on explicit link table if present. */
      }
    }
    return null;
  }
  const cols = COMMERCE_EXTERNAL_COLS[table] ?? [];
  for (const col of cols) {
    const val = row[col];
    if (typeof val === "string" && val.trim()) {
      const provider =
        typeof row.provider === "string" && row.provider.trim() ? row.provider.trim() : "stripe";
      return { provider, externalRef: val.trim().slice(0, 200) };
    }
  }
  return null;
}

type StoredLinkRow = {
  table_name: string;
  record_id: string;
  link_status: ExternalProviderLinkStatus;
  erasure_receipt_id: string | null;
  provider: string;
  external_ref: string;
};

async function upsertExternalLink(
  db: D1Database,
  link: {
    tableName: string;
    recordId: string;
    accountUserId: string;
    provider: string;
    externalRef: string;
    linkStatus: ExternalProviderLinkStatus;
    erasureReceiptId?: string | null;
    erasedAt?: string | null;
  },
) {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO account_external_erasure_links
        (table_name,record_id,account_user_id,provider,external_ref,link_status,erasure_receipt_id,erased_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)
       ON CONFLICT(table_name,record_id) DO UPDATE SET
        link_status=excluded.link_status,
        provider=CASE WHEN excluded.provider<>'' THEN excluded.provider ELSE account_external_erasure_links.provider END,
        external_ref=CASE WHEN excluded.external_ref<>'' THEN excluded.external_ref ELSE account_external_erasure_links.external_ref END,
        erasure_receipt_id=COALESCE(excluded.erasure_receipt_id, account_external_erasure_links.erasure_receipt_id),
        erased_at=COALESCE(excluded.erased_at, account_external_erasure_links.erased_at),
        updated_at=excluded.updated_at`,
    )
    .bind(
      link.tableName,
      link.recordId,
      link.accountUserId,
      link.provider,
      link.externalRef,
      link.linkStatus,
      link.erasureReceiptId ?? null,
      link.erasedAt ?? null,
      now,
    )
    .run();
}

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
  const subject = `trigger:user_deleted_${await sha256Hex(user.accountUserId)}`,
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

  const hasLinkTable = tables.has("account_external_erasure_links");
  const loadLink = async (tableName: string, recordId: string): Promise<StoredLinkRow | null> => {
    if (!hasLinkTable) return null;
    return db
      .prepare(
        "SELECT table_name,record_id,link_status,erasure_receipt_id,provider,external_ref FROM account_external_erasure_links WHERE table_name=? AND record_id=?",
      )
      .bind(tableName, recordId)
      .first<StoredLinkRow>();
  };

  if (tables.has("newsletter_preferences")) {
    const nlCols = new Set(
      (
        await db.prepare("PRAGMA table_info(newsletter_preferences)").all<{ name: string }>()
      ).results.map((c) => c.name),
    );
    const hasLinkStatusCol = nlCols.has("provider_link_status");
    const rows = await db
      .prepare(
        `SELECT id,external_id externalId,status${hasLinkStatusCol ? ",provider_link_status providerLinkStatus" : ""} FROM newsletter_preferences WHERE account_user_id=?`,
      )
      .bind(user.accountUserId)
      .all<{
        id: string;
        externalId: string;
        status: string;
        providerLinkStatus?: ExternalProviderLinkStatus;
      }>();
    for (const row of rows.results) {
      const existingLink = await loadLink("newsletter_preferences", row.id);
      const effectiveStatus: ExternalProviderLinkStatus =
        existingLink?.link_status === "erased"
          ? "erased"
          : existingLink?.link_status === "linked" || existingLink?.link_status === "pending_review"
            ? existingLink.link_status
            : (row.providerLinkStatus ?? (row.status === "unsubscribed" ? "local_only" : "linked"));

      if (effectiveStatus === "local_only" || effectiveStatus === "erased") {
        await db.batch([
          db
            .prepare("DELETE FROM newsletter_preference_receipts WHERE preference_id=?")
            .bind(row.id),
          db
            .prepare("DELETE FROM newsletter_preferences WHERE id=? AND account_user_id=?")
            .bind(row.id, user.accountUserId),
        ]);
        continue;
      }

      const hookResult = hooks.eraseNewsletter
        ? parseHookResult(
            await hooks.eraseNewsletter({
              id: row.id,
              externalId: row.externalId,
              linkStatus: effectiveStatus,
            }),
          )
        : { erased: false, receiptId: null };
      if (!hookResult.erased) {
        if (hasLinkTable) {
          await upsertExternalLink(db, {
            tableName: "newsletter_preferences",
            recordId: row.id,
            accountUserId: user.accountUserId,
            provider: "newsletter_crm",
            externalRef: row.externalId,
            linkStatus: effectiveStatus,
          });
        }
        pending.push("newsletter_preferences:external_erasure");
        continue;
      }
      const erasedAt = new Date().toISOString();
      if (hasLinkTable) {
        await upsertExternalLink(db, {
          tableName: "newsletter_preferences",
          recordId: row.id,
          accountUserId: user.accountUserId,
          provider: "newsletter_crm",
          externalRef: row.externalId,
          linkStatus: "erased",
          erasureReceiptId: hookResult.receiptId ?? `ack:newsletter_preferences:${row.id}`,
          erasedAt,
        });
      }
      await db.batch([
        db.prepare("DELETE FROM newsletter_preference_receipts WHERE preference_id=?").bind(row.id),
        db
          .prepare("DELETE FROM newsletter_preferences WHERE id=? AND account_user_id=?")
          .bind(row.id, user.accountUserId),
      ]);
    }
  }

  // Provider-linked commerce needs its owning service's explicit acknowledgement. Local-only
  // rows without any external provider link never block purge; erased links persist receipts.
  for (const table of [
    "shop_orders",
    "billing_orders",
    "academy_d1_checkouts",
    "merchandise_orders",
    "creator_subscriptions",
  ]) {
    if (!tables.has(table)) continue;
    const present = new Set(
      (await db.prepare(`PRAGMA table_info("${table}")`).all<{ name: string }>()).results.map(
        (c) => c.name,
      ),
    );
    const selectCols = [
      "id",
      ...(present.has("provider") ? ["provider"] : []),
      ...(COMMERCE_EXTERNAL_COLS[table] ?? []).filter((c) => present.has(c)),
    ];
    const rows = await db
      .prepare(
        `SELECT ${selectCols.map((c) => `"${c}"`).join(",")} FROM "${table}" WHERE account_user_id IN (?,?)`,
      )
      .bind(user.accountUserId, subject)
      .all<Record<string, unknown>>();
    for (const row of rows.results) {
      const id = String(row.id);
      const existingLink = await loadLink(table, id);
      if (existingLink?.link_status === "erased") continue;
      const detected = extractCommerceExternalRef(table, row);
      const effectiveStatus: ExternalProviderLinkStatus =
        existingLink?.link_status === "linked" || existingLink?.link_status === "pending_review"
          ? existingLink.link_status
          : detected
            ? "linked"
            : "local_only";

      if (effectiveStatus === "local_only") continue;

      const provider = detected?.provider ?? existingLink?.provider ?? "commerce";
      const externalRef = detected?.externalRef ?? existingLink?.external_ref ?? "";
      const hookResult = hooks.eraseCommerce
        ? parseHookResult(
            await hooks.eraseCommerce({
              table,
              id,
              provider,
              externalRef,
              linkStatus: effectiveStatus,
            }),
          )
        : { erased: false, receiptId: null };
      if (!hookResult.erased) {
        if (hasLinkTable) {
          await upsertExternalLink(db, {
            tableName: table,
            recordId: id,
            accountUserId: user.accountUserId,
            provider,
            externalRef,
            linkStatus: effectiveStatus,
          });
        }
        pending.push(`${table}:external_erasure`);
        continue;
      }
      if (hasLinkTable) {
        await upsertExternalLink(db, {
          tableName: table,
          recordId: id,
          accountUserId: user.accountUserId,
          provider,
          externalRef,
          linkStatus: "erased",
          erasureReceiptId: hookResult.receiptId ?? `ack:${table}:${id}`,
          erasedAt: new Date().toISOString(),
        });
      }
    }
  }
  return [...new Set(pending)];
}

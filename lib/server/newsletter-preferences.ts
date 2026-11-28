import { logError } from "./log";
import { getD1 } from "../../db";
import type { CustomerUser } from "../auth/customer";
import {
  NEWSLETTER_CONSENT_VERSION,
  NEWSLETTER_SOURCE,
  normalizeNewsletterEmail,
} from "../domain/newsletter-preferences";
import { sha256Hex } from "./crypto";

export class NewsletterPreferenceError extends Error {
  constructor(
    readonly code:
      | "AUTHENTICATION_REQUIRED"
      | "INVALID_REQUEST"
      | "CONSENT_REQUIRED"
      | "PREFERENCE_SCOPE_CHANGED"
      | "PREFERENCE_VERSION_CHANGED"
      | "IDEMPOTENCY_CONFLICT"
      | "SAVE_FAILED",
    readonly status: number,
  ) {
    super(code);
  }
}

type PreferenceResult = {
  preferenceId: string;
  externalId: string;
  status: "subscribed" | "unsubscribed";
  version: number;
};
type Database = Pick<D1Database, "prepare" | "batch">;
const allowedKeys = ["consentConfirmed", "subscribed", "preferenceScope", "expectedVersion"];

function verifiedEmail(principal: CustomerUser | null) {
  const email = normalizeNewsletterEmail(principal?.email);
  if (
    !principal ||
    principal.provider !== "clerk" ||
    !/^clerk:user_[A-Za-z0-9]+$/.test(principal.accountUserId) ||
    principal.accountUserId.length > 200 ||
    !email
  )
    throw new NewsletterPreferenceError("AUTHENTICATION_REQUIRED", 401);
  return email;
}

export async function getNewsletterPreference(
  principal: CustomerUser | null,
  database: Database = getD1().withSession("first-primary"),
) {
  const email = verifiedEmail(principal);
  const preferenceScope = await sha256Hex(
    JSON.stringify(["org_tngo", "newsletter-preferences-v1", principal!.accountUserId, email]),
  );
  const preference = await database
    .prepare(
      `SELECT status,version,updated_at AS updatedAt FROM newsletter_preferences WHERE organization_id='org_tngo' AND email=?`,
    )
    .bind(email)
    .first<{ status: string; version: number; updatedAt: string }>();
  return {
    preferenceScope,
    email,
    subscribed: preference?.status === "subscribed",
    version: preference?.version ?? 0,
    updatedAt: preference?.updatedAt ?? null,
  };
}

/** A verified account may change only its own verified primary email's consent. */
export async function saveNewsletterPreference(
  body: unknown,
  idempotencyKey: string | null,
  principal: CustomerUser | null,
  database: Database = getD1().withSession("first-primary"),
) {
  const email = verifiedEmail(principal);
  if (!principal) throw new NewsletterPreferenceError("AUTHENTICATION_REQUIRED", 401);
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowedKeys.includes(key))
  )
    throw new NewsletterPreferenceError("INVALID_REQUEST", 400);
  const input = body as Record<string, unknown>;
  if (
    typeof input.subscribed !== "boolean" ||
    typeof input.consentConfirmed !== "boolean" ||
    typeof input.preferenceScope !== "string" ||
    !/^[a-f0-9]{64}$/.test(input.preferenceScope) ||
    !Number.isSafeInteger(input.expectedVersion) ||
    Number(input.expectedVersion) < 0 ||
    !idempotencyKey ||
    !/^[A-Za-z0-9][A-Za-z0-9_.:-]{15,127}$/.test(idempotencyKey)
  )
    throw new NewsletterPreferenceError("INVALID_REQUEST", 400);
  const preferenceScope = await sha256Hex(
    JSON.stringify(["org_tngo", "newsletter-preferences-v1", principal.accountUserId, email]),
  );
  if (input.preferenceScope !== preferenceScope)
    throw new NewsletterPreferenceError("PREFERENCE_SCOPE_CHANGED", 409);
  if (input.subscribed && input.consentConfirmed !== true)
    throw new NewsletterPreferenceError("CONSENT_REQUIRED", 400);

  const status = input.subscribed ? "subscribed" : "unsubscribed";
  const requestSha256 = await sha256Hex(
    JSON.stringify({
      preferenceScope,
      expectedVersion: input.expectedVersion,
      email,
      status,
      consentConfirmed: input.consentConfirmed,
    }),
  );
  const requestKeySha256 = await sha256Hex(idempotencyKey);
  const receiptId = `newsletter_receipt_${await sha256Hex(`org_tngo|${principal.accountUserId}|${requestKeySha256}`)}`;
  const identityHash = (await sha256Hex(`org_tngo|${email}`)).slice(0, 32);
  const externalId = `tngo_newsletter_${identityHash}`;
  const preferenceId = `newsletter_${identityHash}`;
  const receipt = async () => {
    const recorded = await database
      .prepare(
        `SELECT request_sha256 AS requestSha256,result_json AS resultJson FROM newsletter_preference_receipts
      WHERE id=? AND organization_id='org_tngo' AND account_user_id=? AND request_key_sha256=?`,
      )
      .bind(receiptId, principal.accountUserId, requestKeySha256)
      .first<{ requestSha256: string; resultJson: string }>();
    if (!recorded) return null;
    if (recorded.requestSha256 !== requestSha256)
      throw new NewsletterPreferenceError("IDEMPOTENCY_CONFLICT", 409);
    return { ...(JSON.parse(recorded.resultJson) as PreferenceResult), replayed: true };
  };
  // A retry of earlier consent must not undo a later unsubscribe.
  const replay = await receipt();
  if (replay) return replay;

  const previous = await database
    .prepare(`SELECT version FROM newsletter_preferences WHERE id=? AND organization_id='org_tngo'`)
    .bind(preferenceId)
    .first<{ version: number }>();
  if ((previous?.version ?? 0) !== input.expectedVersion) {
    // Another exact request may commit after our first receipt read but before
    // this snapshot. Its immutable result still takes precedence over staleness.
    const concurrent = await receipt();
    if (concurrent) return concurrent;
    throw new NewsletterPreferenceError("PREFERENCE_VERSION_CHANGED", 409);
  }
  const now = new Date().toISOString();
  const version = previous ? previous.version + 1 : 1;
  const result: PreferenceResult = { preferenceId, externalId, status, version };
  const resultJson = JSON.stringify(result);
  const eventId = `outbox_newsletter_${(await sha256Hex(`${externalId}|${version}`)).slice(0, 32)}`;
  const auditId = `audit_newsletter_${(await sha256Hex(`${externalId}|${version}`)).slice(0, 32)}`;
  const payload = JSON.stringify({ id: preferenceId, version });
  try {
    const statements = previous
      ? [
          database
            .prepare(
              `UPDATE newsletter_preferences SET status=?,version=?,source=?,consent_text_version=?,request_sha256=?,updated_at=?
        WHERE id=? AND organization_id='org_tngo' AND version=?`,
            )
            .bind(
              status,
              version,
              NEWSLETTER_SOURCE,
              NEWSLETTER_CONSENT_VERSION,
              requestSha256,
              now,
              preferenceId,
              previous.version,
            ),
        ]
      : [
          database
            .prepare(
              `INSERT INTO newsletter_preferences
        (id,organization_id,email,external_id,status,version,source,consent_text_version,request_sha256,created_at,updated_at)
        VALUES (?,'org_tngo',?,?,?,?,?,?,?,?,?)`,
            )
            .bind(
              preferenceId,
              email,
              externalId,
              status,
              version,
              NEWSLETTER_SOURCE,
              NEWSLETTER_CONSENT_VERSION,
              requestSha256,
              now,
              now,
            ),
        ];
    statements.push(
      database
        .prepare(
          `INSERT INTO audit_events (id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
        SELECT ?,'org_tngo',?,'newsletter.preference.recorded','newsletter_preference',?,?,?,?
        WHERE EXISTS (SELECT 1 FROM newsletter_preferences WHERE id=? AND version=? AND request_sha256=?)`,
        )
        .bind(
          auditId,
          email,
          preferenceId,
          idempotencyKey,
          JSON.stringify({ version, status, consentTextVersion: NEWSLETTER_CONSENT_VERSION }),
          now,
          preferenceId,
          version,
          requestSha256,
        ),
      database
        .prepare(
          `INSERT INTO outbox_events (id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
        SELECT ?,'org_tngo','tngo.newsletter.preference.export','newsletter_preference',?,?,?,?
        WHERE EXISTS (SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo')`,
        )
        .bind(eventId, preferenceId, payload, now, now, auditId),
      database
        .prepare(
          `INSERT INTO newsletter_preference_receipts
        (id,organization_id,account_user_id,request_key_sha256,request_sha256,preference_id,result_json,created_at)
        SELECT ?,'org_tngo',?,?,?,?,?,?
        WHERE EXISTS (SELECT 1 FROM outbox_events WHERE id=? AND payload_json=?)`,
        )
        .bind(
          receiptId,
          principal.accountUserId,
          requestKeySha256,
          requestSha256,
          preferenceId,
          resultJson,
          now,
          eventId,
          payload,
        ),
      database
        .prepare(
          `SELECT CASE WHEN EXISTS (SELECT 1 FROM newsletter_preferences WHERE id=? AND version=? AND request_sha256=?)
        AND EXISTS (SELECT 1 FROM outbox_events WHERE id=? AND payload_json=?)
        AND EXISTS (SELECT 1 FROM newsletter_preference_receipts WHERE id=? AND request_sha256=? AND result_json=?)
        THEN 1 ELSE json('') END AS complete`,
        )
        .bind(
          preferenceId,
          version,
          requestSha256,
          eventId,
          payload,
          receiptId,
          requestSha256,
          resultJson,
        ),
    );
    const results = await database.batch(statements);
    if (!results.every((item) => item.success)) throw new Error("batch failed");
    return { ...result, replayed: false };
  } catch (error) {
    // Reconcile a concurrent exact retry or a committed-but-lost response.
    const concurrent = await receipt();
    if (concurrent) return concurrent;
    const latest = await database
      .prepare(
        `SELECT version FROM newsletter_preferences WHERE id=? AND organization_id='org_tngo'`,
      )
      .bind(preferenceId)
      .first<{ version: number }>();
    if ((latest?.version ?? 0) !== input.expectedVersion) {
      const committed = await receipt();
      if (committed) return committed;
      throw new NewsletterPreferenceError("PREFERENCE_VERSION_CHANGED", 409);
    }
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.newsletter.save", error, { status: 503 });
    }
    throw new NewsletterPreferenceError("SAVE_FAILED", 503);
  }
}

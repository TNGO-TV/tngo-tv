import { getD1 } from "../../db";
import { NEWSLETTER_CONSENT_VERSION, NEWSLETTER_SOURCE, normalizeNewsletterEmail } from "../domain/newsletter-preferences";
import { sha256Hex } from "./crypto";

export class NewsletterPreferenceError extends Error {
  constructor(readonly code: "INVALID_REQUEST" | "CONSENT_REQUIRED" | "IDEMPOTENCY_CONFLICT" | "SAVE_FAILED", readonly status: number) { super(code); }
}

const allowedKeys = ["consentConfirmed", "email", "subscribed"];

export async function saveNewsletterPreference(body: unknown, idempotencyKey: string | null, database = getD1().withSession("first-primary")) {
  if (!body || typeof body !== "object" || Array.isArray(body)
    || Object.keys(body).some(key => !allowedKeys.includes(key))) throw new NewsletterPreferenceError("INVALID_REQUEST", 400);
  const input = body as Record<string, unknown>;
  const email = normalizeNewsletterEmail(input.email);
  if (!email || typeof input.subscribed !== "boolean" || typeof input.consentConfirmed !== "boolean"
    || !idempotencyKey || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{15,127}$/.test(idempotencyKey)) throw new NewsletterPreferenceError("INVALID_REQUEST", 400);
  if (input.subscribed && input.consentConfirmed !== true) throw new NewsletterPreferenceError("CONSENT_REQUIRED", 400);

  const status = input.subscribed ? "subscribed" : "unsubscribed";
  const requestSha256 = await sha256Hex(JSON.stringify({ email, status, consentConfirmed: input.consentConfirmed, idempotencyKey }));
  const externalId = `tngo_newsletter_${(await sha256Hex(`org_tngo|${email}`)).slice(0, 32)}`;
  const preferenceId = `newsletter_${(await sha256Hex(`org_tngo|${email}`)).slice(0, 32)}`;
  const replay = await database.prepare(`SELECT status,version,request_sha256 AS requestSha256 FROM newsletter_preferences
    WHERE organization_id='org_tngo' AND email=?`).bind(email).first<{ status: string; version: number; requestSha256: string }>();
  if (replay?.requestSha256 === requestSha256) return { preferenceId, externalId, status, version: replay.version, replayed: true };

  const now = new Date().toISOString();
  const version = replay ? replay.version + 1 : 1;
  const eventId = `outbox_newsletter_${(await sha256Hex(`${externalId}|${version}`)).slice(0, 32)}`;
  const auditId = `audit_newsletter_${(await sha256Hex(`${externalId}|${version}`)).slice(0, 32)}`;
  const payload = JSON.stringify({ id: preferenceId, version });
  try {
    const statements = replay ? [
      database.prepare(`UPDATE newsletter_preferences SET status=?,version=?,source=?,consent_text_version=?,request_sha256=?,updated_at=?
        WHERE id=? AND organization_id='org_tngo' AND version=?`).bind(status, version, NEWSLETTER_SOURCE, NEWSLETTER_CONSENT_VERSION, requestSha256, now, preferenceId, replay.version),
    ] : [
      database.prepare(`INSERT INTO newsletter_preferences
        (id,organization_id,email,external_id,status,version,source,consent_text_version,request_sha256,created_at,updated_at)
        VALUES (?,'org_tngo',?,?,?,?,?,?,?,?,?)`).bind(preferenceId, email, externalId, status, version, NEWSLETTER_SOURCE, NEWSLETTER_CONSENT_VERSION, requestSha256, now, now),
    ];
    statements.push(
      database.prepare(`INSERT INTO audit_events (id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
        SELECT ?,'org_tngo',?,'newsletter.preference.recorded','newsletter_preference',?,?,?,?
        WHERE EXISTS (SELECT 1 FROM newsletter_preferences WHERE id=? AND version=? AND request_sha256=?)`)
        .bind(auditId, email, preferenceId, idempotencyKey, JSON.stringify({ version, status, consentTextVersion: NEWSLETTER_CONSENT_VERSION }), now, preferenceId, version, requestSha256),
      database.prepare(`INSERT INTO outbox_events (id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
        SELECT ?,'org_tngo','tngo.newsletter.preference.export','newsletter_preference',?,?,?,?
        WHERE EXISTS (SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo')`)
        .bind(eventId, preferenceId, payload, now, now, auditId),
      database.prepare(`SELECT CASE WHEN EXISTS (SELECT 1 FROM newsletter_preferences WHERE id=? AND version=? AND request_sha256=?)
        AND EXISTS (SELECT 1 FROM outbox_events WHERE id=? AND payload_json=?) THEN 1 ELSE json('') END AS complete`)
        .bind(preferenceId, version, requestSha256, eventId, payload),
    );
    const results = await database.batch(statements);
    if (!results.every(result => result.success)) throw new Error("batch failed");
  } catch { throw new NewsletterPreferenceError("SAVE_FAILED", 503); }
  return { preferenceId, externalId, status, version, replayed: false };
}

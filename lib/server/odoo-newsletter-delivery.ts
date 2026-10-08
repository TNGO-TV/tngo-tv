import { sha256Hex } from "./crypto";

type Database = Pick<D1Database, "prepare" | "batch">;
type EventRow = { id: string; aggregateId: string; payloadJson: string; processedAt: string | null };
const ORG = "org_tngo";
const TOPIC = "tngo.newsletter.preference.export";
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
const identity = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);

export class OdooNewsletterDeliveryError extends Error {
  constructor(readonly code: "INVALID_REQUEST" | "EVENT_UNAVAILABLE" | "SOURCE_UNAVAILABLE" | "ACK_CONFLICT" | "DELIVERY_UNAVAILABLE", readonly status = 409) { super(code); }
}

function metadata(row: EventRow) {
  let payload: unknown;
  try { payload = JSON.parse(row.payloadJson); } catch { throw new OdooNewsletterDeliveryError("EVENT_UNAVAILABLE"); }
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || Object.keys(payload).sort().join(",") !== "id,version") throw new OdooNewsletterDeliveryError("EVENT_UNAVAILABLE");
  const value = payload as { id?: unknown; version?: unknown };
  if (!identity(row.id) || value.id !== row.aggregateId || !positive(value.version)) throw new OdooNewsletterDeliveryError("EVENT_UNAVAILABLE");
  return { id: row.id, preferenceId: row.aggregateId, version: value.version };
}

async function row(db: Database, eventId: string) {
  return db.prepare(`SELECT id,aggregate_id AS aggregateId,payload_json AS payloadJson,processed_at AS processedAt FROM outbox_events
    WHERE organization_id=? AND topic=? AND aggregate_type='newsletter_preference' AND id=? AND available_at<=? LIMIT 1`)
    .bind(ORG, TOPIC, eventId, new Date().toISOString()).first<EventRow>();
}

async function source(db: Database, event: { preferenceId: string; version: number }) {
  const preference = await db.prepare(`SELECT id,external_id AS externalId,email,status,version,source,consent_text_version AS consentTextVersion,updated_at AS updatedAt
    FROM newsletter_preferences WHERE id=? AND organization_id=? AND version=? LIMIT 1`)
    .bind(event.preferenceId, ORG, event.version).first<Record<string, unknown>>();
  if (!preference) throw new OdooNewsletterDeliveryError("SOURCE_UNAVAILABLE");
  return { preference, sourceSha256: await sha256Hex(JSON.stringify(preference)) };
}

export async function nextOdooNewsletterPreferences(db: Database) {
  const rows = await db.prepare(`SELECT event.id,event.aggregate_id AS aggregateId,event.payload_json AS payloadJson,event.processed_at AS processedAt
    FROM outbox_events event JOIN newsletter_preferences preference ON preference.id=event.aggregate_id AND preference.organization_id=event.organization_id
    WHERE event.organization_id=? AND event.topic=? AND event.aggregate_type='newsletter_preference' AND event.processed_at IS NULL
      AND event.available_at<=? AND json_valid(event.payload_json) AND json_extract(event.payload_json,'$.id')=preference.id
      AND json_extract(event.payload_json,'$.version')=preference.version
    ORDER BY event.created_at,event.id LIMIT 20`).bind(ORG, TOPIC, new Date().toISOString()).all<EventRow>();
  return { events: rows.results.map(metadata) };
}

export async function readOdooNewsletterPreference(db: Database, eventId: string, expectedVersion: number) {
  if (!identity(eventId) || !positive(expectedVersion)) throw new OdooNewsletterDeliveryError("INVALID_REQUEST", 400);
  const eventRow = await row(db, eventId);
  if (!eventRow || eventRow.processedAt) throw new OdooNewsletterDeliveryError("EVENT_UNAVAILABLE");
  const event = metadata(eventRow);
  if (event.version !== expectedVersion) throw new OdooNewsletterDeliveryError("SOURCE_UNAVAILABLE");
  return { companyId: 1, organizationId: ORG, event, ...await source(db, event) };
}

export async function acknowledgeOdooNewsletterPreference(db: Database, input: { eventId: string; expectedVersion: number; sourceSha256: string; contactId: number; mailingContactId: number }) {
  if (!identity(input.eventId) || !positive(input.expectedVersion) || !positive(input.contactId) || !positive(input.mailingContactId) || !/^[a-f0-9]{64}$/.test(input.sourceSha256)) throw new OdooNewsletterDeliveryError("INVALID_REQUEST", 400);
  const eventRow = await row(db, input.eventId);
  if (!eventRow) throw new OdooNewsletterDeliveryError("EVENT_UNAVAILABLE");
  const event = metadata(eventRow);
  if (event.version !== input.expectedVersion) throw new OdooNewsletterDeliveryError("ACK_CONFLICT");
  const payloadJson = JSON.stringify({ eventId: event.id, preferenceVersion: event.version, sourceSha256: input.sourceSha256, contactId: input.contactId, mailingContactId: input.mailingContactId });
  const auditId = `audit_odoo_${await sha256Hex(event.id)}`;
  const prior = await db.prepare(`SELECT payload_json AS payloadJson FROM audit_events WHERE id=? AND organization_id=?`).bind(auditId, ORG).first<{ payloadJson: string }>();
  if (eventRow.processedAt || prior) {
    const completed = eventRow.processedAt ? eventRow : await row(db, input.eventId);
    if (!completed?.processedAt || metadata(completed).version !== input.expectedVersion || prior?.payloadJson !== payloadJson) throw new OdooNewsletterDeliveryError("ACK_CONFLICT");
    return { acknowledged: true, replayed: true };
  }
  const now = new Date().toISOString();
  try {
    const current = await source(db, event);
    if (current.sourceSha256 !== input.sourceSha256) throw new OdooNewsletterDeliveryError("ACK_CONFLICT");
    const results = await db.batch([
      db.prepare(`INSERT INTO audit_events (id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
        SELECT ?,?,'odoo-bridge@system.tngo.tv','odoo.newsletter.reconciled','newsletter_preference',?,?,?,?
        WHERE EXISTS (SELECT 1 FROM newsletter_preferences WHERE id=? AND organization_id='org_tngo' AND version=?)`)
        .bind(auditId, ORG, event.preferenceId, `odoo:${event.id}`, payloadJson, now, event.preferenceId, event.version),
      db.prepare(`UPDATE outbox_events SET processed_at=? WHERE id=? AND organization_id=? AND processed_at IS NULL
        AND EXISTS (SELECT 1 FROM audit_events WHERE id=? AND payload_json=?)`).bind(now, event.id, ORG, auditId, payloadJson),
      db.prepare(`SELECT CASE WHEN EXISTS (SELECT 1 FROM outbox_events
        WHERE id=? AND organization_id=? AND topic=? AND aggregate_type='newsletter_preference'
          AND aggregate_id=? AND processed_at IS NOT NULL AND payload_json=?)
        AND EXISTS (SELECT 1 FROM audit_events WHERE id=? AND organization_id=?
          AND action='odoo.newsletter.reconciled' AND entity_type='newsletter_preference' AND entity_id=? AND payload_json=?)
        THEN 1 ELSE json('') END AS complete`)
        .bind(event.id, ORG, TOPIC, event.preferenceId, eventRow.payloadJson, auditId, ORG, event.preferenceId, payloadJson),
    ]);
    if (!results.every(result => result.success)) throw new Error("batch failed");
  } catch (reason) {
    // Concurrent exact acknowledgements and lost committed responses reconcile
    // against the durable audit receipt without acknowledging a changed payload.
    const completed = await row(db, input.eventId);
    const recorded = await db.prepare(`SELECT payload_json AS payloadJson FROM audit_events WHERE id=? AND organization_id=?`)
      .bind(auditId, ORG).first<{ payloadJson: string }>();
    if (completed?.processedAt) {
      if (metadata(completed).version !== input.expectedVersion || recorded?.payloadJson !== payloadJson) throw new OdooNewsletterDeliveryError("ACK_CONFLICT");
      return { acknowledged: true, replayed: true };
    }
    if (reason instanceof OdooNewsletterDeliveryError) throw reason;
    throw new OdooNewsletterDeliveryError("DELIVERY_UNAVAILABLE", 503);
  }
  return { acknowledged: true, replayed: false };
}

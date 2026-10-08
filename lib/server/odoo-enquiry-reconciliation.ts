import { TNGO_ENQUIRY_ROUTES } from "../domain/tngo-enquiries";
import { createCommittedEnquirySource, type CommittedTngoEnquiry } from "./odoo-enquiry-source/index.js";
import { sha256Hex } from "./crypto";

type Database = Pick<D1Database, "prepare" | "batch">;
type Event = { id: string; enquiryId: string; version: number };
type Metadata = { requestId: string; previousEvent: Event; event: Event };
type Proof = Metadata & { schemaVersion: 1; previousSourceSha256: string; sourceSha256: string;
  previousFingerprint: string; currentFingerprint: string; routeId: string };
type EventRow = { id: string; enquiryId: string; payloadJson: string; processedAt: string | null };
type Outcome = "existing_lead" | "not_created";
export type ReconciliationReceipt = { requestId: string; expectedVersion: number; sourceSha256: string;
  previousSourceSha256: string; previousFingerprint: string; currentFingerprint: string; outcome: Outcome; leadId: number | null };
const ORG = "org_tngo", TOPIC = "tngo.enquiry.reconcile", EXPORT_TOPIC = "tngo.enquiry.export";
const REQUEST_ACTION = "odoo.enquiry.reconciliation_requested";
const digest = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const identity = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const exact = (value: unknown, keys: string[]) => object(value) && Object.keys(value).sort().join(",") === keys.sort().join(",");

export class OdooEnquiryReconciliationError extends Error {
  constructor(readonly code: "INVALID_REQUEST" | "RECONCILIATION_UNAVAILABLE" | "RECONCILIATION_CONFLICT" | "DELIVERY_UNAVAILABLE", readonly status = 409) { super(code); }
}
const unavailable = () => { throw new OdooEnquiryReconciliationError("RECONCILIATION_UNAVAILABLE"); };
const conflict = () => { throw new OdooEnquiryReconciliationError("RECONCILIATION_CONFLICT"); };

/** Keep the exporter's original ordered snapshot/hash distinct from the app source digest. */
export async function crmEnquiryFingerprint(enquiry: CommittedTngoEnquiry) {
  return sha256Hex(JSON.stringify(Object.fromEntries([
    ...["id", "organizationId", "publicReference", "channelId", "recipientLabel", "senderName", "replyEmail", "country", "subject", "message", "consentConfirmed", "createdAt", "status", "version"]
      .map(key => [key, enquiry[key as keyof CommittedTngoEnquiry]]),
    ["routing", { destination: "tngo", routeId: enquiry.routing.routeId, recordedAt: enquiry.routing.recordedAt }],
  ])));
}

async function fingerprints(enquiry: CommittedTngoEnquiry) {
  return { sourceSha256: await sha256Hex(JSON.stringify(enquiry)), fingerprint: await crmEnquiryFingerprint(enquiry) };
}
function source(db: Database, routes: readonly string[]) {
  const allowedRouteIds = TNGO_ENQUIRY_ROUTES.filter(route => routes.includes(route.id)).map(route => route.id);
  if (!allowedRouteIds.length) unavailable();
  const reader = createCommittedEnquirySource({ db, allowedRouteIds });
  async function checked<T>(read: () => Promise<T>) {
    try { return await read(); }
    catch (error) {
      if (error instanceof Error && "code" in error && error.code === "SOURCE_FAILED") throw new OdooEnquiryReconciliationError("DELIVERY_UNAVAILABLE", 503);
      return unavailable();
    }
  }
  return { get: (id: string) => checked(() => reader.get(id)), getHistorical: (id: string, version: number) => checked(() => reader.getHistorical(id, version)) };
}
async function eventRow(db: Database, id: string, topic: string) {
  return db.prepare(`SELECT id,aggregate_id AS enquiryId,payload_json AS payloadJson,processed_at AS processedAt
    FROM outbox_events WHERE organization_id=? AND topic=? AND aggregate_type='brand_enquiry' AND id=? AND available_at<=?`)
    .bind(ORG, topic, id, new Date().toISOString()).first<EventRow>();
}
function event(row: EventRow): Event {
  let body: unknown; try { body = JSON.parse(row.payloadJson); } catch { unavailable(); }
  if (JSON.stringify(body) !== row.payloadJson) unavailable();
  if (!exact(body, ["id", "version"]) || !object(body) || body.id !== row.enquiryId || !positive(body.version)
    || !identity(row.id) || !row.id.startsWith("outbox_tngo_enquiry_") || !identity(row.enquiryId) || !row.enquiryId.startsWith("brand_enquiry_")) unavailable();
  return { id: row.id, enquiryId: row.enquiryId, version: (body as { version: number }).version };
}
function validEvent(value: unknown): value is Event {
  return exact(value, ["id", "enquiryId", "version"]) && object(value) && identity(value.id) && value.id.startsWith("outbox_tngo_enquiry_")
    && identity(value.enquiryId) && value.enquiryId.startsWith("brand_enquiry_") && positive(value.version);
}
async function requestProof(db: Database, requestId: string): Promise<Proof> {
  if (!identity(requestId) || !requestId.startsWith("reconcile_tngo_enquiry_")) unavailable();
  const row = await db.prepare(`SELECT entity_id AS enquiryId,payload_json AS payloadJson FROM audit_events
    WHERE id=? AND organization_id=? AND action=? AND entity_type='brand_enquiry'`).bind(requestId, ORG, REQUEST_ACTION)
    .first<{ enquiryId: string; payloadJson: string }>();
  if (!row || row.payloadJson.length > 4096) unavailable();
  let value: unknown; try { value = JSON.parse(row!.payloadJson); } catch { unavailable(); }
  if (JSON.stringify(value) !== row!.payloadJson) unavailable();
  if (!exact(value, ["schemaVersion", "requestId", "previousEvent", "event", "previousSourceSha256", "sourceSha256", "previousFingerprint", "currentFingerprint", "routeId"])
    || !object(value) || value.schemaVersion !== 1 || value.requestId !== requestId || !validEvent(value.previousEvent) || !validEvent(value.event)
    || value.previousEvent.enquiryId !== row!.enquiryId || value.event.enquiryId !== row!.enquiryId || value.previousEvent.version >= value.event.version
    || !digest(value.previousSourceSha256) || !digest(value.sourceSha256) || !digest(value.previousFingerprint) || !digest(value.currentFingerprint)
    || !TNGO_ENQUIRY_ROUTES.some(route => route.id === value.routeId)) unavailable();
  return value as Proof;
}
const metadata = (proof: Proof): Metadata => ({ requestId: proof.requestId, previousEvent: proof.previousEvent, event: proof.event });

/** Sanitized owner-facing availability; no contact details or journal assumptions. */
export async function getOdooEnquiryReconciliationStatus(db: Database, enquiryId: string, allowedRouteIds: readonly string[] = []) {
  if (!identity(enquiryId)) throw new OdooEnquiryReconciliationError("INVALID_REQUEST", 400);
  if (!allowedRouteIds.length) return { available: false, reason: "routing_unavailable" };
  const current = await db.prepare(`SELECT version,status,consent_confirmed AS consent FROM brand_enquiries
    WHERE organization_id=? AND id=? AND channel_id='channel_tngo_originals'`).bind(ORG, enquiryId)
    .first<{ version: number; status: string; consent: number }>();
  if (!current || current.consent !== 1 || !["reviewed", "forwarded"].includes(current.status)) return { available: false, reason: "blocked" };
  const rows = await db.prepare(`SELECT id,aggregate_id AS enquiryId,payload_json AS payloadJson,processed_at AS processedAt
    FROM outbox_events WHERE organization_id=? AND topic=? AND aggregate_id=? AND aggregate_type='brand_enquiry'
    AND processed_at IS NULL ORDER BY created_at,id LIMIT 10`).bind(ORG, EXPORT_TOPIC, enquiryId).all<EventRow>();
  for (const row of rows.results) {
    try {
      const previous = event(row);
      if (previous.version >= current.version) continue;
      await source(db, allowedRouteIds).getHistorical(enquiryId, previous.version);
      return { available: true, reason: "ready_to_request", eventId: previous.id, expectedVersion: current.version };
    } catch (error) {
      if (error instanceof OdooEnquiryReconciliationError && error.status === 409) continue;
      throw error;
    }
  }
  return { available: false, reason: "no_reconcilable_event" };
}

// Every write uses the same exact source fields observed before its transaction.
// Hash columns alone are insufficient if content is altered without updating them.
async function sourceGuard(enquiry: CommittedTngoEnquiry) {
  const requestHash = await sha256Hex(JSON.stringify({ channelId: enquiry.channelId, routeId: enquiry.routing.routeId,
    name: enquiry.senderName, replyEmail: enquiry.replyEmail, country: enquiry.country, subject: enquiry.subject,
    message: enquiry.message, consentConfirmed: true }));
  const messageHash = await sha256Hex(enquiry.message);
  return {
    sql: `EXISTS(SELECT 1 FROM brand_enquiries e WHERE e.organization_id='org_tngo' AND e.id=? AND e.version=? AND e.status=?
      AND e.consent_confirmed=1 AND e.create_request_sha256=? AND e.message_sha256=? AND e.channel_id=? AND e.public_reference=?
      AND e.recipient_label=? AND e.sender_name=? AND e.reply_email=? AND e.country=? AND e.subject=? AND e.message=? AND e.created_at=?)`,
    values: [enquiry.id, enquiry.version, enquiry.status, requestHash, messageHash, enquiry.channelId, enquiry.publicReference,
      enquiry.recipientLabel, enquiry.senderName, enquiry.replyEmail, enquiry.country, enquiry.subject, enquiry.message, enquiry.createdAt],
    requestHash,
  };
}

function routingGuard(enquiry: CommittedTngoEnquiry, requestHash: string) {
  const proof = JSON.stringify({ schemaVersion: 1, destination: "tngo", enquiryId: enquiry.id, enquiryVersion: enquiry.version,
    routeId: enquiry.routing.routeId, consentConfirmed: true, recordedAt: enquiry.routing.recordedAt, channelId: enquiry.channelId,
    publicReference: enquiry.publicReference, sourceRequestSha256: requestHash });
  return { sql: `EXISTS(SELECT 1 FROM tngo_enquiry_routing r JOIN audit_events a ON a.id=r.audit_event_id AND a.organization_id=r.organization_id
    WHERE r.organization_id='org_tngo' AND r.enquiry_id=? AND r.enquiry_version=? AND r.schema_version=1 AND r.destination='tngo'
    AND r.route_id=? AND r.consent_confirmed=1 AND r.source_request_sha256=? AND r.recorded_at=?
    AND a.action='brand_enquiry.tngo_route_confirmed' AND a.entity_type='brand_enquiry' AND a.entity_id=r.enquiry_id
    AND a.created_at=r.recorded_at AND a.payload_json=?)`, values: [enquiry.id, enquiry.version, enquiry.routing.routeId, requestHash, enquiry.routing.recordedAt, proof] };
}

/** Owner-only caller; append current proof into a held reconciliation job, never an ordinary retry. */
export async function requestOdooEnquiryReconciliation(db: Database, input: { eventId: string; expectedVersion: number }, actor: string, allowedRouteIds: readonly string[] = []) {
  if (!exact(input, ["eventId", "expectedVersion"]) || !identity(input.eventId) || !positive(input.expectedVersion) || typeof actor !== "string" || !actor) {
    throw new OdooEnquiryReconciliationError("INVALID_REQUEST", 400);
  }
  const old = await eventRow(db, input.eventId, EXPORT_TOPIC);
  if (!old) unavailable();
  const previousEvent = event(old!);
  if (previousEvent.version >= input.expectedVersion) conflict();
  const requestId = `reconcile_tngo_enquiry_${await sha256Hex(`${input.eventId}:${input.expectedVersion}`)}`;
  const prior = await db.prepare("SELECT id FROM audit_events WHERE id=? AND organization_id=?").bind(requestId, ORG).first();
  if (prior) {
    const proof = await requestProof(db, requestId);
    await readOdooEnquiryReconciliation(db, requestId, input.expectedVersion, allowedRouteIds, true);
    return { request: metadata(proof), replayed: true };
  }
  if (old!.processedAt !== null) unavailable();
  const reader = source(db, allowedRouteIds);
  const previous = await reader.getHistorical(previousEvent.enquiryId, previousEvent.version);
  if (previous.channelId !== "channel_tngo_originals") unavailable();
  const row = await db.prepare(`SELECT status,version FROM brand_enquiries WHERE organization_id=? AND id=? AND consent_confirmed=1`)
    .bind(ORG, previous.id).first<{ status: CommittedTngoEnquiry["status"]; version: number }>();
  if (!row || row.version !== input.expectedVersion || !["reviewed", "forwarded"].includes(row.status)) conflict();
  const now = new Date().toISOString();
  if (Date.parse(now) < Date.parse(previous.routing.recordedAt)) unavailable();
  const current: CommittedTngoEnquiry = { ...previous, status: row!.status, version: row!.version,
    routing: { ...previous.routing, recordedAt: now } };
  const guard = await sourceGuard(current);
  const originalRouting = routingGuard(previous, guard.requestHash);
  const before = await fingerprints(previous), after = await fingerprints(current);
  const nextEvent: Event = { id: `outbox_tngo_enquiry_${await sha256Hex(`reconcile:${requestId}`)}`, enquiryId: previous.id, version: current.version };
  const proof: Proof = { schemaVersion: 1, requestId, previousEvent, event: nextEvent, previousSourceSha256: before.sourceSha256,
    sourceSha256: after.sourceSha256, previousFingerprint: before.fingerprint, currentFingerprint: after.fingerprint, routeId: current.routing.routeId };
  const proofJson = JSON.stringify(proof), routeAuditId = `audit_reconcile_route_${await sha256Hex(requestId)}`;
  const routingJson = JSON.stringify({ schemaVersion: 1, destination: "tngo", enquiryId: previous.id, enquiryVersion: current.version,
    routeId: current.routing.routeId, consentConfirmed: true, recordedAt: now, channelId: current.channelId,
    publicReference: current.publicReference, sourceRequestSha256: guard.requestHash });
  const payload = JSON.stringify({ id: previous.id, version: current.version });
  const oldGuard = `EXISTS(SELECT 1 FROM outbox_events WHERE id=? AND organization_id='org_tngo' AND topic='${EXPORT_TOPIC}' AND processed_at IS NULL AND payload_json=?)`;
  const requestExists = "EXISTS(SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo' AND action=? AND entity_id=? AND payload_json=?)";
  const requestValues = [requestId, REQUEST_ACTION, previous.id, proofJson];
  const results = await db.batch([
    db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
      SELECT ?,'org_tngo',?,?,'brand_enquiry',?,?,?,? WHERE ${guard.sql} AND ${oldGuard} AND ${originalRouting.sql}`)
      .bind(requestId, actor, REQUEST_ACTION, previous.id, requestId, proofJson, now, ...guard.values, old!.id, old!.payloadJson, ...originalRouting.values),
    db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
      SELECT ?,'org_tngo',?,'brand_enquiry.tngo_route_confirmed','brand_enquiry',?,?,?,? WHERE ${requestExists}`)
      .bind(routeAuditId, actor, previous.id, requestId, routingJson, now, ...requestValues),
    db.prepare(`INSERT INTO tngo_enquiry_routing(organization_id,enquiry_id,enquiry_version,schema_version,destination,route_id,consent_confirmed,recorded_at,source_request_sha256,audit_event_id)
      SELECT 'org_tngo',?, ?,1,'tngo',?,1,?,?,? WHERE ${requestExists}`)
      .bind(previous.id, current.version, current.routing.routeId, now, guard.requestHash, routeAuditId, ...requestValues),
    db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
      SELECT ?,'org_tngo',?,'brand_enquiry',?,?,?,? WHERE ${requestExists}`)
      .bind(nextEvent.id, TOPIC, previous.id, payload, now, now, ...requestValues),
    db.prepare(`SELECT CASE WHEN NOT ${requestExists} OR (
      EXISTS(SELECT 1 FROM audit_events WHERE id=? AND payload_json=?)
      AND EXISTS(SELECT 1 FROM tngo_enquiry_routing WHERE organization_id='org_tngo' AND enquiry_id=? AND enquiry_version=? AND audit_event_id=?)
      AND EXISTS(SELECT 1 FROM outbox_events WHERE id=? AND topic=? AND payload_json=?)
    ) THEN 1 ELSE json('') END AS complete`).bind(...requestValues, routeAuditId, routingJson, previous.id, current.version, routeAuditId, nextEvent.id, TOPIC, payload),
  ]);
  if (!results.every(result => result.success)) throw new OdooEnquiryReconciliationError("DELIVERY_UNAVAILABLE", 503);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1) conflict();
  return { request: metadata(proof), replayed: false };
}

export async function readOdooEnquiryReconciliation(db: Database, requestId: string, expectedVersion: number, allowedRouteIds: readonly string[] = [], allowCompleted = false) {
  if (!identity(requestId) || !positive(expectedVersion)) throw new OdooEnquiryReconciliationError("INVALID_REQUEST", 400);
  const proof = await requestProof(db, requestId);
  if (proof.event.version !== expectedVersion || !allowedRouteIds.includes(proof.routeId)) conflict();
  const row = await eventRow(db, proof.event.id, TOPIC);
  if (!row || (!allowCompleted && row.processedAt !== null) || JSON.stringify(event(row!)) !== JSON.stringify(proof.event)) unavailable();
  const old = await eventRow(db, proof.previousEvent.id, EXPORT_TOPIC);
  if (!old || (!allowCompleted && old.processedAt !== null) || JSON.stringify(event(old!)) !== JSON.stringify(proof.previousEvent)) unavailable();
  const reader = source(db, allowedRouteIds);
  const previous = await reader.getHistorical(proof.previousEvent.enquiryId, proof.previousEvent.version);
  const current = await reader.get(proof.event.enquiryId);
  if (!current || current.channelId !== "channel_tngo_originals" || current.version !== expectedVersion || current.routing.routeId !== proof.routeId) conflict();
  const before = await fingerprints(previous), after = await fingerprints(current!);
  if (before.sourceSha256 !== proof.previousSourceSha256 || after.sourceSha256 !== proof.sourceSha256
    || before.fingerprint !== proof.previousFingerprint || after.fingerprint !== proof.currentFingerprint) conflict();
  return { ...metadata(proof), previous: { enquiry: previous, sourceSha256: before.sourceSha256 }, current: { enquiry: current!, sourceSha256: after.sourceSha256 } };
}

export async function nextOdooEnquiryReconciliations(db: Database, allowedRouteIds: readonly string[] = []) {
  const rows = await db.prepare(`SELECT a.id AS requestId FROM audit_events a JOIN outbox_events event
    ON event.organization_id=a.organization_id AND event.aggregate_id=a.entity_id AND event.topic=?
    WHERE a.organization_id=? AND a.action=? AND event.processed_at IS NULL AND event.available_at<=?
    AND json_extract(CASE WHEN json_valid(a.payload_json) THEN a.payload_json ELSE '{}' END,'$.event.id')=event.id
    ORDER BY event.created_at,event.id LIMIT 100`).bind(TOPIC, ORG, REQUEST_ACTION, new Date().toISOString()).all<{ requestId: string }>();
  const requests: Metadata[] = [];
  for (const row of rows.results) {
    try {
      const proof = await requestProof(db, row.requestId);
      await readOdooEnquiryReconciliation(db, row.requestId, proof.event.version, allowedRouteIds);
      requests.push(metadata(proof));
      if (requests.length === 10) break;
    } catch (error) {
      if (error instanceof OdooEnquiryReconciliationError && error.status === 409) continue;
      throw error;
    }
  }
  return { requests };
}

/** Dedicated bridge only: outcome is backed by its single-writer durable journal and verified remote lookup. */
export async function acknowledgeOdooEnquiryReconciliation(db: Database, receipt: ReconciliationReceipt, allowedRouteIds: readonly string[] = []) {
  if (!exact(receipt, ["requestId", "expectedVersion", "sourceSha256", "previousSourceSha256", "previousFingerprint", "currentFingerprint", "outcome", "leadId"])
    || !identity(receipt.requestId) || !positive(receipt.expectedVersion) || !digest(receipt.sourceSha256) || !digest(receipt.previousSourceSha256)
    || !digest(receipt.previousFingerprint) || !digest(receipt.currentFingerprint)
    || (receipt.outcome === "existing_lead" ? !positive(receipt.leadId) : receipt.outcome !== "not_created" || receipt.leadId !== null)) {
    throw new OdooEnquiryReconciliationError("INVALID_REQUEST", 400);
  }
  const proof = await requestProof(db, receipt.requestId), receiptId = `audit_reconciled_${await sha256Hex(receipt.requestId)}`;
  const payload = JSON.stringify(receipt);
  const prior = await db.prepare("SELECT payload_json AS payloadJson FROM audit_events WHERE id=? AND organization_id=? AND action='odoo.enquiry.reconciled'")
    .bind(receiptId, ORG).first<{ payloadJson: string }>();
  if (prior) {
    if (prior.payloadJson !== payload) conflict();
    return { acknowledged: true, replayed: true, outcome: receipt.outcome };
  }
  const read = await readOdooEnquiryReconciliation(db, receipt.requestId, receipt.expectedVersion, allowedRouteIds);
  if (proof.previousSourceSha256 !== receipt.previousSourceSha256 || proof.sourceSha256 !== receipt.sourceSha256
    || proof.previousFingerprint !== receipt.previousFingerprint || proof.currentFingerprint !== receipt.currentFingerprint) conflict();
  const guard = await sourceGuard(read.current.enquiry), now = new Date().toISOString();
  const currentRouting = routingGuard(read.current.enquiry, guard.requestHash);
  const supersessionId = `audit_superseded_${await sha256Hex(receipt.requestId)}`;
  const retryId = `outbox_tngo_enquiry_${await sha256Hex(`retry:${receipt.requestId}`)}`;
  const supersession = JSON.stringify({ requestId: receipt.requestId, previousEvent: proof.previousEvent, event: proof.event, outcome: receipt.outcome });
  const retryPayload = JSON.stringify({ id: proof.event.enquiryId, version: proof.event.version });
  const receiptExists = "EXISTS(SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo' AND action='odoo.enquiry.reconciled' AND payload_json=?)";
  const supersessionExists = "EXISTS(SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo' AND action='odoo.enquiry.event_superseded' AND payload_json=?)";
  const results = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
      SELECT ?,'org_tngo','odoo-bridge@system.tngo.tv','odoo.enquiry.reconciled','brand_enquiry',?,?,?,? WHERE ${guard.sql}
      AND ${currentRouting.sql}
      AND EXISTS(SELECT 1 FROM outbox_events WHERE id=? AND organization_id='org_tngo' AND topic=? AND aggregate_type='brand_enquiry' AND aggregate_id=? AND payload_json=? AND processed_at IS NULL)
      AND EXISTS(SELECT 1 FROM outbox_events WHERE id=? AND organization_id='org_tngo' AND topic=? AND aggregate_type='brand_enquiry' AND aggregate_id=? AND payload_json=? AND processed_at IS NULL)`)
      .bind(receiptId, proof.event.enquiryId, receipt.requestId, payload, now, ...guard.values, ...currentRouting.values,
        proof.event.id, TOPIC, proof.event.enquiryId, retryPayload,
        proof.previousEvent.id, EXPORT_TOPIC, proof.previousEvent.enquiryId, JSON.stringify({ id: proof.previousEvent.enquiryId, version: proof.previousEvent.version })),
    db.prepare(`INSERT OR IGNORE INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
      SELECT ?,'org_tngo','odoo-bridge@system.tngo.tv','odoo.enquiry.event_superseded','brand_enquiry',?,?,?,? WHERE ${receiptExists}`)
      .bind(supersessionId, proof.event.enquiryId, receipt.requestId, supersession, now, receiptId, payload),
    db.prepare(`INSERT OR IGNORE INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
      SELECT ?,'org_tngo',?,'brand_enquiry',?,?,?,? WHERE ?='not_created' AND ${receiptExists} AND ${supersessionExists}`)
      .bind(retryId, EXPORT_TOPIC, proof.event.enquiryId, retryPayload, now, now, receipt.outcome, receiptId, payload, supersessionId, supersession),
    db.prepare(`UPDATE outbox_events SET processed_at=? WHERE organization_id='org_tngo' AND id IN (?,?) AND processed_at IS NULL
      AND ${receiptExists} AND ${supersessionExists}`).bind(now, proof.previousEvent.id, proof.event.id, receiptId, payload, supersessionId, supersession),
    db.prepare(`SELECT CASE WHEN NOT ${receiptExists} OR (${supersessionExists}
      AND (SELECT count(*) FROM outbox_events WHERE organization_id='org_tngo' AND id IN (?,?) AND processed_at IS NOT NULL)=2
      AND (?='existing_lead' OR EXISTS(SELECT 1 FROM outbox_events WHERE id=? AND topic=? AND payload_json=?))
      ) THEN 1 ELSE json('') END AS complete`)
      .bind(receiptId, payload, supersessionId, supersession, proof.previousEvent.id, proof.event.id, receipt.outcome, retryId, EXPORT_TOPIC, retryPayload),
  ]);
  if (!results.every(result => result.success)) throw new OdooEnquiryReconciliationError("DELIVERY_UNAVAILABLE", 503);
  if (Number(results[0]?.meta?.changes ?? 0) !== 1) {
    const winner = await db.prepare("SELECT payload_json AS payloadJson FROM audit_events WHERE id=? AND organization_id=?").bind(receiptId, ORG).first<{ payloadJson: string }>();
    if (winner?.payloadJson !== payload) conflict();
    return { acknowledged: true, replayed: true, outcome: receipt.outcome };
  }
  return { acknowledged: true, replayed: false, outcome: receipt.outcome };
}

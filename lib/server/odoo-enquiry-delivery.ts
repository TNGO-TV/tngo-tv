import { TNGO_ENQUIRY_ROUTES } from "../domain/tngo-enquiries";
import { createCommittedEnquirySource } from "./odoo-enquiry-source/index.js";
import { sha256Hex } from "./crypto";

type Database = Pick<D1Database, "prepare" | "batch">;
type EventRow = { id: string; aggregateId: string; payloadJson: string; processedAt: string | null };
export type OdooEnquiryEvent = { id: string; enquiryId: string; version: number };
type Ack = { eventId: string; expectedVersion: number; sourceSha256: string; leadId: number };
const TOPIC = "tngo.enquiry.export";
const ORG = "org_tngo";
const identity = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;

export class OdooEnquiryDeliveryError extends Error {
  constructor(readonly code: "INVALID_REQUEST" | "EVENT_UNAVAILABLE" | "SOURCE_UNAVAILABLE" | "ACK_CONFLICT" | "DELIVERY_UNAVAILABLE", readonly status = 409) { super(code); }
}

function eventMetadata(row: EventRow): OdooEnquiryEvent {
  let payload;
  try { payload = JSON.parse(row.payloadJson); } catch { throw new OdooEnquiryDeliveryError("EVENT_UNAVAILABLE"); }
  if (!identity(row.id) || !identity(row.aggregateId) || !payload || Array.isArray(payload)
    || Object.keys(payload).sort().join(",") !== "id,version" || payload.id !== row.aggregateId || !positive(payload.version)) {
    throw new OdooEnquiryDeliveryError("EVENT_UNAVAILABLE");
  }
  return { id: row.id, enquiryId: row.aggregateId, version: payload.version };
}

async function eventRow(db: Database, eventId: string) {
  return db.prepare(`SELECT id, aggregate_id AS aggregateId, payload_json AS payloadJson, processed_at AS processedAt
    FROM outbox_events WHERE organization_id=? AND topic=? AND aggregate_type='brand_enquiry' AND id=? AND available_at<=? LIMIT 1`)
    .bind(ORG, TOPIC, eventId, new Date().toISOString()).first<EventRow>();
}

async function sourceFor(db: Database, event: OdooEnquiryEvent, allowedRouteIds: readonly string[]) {
  try {
    const source = createCommittedEnquirySource({ db, allowedRouteIds: TNGO_ENQUIRY_ROUTES.filter(route => allowedRouteIds.includes(route.id)).map(route => route.id) });
    const enquiry = await source.get(event.enquiryId);
    if (!enquiry || enquiry.version !== event.version) throw new OdooEnquiryDeliveryError("SOURCE_UNAVAILABLE");
    return { enquiry, sourceSha256: await sha256Hex(JSON.stringify(enquiry)) };
  } catch (reason) {
    if (reason instanceof OdooEnquiryDeliveryError) throw reason;
    if (reason instanceof Error && "code" in reason && reason.code === "SOURCE_FAILED") {
      throw new OdooEnquiryDeliveryError("DELIVERY_UNAVAILABLE", 503);
    }
    throw new OdooEnquiryDeliveryError("SOURCE_UNAVAILABLE");
  }
}

// Keep invalid JSON safe even if SQLite reorders predicate evaluation. Selection
// and queue health share this gate; full content/hash validation still occurs on
// the fresh committed-source read before delivery and acknowledgment.
const EVENT_JSON = "(CASE WHEN json_valid(event.payload_json) THEN event.payload_json ELSE '{}' END)";
const PROOF_JSON = "(CASE WHEN json_valid(audit.payload_json) THEN audit.payload_json ELSE '{}' END)";
function sqlIdentity(column: string) {
  return `(typeof(${column})='text' AND length(${column}) BETWEEN 1 AND 128
    AND instr(${column},char(0))=0 AND ${column} GLOB '[A-Za-z0-9]*' AND ${column} NOT GLOB '*[^A-Za-z0-9_.:-]*')`;
}
const QUEUE_FROM = `FROM outbox_events event
  LEFT JOIN brand_enquiries enquiry ON enquiry.id=event.aggregate_id AND enquiry.organization_id=event.organization_id
  LEFT JOIN tngo_enquiry_routing routing ON routing.enquiry_id=enquiry.id
    AND routing.organization_id=enquiry.organization_id AND routing.enquiry_version=enquiry.version
  LEFT JOIN audit_events audit ON audit.id=routing.audit_event_id AND audit.organization_id=enquiry.organization_id`;
const QUEUE_PENDING = `event.organization_id=? AND event.topic=? AND event.aggregate_type='brand_enquiry'
  AND event.processed_at IS NULL AND event.available_at<=?`;
function allowedRouteSql(allowedRouteIds: readonly string[]) {
  // SQL values come only from the fixed registry, never request/config text.
  const values = TNGO_ENQUIRY_ROUTES.filter(route => allowedRouteIds.includes(route.id)).map(route => `'${route.id}'`);
  return values.length ? `routing.route_id IN (${values.join(",")})` : "0";
}
const queueEligible = (allowedRouteIds: readonly string[]) => `${sqlIdentity('event.id')} AND ${sqlIdentity('event.aggregate_id')}
  AND event.id GLOB 'outbox_tngo_enquiry_*' AND event.aggregate_id GLOB 'brand_enquiry_*'
  AND json_type(${EVENT_JSON})='object' AND (SELECT count(*) FROM json_each(${EVENT_JSON}))=2
  AND json_type(${EVENT_JSON},'$.id')='text' AND json_extract(${EVENT_JSON},'$.id')=event.aggregate_id
  AND json_type(${EVENT_JSON},'$.version')='integer'
  AND json_extract(${EVENT_JSON},'$.version') BETWEEN 1 AND 9007199254740991
  AND json_extract(${EVENT_JSON},'$.version')=enquiry.version
  AND enquiry.status IN ('new','reviewed','forwarded') AND enquiry.consent_confirmed=1
  AND routing.schema_version=1 AND routing.destination='tngo' AND ${allowedRouteSql(allowedRouteIds)}
  AND routing.consent_confirmed=1 AND routing.source_request_sha256=enquiry.create_request_sha256
  AND ${sqlIdentity('routing.audit_event_id')}
  AND audit.action='brand_enquiry.tngo_route_confirmed' AND audit.entity_type='brand_enquiry'
  AND audit.entity_id=enquiry.id AND audit.created_at=routing.recorded_at
  AND length(CAST(audit.payload_json AS BLOB))<=4096 AND json_type(${PROOF_JSON})='object'
  AND NOT EXISTS (SELECT key FROM json_each(${PROOF_JSON}) GROUP BY key HAVING count(*)>1)
  AND json_type(${PROOF_JSON},'$.schemaVersion')='integer' AND json_extract(${PROOF_JSON},'$.schemaVersion')=1
  AND json_extract(${PROOF_JSON},'$.destination')='tngo' AND json_extract(${PROOF_JSON},'$.enquiryId')=enquiry.id
  AND json_type(${PROOF_JSON},'$.enquiryVersion')='integer' AND json_extract(${PROOF_JSON},'$.enquiryVersion')=enquiry.version
  AND json_extract(${PROOF_JSON},'$.routeId')=routing.route_id AND json_type(${PROOF_JSON},'$.consentConfirmed')='true'
  AND json_extract(${PROOF_JSON},'$.recordedAt')=routing.recorded_at AND json_extract(${PROOF_JSON},'$.channelId')=enquiry.channel_id
  AND json_extract(${PROOF_JSON},'$.publicReference')=enquiry.public_reference
  AND json_extract(${PROOF_JSON},'$.sourceRequestSha256')=routing.source_request_sha256`;
// The bridge accepts each enquiry only once per batch. Rank eligible rows first
// so an earlier held job cannot displace a valid job for the same enquiry.
const queueCandidates = (allowedRouteIds: readonly string[]) => `WITH candidates AS (
  SELECT event.id, event.aggregate_id AS aggregateId, event.payload_json AS payloadJson,
    event.processed_at AS processedAt, event.created_at AS createdAt,
    CASE WHEN ${queueEligible(allowedRouteIds)} THEN 1 ELSE 0 END AS eligible
  ${QUEUE_FROM} WHERE ${QUEUE_PENDING}
), ranked AS (
  SELECT *, row_number() OVER (PARTITION BY aggregateId ORDER BY eligible DESC, createdAt, id) AS candidateRank FROM candidates
)`;

export type OdooEnquiryQueueHealth = { pendingEligible: number; held: number; deliveryFailure?: {attempts:number;retryable:boolean;nextRetryAt:string|null;code:string;recordedAt:string} };

/** Counts only due, unprocessed TNGo export jobs; holds are never marked delivered. */
export async function getOdooEnquiryQueueHealth(db: Database, allowedRouteIds: readonly string[] = []): Promise<OdooEnquiryQueueHealth> {
  const counts = await db.prepare(`${queueCandidates(allowedRouteIds)} SELECT
    COALESCE(SUM(CASE WHEN eligible=1 AND candidateRank=1 THEN 1 ELSE 0 END),0) AS pendingEligible,
    COALESCE(SUM(CASE WHEN eligible=1 AND candidateRank=1 THEN 0 ELSE 1 END),0) AS held
    FROM ranked`).bind(ORG, TOPIC, new Date().toISOString()).first<OdooEnquiryQueueHealth>();
  if (!counts) throw new OdooEnquiryDeliveryError('DELIVERY_UNAVAILABLE', 503);
  const failure=await db.prepare(`SELECT a.payload_json AS payload FROM audit_events a JOIN outbox_events e
    ON e.id=json_extract(CASE WHEN json_valid(a.payload_json) THEN a.payload_json ELSE '{}' END,'$.eventId') AND e.organization_id=a.organization_id
    WHERE a.organization_id=? AND a.action='odoo.enquiry.delivery_failed' AND e.topic=? AND e.processed_at IS NULL
    ORDER BY a.created_at DESC,a.id DESC LIMIT 1`).bind(ORG,TOPIC).first<{payload:string}>();
  let deliveryFailure:OdooEnquiryQueueHealth["deliveryFailure"];
  if(failure){try{
    const value=JSON.parse(failure.payload);
    if(Number.isSafeInteger(value.attempts)&&value.attempts>0&&DELIVERY_FAILURE_CODES.has(value.code)&&typeof value.retryable==="boolean"
      &&typeof value.recordedAt==="string"&&Number.isFinite(Date.parse(value.recordedAt))
      &&(value.nextRetryAt===null||typeof value.nextRetryAt==="string"&&Number.isFinite(Date.parse(value.nextRetryAt))))
      deliveryFailure={attempts:value.attempts,retryable:value.retryable,nextRetryAt:value.nextRetryAt,code:value.code,recordedAt:value.recordedAt};
  }catch{/* Invalid diagnostic payloads never expose raw values. */}}
  return { pendingEligible: counts.pendingEligible, held: counts.held, ...(deliveryFailure?{deliveryFailure}:{}) };
}

export async function nextOdooEnquiries(db: Database, allowedRouteIds: readonly string[] = []) {
  const rows = await db.prepare(`${queueCandidates(allowedRouteIds)} SELECT id, aggregateId, payloadJson, processedAt
    FROM ranked WHERE eligible=1 AND candidateRank=1
    ORDER BY createdAt, id LIMIT 10`).bind(ORG, TOPIC, new Date().toISOString()).all<EventRow>();
  return { events: rows.results.map(eventMetadata) };
}

export async function readOdooEnquiry(db: Database, eventId: string, expectedVersion: number, allowedRouteIds: readonly string[] = []) {
  if (!identity(eventId) || !positive(expectedVersion)) throw new OdooEnquiryDeliveryError("INVALID_REQUEST", 400);
  const row = await eventRow(db, eventId);
  if (!row || row.processedAt !== null) throw new OdooEnquiryDeliveryError("EVENT_UNAVAILABLE");
  const event = eventMetadata(row);
  if (event.version !== expectedVersion) throw new OdooEnquiryDeliveryError("SOURCE_UNAVAILABLE");
  return { event, ...await sourceFor(db, event, allowedRouteIds) };
}

export async function acknowledgeOdooEnquiry(db: Database, input: Ack, allowedRouteIds: readonly string[] = []) {
  if (!identity(input.eventId) || !positive(input.expectedVersion) || !positive(input.leadId)
    || typeof input.sourceSha256 !== "string" || !/^[a-f0-9]{64}$/.test(input.sourceSha256)) {
    throw new OdooEnquiryDeliveryError("INVALID_REQUEST", 400);
  }
  const row = await eventRow(db, input.eventId);
  if (!row) throw new OdooEnquiryDeliveryError("EVENT_UNAVAILABLE");
  const event = eventMetadata(row);
  if (event.version !== input.expectedVersion) throw new OdooEnquiryDeliveryError("ACK_CONFLICT");
  const auditId = `audit_odoo_${await sha256Hex(input.eventId)}`;
  const payloadJson = JSON.stringify({ eventId: event.id, enquiryVersion: event.version, sourceSha256: input.sourceSha256, leadId: input.leadId });
  const prior = await db.prepare(`SELECT payload_json AS payloadJson FROM audit_events
    WHERE id=? AND organization_id=? AND action='odoo.enquiry.delivered' AND entity_type='brand_enquiry' AND entity_id=? LIMIT 1`)
    .bind(auditId, ORG, event.enquiryId).first<{ payloadJson: string }>();
  if (row.processedAt !== null) {
    if (prior?.payloadJson !== payloadJson) throw new OdooEnquiryDeliveryError("ACK_CONFLICT");
    return { acknowledged: true, replayed: true };
  }
  if (prior) throw new OdooEnquiryDeliveryError("ACK_CONFLICT");
  const source = await sourceFor(db, event, allowedRouteIds);
  if (source.sourceSha256 !== input.sourceSha256) throw new OdooEnquiryDeliveryError("ACK_CONFLICT");
  const now = new Date().toISOString();
  const results = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO audit_events (id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
      SELECT ?,?,'odoo-bridge@system.tngo.tv','odoo.enquiry.delivered','brand_enquiry',?,?,?,?
      FROM outbox_events event JOIN brand_enquiries enquiry ON enquiry.id=event.aggregate_id AND enquiry.organization_id=event.organization_id
      JOIN tngo_enquiry_routing routing ON routing.enquiry_id=enquiry.id AND routing.organization_id=enquiry.organization_id AND routing.enquiry_version=enquiry.version
      WHERE event.id=? AND event.organization_id=? AND event.topic=? AND event.aggregate_type='brand_enquiry'
        AND event.payload_json=? AND event.processed_at IS NULL AND enquiry.version=? AND enquiry.status IN ('new','reviewed','forwarded')
        AND enquiry.consent_confirmed=1 AND routing.destination='tngo' AND ${allowedRouteSql(allowedRouteIds)} AND routing.consent_confirmed=1`)
      .bind(auditId, ORG, event.enquiryId, `odoo:${event.id}`, payloadJson, now, event.id, ORG, TOPIC, row.payloadJson, event.version),
    db.prepare(`UPDATE outbox_events SET processed_at=? WHERE id=? AND organization_id=? AND topic=? AND processed_at IS NULL
      AND EXISTS (SELECT 1 FROM audit_events WHERE id=? AND organization_id=? AND action='odoo.enquiry.delivered' AND entity_id=? AND payload_json=?)`)
      .bind(now, event.id, ORG, TOPIC, auditId, ORG, event.enquiryId, payloadJson),
    // Do not commit a receipt if the corresponding completion update was suppressed.
    db.prepare(`SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM audit_events WHERE id=? AND organization_id=?)
      OR EXISTS (SELECT 1 FROM outbox_events event JOIN audit_events audit ON audit.id=? AND audit.organization_id=event.organization_id
        WHERE event.id=? AND event.organization_id=? AND event.processed_at IS NOT NULL AND audit.payload_json=?)
      THEN 1 ELSE json('') END AS complete`).bind(auditId, ORG, auditId, event.id, ORG, payloadJson),
  ]);
  if (!results.every(result => result.success)) throw new OdooEnquiryDeliveryError("DELIVERY_UNAVAILABLE", 503);
  if (Number(results[1].meta?.changes ?? 0) !== 1) {
    // A concurrent identical acknowledgment can win; verify its exact receipt.
    const replay = await eventRow(db, event.id);
    const receipt = await db.prepare("SELECT payload_json AS payloadJson FROM audit_events WHERE id=? AND organization_id=?").bind(auditId, ORG).first<{ payloadJson: string }>();
    if (!replay?.processedAt || receipt?.payloadJson !== payloadJson) throw new OdooEnquiryDeliveryError("ACK_CONFLICT");
    return { acknowledged: true, replayed: true };
  }
  return { acknowledged: true, replayed: false };
}


const DELIVERY_FAILURE_CODES = new Set(["NETWORK_ERROR","TIMEOUT","SOURCE_FAILED","ODOO_FAILED","ACK_FAILED","DELIVERY_UNAVAILABLE","STORE_FAILED","WRITER_BUSY","RECONCILIATION_REQUIRED","ENQUIRY_CHANGED","DUPLICATE_LEAD","LEAD_MISMATCH","ACK_CONFLICT","INVALID_RESPONSE"]);
const RETRYABLE_FAILURE_CODES = new Set(["NETWORK_ERROR","TIMEOUT","SOURCE_FAILED","ODOO_FAILED","ACK_FAILED","DELIVERY_UNAVAILABLE","STORE_FAILED","WRITER_BUSY"]);
type DeliveryFailure = {eventId:string;expectedVersion:number;attemptId:string;phase:"export"|"acknowledgement";code:string};
type FailureReceipt = DeliveryFailure & {attempts:number;retryable:boolean;nextRetryAt:string|null;recordedAt:string};

/** Dedicated bridge reports only a bounded static code, never an Odoo response or private enquiry. */
export async function reportOdooEnquiryFailure(db: Database,input:DeliveryFailure,allowedRouteIds:readonly string[]=[]){
  if(!identity(input.eventId)||!positive(input.expectedVersion)||!identity(input.attemptId)
    ||!["export","acknowledgement"].includes(input.phase)||!DELIVERY_FAILURE_CODES.has(input.code))
    throw new OdooEnquiryDeliveryError("INVALID_REQUEST",400);
  const auditId="audit_odoo_failure_"+await sha256Hex(input.attemptId);
  const readPrior=()=>db.prepare("SELECT payload_json AS payload FROM audit_events WHERE id=? AND organization_id=? AND action='odoo.enquiry.delivery_failed'").bind(auditId,ORG).first<{payload:string}>();
  function replay(row:{payload:string}){
    let receipt:FailureReceipt;try{receipt=JSON.parse(row.payload);}catch{throw new OdooEnquiryDeliveryError("DELIVERY_UNAVAILABLE",503);}
    if(Object.keys(input).some(key=>receipt[key as keyof DeliveryFailure]!==input[key as keyof DeliveryFailure]))
      throw new OdooEnquiryDeliveryError("ACK_CONFLICT");
    return {recorded:true,alreadyAcknowledged:false,replayed:true,...receipt};
  }
  const prior=await readPrior();if(prior)return replay(prior);
  const row=await db.prepare(`SELECT id,aggregate_id AS aggregateId,payload_json AS payloadJson,processed_at AS processedAt,attempts
    FROM outbox_events WHERE id=? AND organization_id=? AND topic=? AND aggregate_type='brand_enquiry'`)
    .bind(input.eventId,ORG,TOPIC).first<EventRow&{attempts:number}>();
  if(!row)throw new OdooEnquiryDeliveryError("EVENT_UNAVAILABLE");
  const event=eventMetadata(row);if(event.version!==input.expectedVersion)throw new OdooEnquiryDeliveryError("ACK_CONFLICT");
  if(row.processedAt){
    const delivered=await db.prepare("SELECT payload_json AS payload FROM audit_events WHERE id=? AND organization_id=? AND action='odoo.enquiry.delivered' AND entity_id=?")
      .bind("audit_odoo_"+await sha256Hex(event.id),ORG,event.enquiryId).first<{payload:string}>();
    let proof;try{proof=JSON.parse(delivered?.payload??"null");}catch{/* Reject malformed durable acknowledgements. */}
    if(!proof||proof.eventId!==event.id||proof.enquiryVersion!==event.version||!positive(proof.leadId)||!/^[a-f0-9]{64}$/.test(proof.sourceSha256))
      throw new OdooEnquiryDeliveryError("ACK_CONFLICT");
    return {recorded:false,alreadyAcknowledged:true,replayed:false};
  }
  await sourceFor(db,event,allowedRouteIds);
  const recordedAt=new Date().toISOString(),retryable=RETRYABLE_FAILURE_CODES.has(input.code);
  const attempts=Number(row.attempts)+1;
  if(!Number.isSafeInteger(attempts)||attempts<1)throw new OdooEnquiryDeliveryError("DELIVERY_UNAVAILABLE",503);
  const nextRetryAt=retryable?new Date(Date.now()+Math.min(900,30*2**Math.min(attempts-1,5))*1000).toISOString():null;
  const receipt:FailureReceipt={...input,attempts,retryable,nextRetryAt,recordedAt};const payload=JSON.stringify(receipt);
  const receiptExists="EXISTS(SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo' AND action='odoo.enquiry.delivery_failed' AND payload_json=?)";
  try{
    await db.batch([
      db.prepare(`INSERT OR IGNORE INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
        SELECT ?,'org_tngo','odoo-bridge@system.tngo.tv','odoo.enquiry.delivery_failed','brand_enquiry',?,?,?,?
        ${QUEUE_FROM} WHERE event.id=? AND event.organization_id=? AND event.topic=? AND event.aggregate_type='brand_enquiry'
        AND event.processed_at IS NULL AND event.payload_json=? AND event.attempts=? AND ${queueEligible(allowedRouteIds)}`)
        .bind(auditId,event.enquiryId,input.attemptId,payload,recordedAt,event.id,ORG,TOPIC,row.payloadJson,row.attempts),
      db.prepare(`UPDATE outbox_events SET attempts=?,available_at=CASE WHEN ? IS NOT NULL THEN ? ELSE available_at END
        WHERE id=? AND organization_id=? AND topic=? AND processed_at IS NULL AND payload_json=? AND attempts=? AND ${receiptExists}`)
        .bind(attempts,nextRetryAt,nextRetryAt,event.id,ORG,TOPIC,row.payloadJson,row.attempts,auditId,payload),
      db.prepare(`SELECT CASE WHEN NOT ${receiptExists} OR EXISTS(SELECT 1 FROM outbox_events WHERE id=? AND organization_id=? AND attempts=? AND processed_at IS NULL)
        THEN 1 ELSE json('') END AS complete`).bind(auditId,payload,event.id,ORG,attempts),
    ]);
  }catch{
    const raced=await readPrior();if(raced)return replay(raced);
    throw new OdooEnquiryDeliveryError("DELIVERY_UNAVAILABLE",503);
  }
  const saved=await readPrior();if(!saved)throw new OdooEnquiryDeliveryError("ACK_CONFLICT");
  return {...replay(saved),replayed:false};
}

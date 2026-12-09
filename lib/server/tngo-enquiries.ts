import { logError } from "./log";
import { getD1 } from "../../db";
import { resolveTngoEnquiryRoute, TNGO_ENQUIRY_LIMITS } from "../domain/tngo-enquiries";
import { sha256Hex } from "./crypto";
import { apiError } from "./request";
import { wroteRow } from "./d1-changes";

const CHANNEL_ID = "channel_tngo_originals";
const CHANNEL_SLUG = "tngo-originals";
const BODY_LIMIT = 12 * 1024;
const OUTBOX_TOPIC = "tngo.enquiry.export";
const ROUTING_ACTION = "brand_enquiry.tngo_route_confirmed";
const CHANNEL_CHECK = `SELECT id FROM channels WHERE organization_id='org_tngo' AND id=? AND slug=?
  AND channel_type='platform' AND verification_status='verified' AND publishing_status='active' LIMIT 1`;

class InputError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function plainText(value: unknown, maximum: number) {
  return typeof value === "string"
    ? value
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
        .replace(/\r\n?/g, "\n")
        .trim()
        .slice(0, maximum)
        .trim()
    : "";
}

async function readInput(request: Request) {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > BODY_LIMIT)) {
    throw new InputError("ENQUIRY_TOO_LARGE", "The enquiry is too large.", 413);
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
    throw new InputError("ENQUIRY_CONTENT_TYPE", "Send the enquiry as JSON.", 415);
  }
  if (!request.body) throw new InputError("INVALID_JSON", "The request body must be valid JSON.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > BODY_LIMIT) {
        await reader.cancel();
        throw new InputError("ENQUIRY_TOO_LARGE", "The enquiry is too large.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new InputError("INVALID_JSON", "The request body must be valid JSON.");
  }
  const allowed = [
    "intent",
    "name",
    "replyEmail",
    "country",
    "subject",
    "message",
    "consentConfirmed",
    "website",
  ];
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !allowed.includes(key))
  ) {
    throw new InputError("ENQUIRY_FIELDS_INVALID", "Use the supported enquiry fields.");
  }
  return input as Record<string, unknown>;
}

/** Read-only readiness; a missing channel or unapplied routing migration stays unavailable. */
export async function tngoEnquiryIntakeAvailable() {
  try {
    const db = getD1().withSession("first-primary");
    const channel = await db
      .prepare(CHANNEL_CHECK)
      .bind(CHANNEL_ID, CHANNEL_SLUG)
      .first<{ id: string }>();
    if (!channel) return false;
    const readiness = await db.prepare("SELECT enquiry_id FROM tngo_enquiry_routing LIMIT 1").all();
    return readiness.success;
  } catch {
    return false;
  }
}

type Replay = { publicReference: string; requestHash: string; recorded: number };
async function replay(
  db: Pick<ReturnType<typeof getD1>, "prepare" | "batch">,
  key: string,
  requestHash: string,
  routeId: string,
) {
  const existing = await db
    .prepare(
      `
    SELECT e.public_reference AS publicReference, e.create_request_sha256 AS requestHash,
      EXISTS(SELECT 1 FROM tngo_enquiry_routing r
        JOIN audit_events a ON a.id=r.audit_event_id AND a.organization_id=r.organization_id
        WHERE r.organization_id=e.organization_id AND r.enquiry_id=e.id AND r.enquiry_version=1
          AND r.schema_version=1 AND r.destination='tngo' AND r.route_id=? AND r.consent_confirmed=1
          AND r.source_request_sha256=e.create_request_sha256
          AND a.action=? AND a.entity_type='brand_enquiry' AND a.entity_id=e.id
          AND a.created_at=r.recorded_at) AS recorded
    FROM brand_enquiries e WHERE e.organization_id='org_tngo' AND e.create_idempotency_key=? LIMIT 1
  `,
    )
    .bind(routeId, ROUTING_ACTION, key)
    .first<Replay>();
  if (!existing) return null;
  if (existing.requestHash !== requestHash)
    throw new InputError(
      "IDEMPOTENCY_CONFLICT",
      "This submission key belongs to a different enquiry.",
      409,
    );
  if (existing.recorded !== 1) throw new Error("incomplete enquiry");
  return Response.json(
    { accepted: true, reference: existing.publicReference, replayed: true },
    { headers: { "cache-control": "no-store" } },
  );
}

/** Called only by the same-origin, environment-gated route. Makes no outbound calls. */
export async function submitTngoEnquiry(request: Request) {
  try {
    const key = request.headers.get("idempotency-key")?.trim() ?? "";
    if (!/^[A-Za-z0-9_.:-]{16,128}$/.test(key))
      throw new InputError("IDEMPOTENCY_KEY_REQUIRED", "A safe submission key is required.");
    const input = await readInput(request);
    const route = resolveTngoEnquiryRoute(input.intent);
    if (!route)
      throw new InputError("ENQUIRY_INTENT_INVALID", "Choose a supported enquiry purpose.");
    if (plainText(input.website, 200))
      return Response.json(
        { accepted: true, reference: "TNGO-RECEIVED" },
        { status: 202, headers: { "cache-control": "no-store" } },
      );
    if (input.consentConfirmed !== true)
      throw new InputError(
        "ENQUIRY_CONSENT_REQUIRED",
        "Confirm that TNGo may store and route this enquiry to your selected team.",
      );
    for (const field of ["name", "replyEmail", "country", "subject", "message", "website"]) {
      if (input[field] !== undefined && typeof input[field] !== "string")
        throw new InputError("ENQUIRY_FIELDS_INVALID", "Use text for the enquiry fields.");
    }
    const name = plainText(input.name, TNGO_ENQUIRY_LIMITS.name);
    const replyEmail = plainText(input.replyEmail, TNGO_ENQUIRY_LIMITS.replyEmail).toLowerCase();
    const country = plainText(input.country, TNGO_ENQUIRY_LIMITS.country);
    const subject = plainText(input.subject, TNGO_ENQUIRY_LIMITS.subject);
    const message = plainText(input.message, TNGO_ENQUIRY_LIMITS.message);
    if (
      !name ||
      !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(replyEmail) ||
      !subject ||
      message.length < 10
    ) {
      throw new InputError(
        "ENQUIRY_FIELDS_REQUIRED",
        "Enter your name, a valid email, a subject and a complete message.",
      );
    }
    const db = getD1().withSession("first-primary"),
      routeId = route.id;
    // Preserve the native canonical order used by the committed-source adapter.
    const requestHash = await sha256Hex(
      JSON.stringify({
        channelId: CHANNEL_ID,
        routeId,
        name,
        replyEmail,
        country,
        subject,
        message,
        consentConfirmed: true,
      }),
    );
    const previous = await replay(db, key, requestHash, routeId);
    if (previous) return previous;
    const now = new Date().toISOString(),
      since = new Date(Date.parse(now) - 15 * 60 * 1000).toISOString();
    const ip = plainText(request.headers.get("cf-connecting-ip"), 64) || "unavailable";
    const fingerprint = await sha256Hex(`tngo-brand-enquiry|${ip}`);
    const actor = `public-contact+${fingerprint.slice(0, 32)}@system.tngo.tv`;
    const id = `brand_enquiry_${crypto.randomUUID()}`,
      createdAuditId = `audit_${crypto.randomUUID()}`;
    const routingAuditId = `audit_${crypto.randomUUID()}`,
      outboxId = `outbox_tngo_enquiry_${crypto.randomUUID()}`;
    const reference = `TNGO-${now.slice(2, 10).replaceAll("-", "")}-${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
    const messageHash = await sha256Hex(message),
      requestId = crypto.randomUUID();
    const proof = JSON.stringify({
      schemaVersion: 1,
      destination: "tngo",
      enquiryId: id,
      enquiryVersion: 1,
      routeId,
      consentConfirmed: true,
      recordedAt: now,
      channelId: CHANNEL_ID,
      publicReference: reference,
      sourceRequestSha256: requestHash,
    });
    const sourceExists = `EXISTS(SELECT 1 FROM brand_enquiries WHERE id=? AND organization_id='org_tngo' AND version=1 AND create_request_sha256=?)`;
    const creationPayload = JSON.stringify({
      channelId: CHANNEL_ID,
      routeId,
      publicReference: reference,
    });
    const outboxPayload = JSON.stringify({ id, version: 1 });
    let results;
    try {
      results = await db.batch([
        db
          .prepare(
            `INSERT INTO brand_enquiries
          (id,public_reference,organization_id,channel_id,recipient_label,recipient_email,sender_name,reply_email,country,
           subject,message,message_sha256,create_idempotency_key,create_request_sha256,status,version,consent_confirmed,created_at,updated_at)
          SELECT ?,?,'org_tngo',?,?,?,?,?,?,?,?,?,?,?,'new',1,1,?,?
          WHERE EXISTS(${CHANNEL_CHECK})
            AND (SELECT COUNT(*) FROM brand_enquiries WHERE organization_id='org_tngo' AND created_at>=?)<100
            AND (SELECT COUNT(*) FROM brand_enquiries WHERE organization_id='org_tngo' AND channel_id=? AND created_at>=?)<30
            AND (SELECT COUNT(*) FROM brand_enquiries WHERE organization_id='org_tngo' AND channel_id=? AND reply_email=? AND created_at>=?)<3
            AND (SELECT COUNT(*) FROM audit_events WHERE organization_id='org_tngo' AND actor_email=? AND action='brand_enquiry.created' AND created_at>=?)<5`,
          )
          .bind(
            id,
            reference,
            CHANNEL_ID,
            route.label,
            route.intent === "advertising" ? "advertise@tngo.tv" : "",
            name,
            replyEmail,
            country,
            subject,
            message,
            messageHash,
            key,
            requestHash,
            now,
            now,
            CHANNEL_ID,
            CHANNEL_SLUG,
            since,
            CHANNEL_ID,
            since,
            CHANNEL_ID,
            replyEmail,
            since,
            actor,
            since,
          ),
        db
          .prepare(
            `INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
          SELECT ?,'org_tngo',?,'brand_enquiry.created','brand_enquiry',?,?,?,? WHERE ${sourceExists}`,
          )
          .bind(createdAuditId, actor, id, requestId, creationPayload, now, id, requestHash),
        db
          .prepare(
            `INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
          SELECT ?,'org_tngo',?,?,'brand_enquiry',?,?,?,? WHERE ${sourceExists}`,
          )
          .bind(routingAuditId, actor, ROUTING_ACTION, id, requestId, proof, now, id, requestHash),
        db
          .prepare(
            `INSERT INTO tngo_enquiry_routing
          (organization_id,enquiry_id,enquiry_version,schema_version,destination,route_id,consent_confirmed,recorded_at,source_request_sha256,audit_event_id)
          SELECT 'org_tngo',?,1,1,'tngo',?,1,?,?,? WHERE ${sourceExists}`,
          )
          .bind(id, routeId, now, requestHash, routingAuditId, id, requestHash),
        db
          .prepare(
            `INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at,created_at)
          SELECT ?,'org_tngo',?,'brand_enquiry',?,?,?,? WHERE ${sourceExists}`,
          )
          .bind(outboxId, OUTBOX_TOPIC, id, outboxPayload, now, now, id, requestHash),
        // The final guard executes before D1 commits. A missing dependent insert
        // deliberately raises a SQLite JSON error and rolls back the whole batch.
        // A rate-limited zero-row enquiry correctly leaves every dependent row absent.
        db
          .prepare(
            `SELECT CASE WHEN NOT ${sourceExists} OR (
          EXISTS(SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo' AND entity_id=? AND action='brand_enquiry.created' AND payload_json=?)
          AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo' AND entity_id=? AND action=? AND payload_json=?)
          AND EXISTS(SELECT 1 FROM tngo_enquiry_routing WHERE organization_id='org_tngo' AND enquiry_id=? AND enquiry_version=1 AND audit_event_id=? AND source_request_sha256=?)
          AND EXISTS(SELECT 1 FROM outbox_events WHERE id=? AND organization_id='org_tngo' AND aggregate_id=? AND topic=? AND payload_json=?)
        ) THEN 1 ELSE json('') END AS complete`,
          )
          .bind(
            id,
            requestHash,
            createdAuditId,
            id,
            creationPayload,
            routingAuditId,
            id,
            ROUTING_ACTION,
            proof,
            id,
            routingAuditId,
            requestHash,
            outboxId,
            id,
            OUTBOX_TOPIC,
            outboxPayload,
          ),
      ]);
    } catch (error) {
      // Concurrent identical submissions can both miss the initial lookup.
      // Reconcile the committed winner; never add a second audit or outbox entry.
      const winner = await replay(getD1().withSession("first-primary"), key, requestHash, routeId);
      if (winner) return winner;
      throw error;
    }
    if (!results.every((result) => result.success)) throw new Error("enquiry transaction failed");
    if (!wroteRow(results[0])) {
      const winner = await replay(getD1().withSession("first-primary"), key, requestHash, routeId);
      if (winner) return winner;
      throw new InputError(
        "ENQUIRY_RATE_LIMIT",
        "Please wait before sending another enquiry.",
        429,
      );
    }
    return Response.json(
      { accepted: true, reference },
      { status: 201, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof InputError) return apiError(error.code, error.message, error.status);
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.enquiries.submit", error, { request, status: 500 });
    }
    return apiError(
      "ENQUIRY_SAVE_FAILED",
      "The enquiry could not be saved. Retry with the same submission key.",
      500,
    );
  }
}

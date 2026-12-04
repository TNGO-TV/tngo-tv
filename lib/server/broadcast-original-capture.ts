import { getD1 } from "../../db";
import { sha256Hex } from "./crypto";
import { requireStudioOwner } from "./studio";

type Database = ReturnType<typeof getD1>;
type Authority = { actor: string; organizationId: string };
export type CaptureSession = {
  id: string;
  organization_id: string;
  channel_id: string;
  event_id: string;
  start_claim_id: string;
  start_claim_key: string;
  start_claim_sha256: string;
  start_claim_event_version: number;
  initiated_by: string;
  idempotency_key: string;
  request_sha256: string;
  source_event_version: number;
  provider_input_id: string;
  ingest_secret_id: string;
  ingest_secret_version: number;
  container: string;
  context_sha256: string;
  status: "reserved" | "capturing" | "interrupted" | "source_eof";
  bound_event_version: number;
  lease_until: string;
  version: number;
  last_receipt_index: number;
  next_segment: number;
  retained_bytes: number;
  acknowledged_bytes: number;
  receipt_head_sha256: string;
  created_at: string;
  updated_at: string;
};
export type CaptureStorage = {
  // Trusted server-owned reads of the actual private spool. No default adapter,
  // caller-supplied checksum or provider-master fallback.
  readReceipt: (session: CaptureSession, index: number) => Promise<Uint8Array>;
  readSegment: (session: CaptureSession, relative: string) => Promise<Uint8Array>;
  readJournalBoundary: (
    session: CaptureSession,
  ) => Promise<{ completeReceipts: number; uncommittedJournalTail: boolean }>;
};
type Dependencies = CaptureStorage & {
  db: Database;
  authorize: () => Promise<Authority>;
  now?: () => Date;
};
type Event = {
  id: string;
  version: number;
  cloudflare_input_id: string;
  ingest_secret_id: string;
  ingest_secret_version: number;
  claim_id: string;
  claim_key: string;
  claim_sha256: string;
  claim_event_version: number;
};
type Mutation = { sessionId: string; version: number; eventVersion: number };
type Receipt = Record<string, unknown> & {
  kind: string;
  receiptSha256: string;
  previousReceiptSha256: string;
};
const MAX_BYTES = 20 * 1024 ** 3;
const MAX_SEGMENT = 1024 ** 2;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const HASH = /^[a-f0-9]{64}$/;
function fail(code: string): never {
  throw new Error(code);
}
function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, v]) => JSON.stringify(key) + ":" + canonical(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
function context(session: CaptureSession) {
  return {
    organizationId: session.organization_id,
    channelId: session.channel_id,
    eventId: session.event_id,
    eventVersion: session.source_event_version,
    providerInputId: session.provider_input_id,
    sourceSessionId: session.id,
    sourceKind: "encoder_ingress",
    container: session.container,
  };
}
const BINDING = `EXISTS(
 SELECT 1 FROM broadcast_events e
 JOIN channels c ON c.id=e.channel_id AND c.organization_id=e.organization_id
 JOIN broadcast_operation_claims o ON o.id=s.start_claim_id AND o.event_id=e.id AND o.organization_id=e.organization_id
 JOIN channel_secret_versions k ON k.id=s.ingest_secret_id AND k.organization_id=e.organization_id AND k.channel_id=e.channel_id
 WHERE e.id=s.event_id AND e.organization_id=s.organization_id AND e.channel_id=s.channel_id
  AND e.source_type='live_encoder' AND e.version=? AND e.cloudflare_input_id=s.provider_input_id
  AND e.ingest_secret_id=s.ingest_secret_id AND e.ingest_secret_version=s.ingest_secret_version
  AND c.slug='tngo-originals' AND c.channel_type='platform' AND c.publishing_status='active'
  AND k.subject_type='live_event' AND k.subject_id=e.id AND k.purpose='live_ingest_key' AND k.secret_version=s.ingest_secret_version AND k.destroyed_at IS NULL AND k.ciphertext IS NOT NULL AND (k.expires_at IS NULL OR k.expires_at>?)
  AND o.action='start' AND o.created_by=s.initiated_by AND o.idempotency_key=s.start_claim_key AND o.request_sha256=s.start_claim_sha256 AND o.expected_event_version=s.start_claim_event_version
  AND ((e.status='starting' AND o.outcome_status='claimed' AND e.active_operation_key=o.idempotency_key AND e.active_operation_action='start' AND e.active_operation_from_version=o.expected_event_version AND e.version=o.expected_event_version+1)
    OR (e.status='forwarding' AND o.outcome_status='completed' AND e.active_operation_key IS NULL))
  AND NOT EXISTS(SELECT 1 FROM broadcast_operation_claims newer WHERE newer.event_id=e.id AND newer.action='start' AND newer.id<>o.id AND newer.expected_event_version>=o.expected_event_version))`;
const OWNER = `EXISTS(SELECT 1 FROM organization_memberships m WHERE m.organization_id=s.organization_id AND m.user_email=? AND m.role IN ('owner','platform_owner') AND m.status='active')`;
const fields: Record<string, string[]> = {
  capture_started: [
    "kind",
    "contextSha256",
    "segmentBytes",
    "maxBytes",
    "forwardingEnabled",
    "startedAt",
  ],
  original_segment: ["kind", "sequence", "offset", "byteSize", "sha256", "file"],
  forward_acknowledged: ["kind", "sequence", "forwardedBytes"],
  source_eof: ["kind", "retainedBytes", "forwardedBytes", "segments"],
  interrupted: ["kind", "retainedBytes", "forwardedBytes", "segments"],
};
export async function decodeBroadcastCaptureReceipt(bytes: Uint8Array): Promise<Receipt> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > 8192 || bytes.byteLength < 3)
    fail("CAPTURE_RECEIPT_INVALID");
  let text: string, value: unknown;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    value = JSON.parse(text);
  } catch {
    fail("CAPTURE_RECEIPT_INVALID");
  }
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    canonical(value) + "\n" !== text
  )
    fail("CAPTURE_RECEIPT_INVALID");
  const row = value as Receipt,
    expected = fields[row.kind];
  if (
    !expected ||
    Object.keys(row).sort().join(",") !==
      [...expected, "previousReceiptSha256", "receiptSha256"].sort().join(",") ||
    !HASH.test(row.previousReceiptSha256) ||
    !HASH.test(row.receiptSha256)
  )
    fail("CAPTURE_RECEIPT_INVALID");
  const { receiptSha256, ...body } = row;
  if ((await sha256Hex(canonical(body))) !== receiptSha256) fail("CAPTURE_RECEIPT_INVALID");
  return row;
}

/** Server-only coordinator. Claiming a session never means an ingress is connected. */
export function createBroadcastCaptureCoordinator(deps: Dependencies) {
  const db = deps.db;
  const instant = () => (deps.now?.() ?? new Date()).toISOString();
  const lease = () => new Date((deps.now?.() ?? new Date()).getTime() + 60_000).toISOString();
  async function authorized(expected?: Authority) {
    const who = await deps.authorize();
    if (
      !who?.actor ||
      who.organizationId !== "org_tngo" ||
      (expected && (who.actor !== expected.actor || who.organizationId !== expected.organizationId))
    )
      fail("CAPTURE_OWNER_REQUIRED");
    const member = await db
      .prepare(
        "SELECT 1 AS ok FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND role IN ('owner','platform_owner') AND status='active'",
      )
      .bind(who.actor)
      .first();
    if (!member) fail("CAPTURE_OWNER_REQUIRED");
    return who;
  }
  async function read(id: string) {
    if (!UUID.test(id)) fail("CAPTURE_SESSION_INVALID");
    const row = await db
      .prepare(
        "SELECT * FROM broadcast_capture_sessions WHERE id=? AND organization_id='org_tngo' AND channel_id='channel_tngo_originals'",
      )
      .bind(id)
      .first<CaptureSession>();
    if (!row) fail("CAPTURE_SESSION_NOT_FOUND");
    return row;
  }
  function publicReceipt(row: CaptureSession) {
    return {
      sessionId: row.id,
      eventId: row.event_id,
      version: row.version,
      status: row.status,
      eventVersion: row.bound_event_version,
      leaseUntil: row.lease_until,
      receiptIndex: row.last_receipt_index,
      retainedBytes: row.retained_bytes,
      localSinkAcknowledgedBytes: row.acknowledged_bytes,
      receiptHeadSha256: row.receipt_head_sha256,
      nextSegment: row.next_segment,
      broadcastCoverage: "unverified" as const,
      providerDeliveryVerified: false,
      secondCloudCopyVerified: false,
    };
  }
  async function current(input: Mutation, who: Authority, recovery = false) {
    if (!positive(input.version) || !positive(input.eventVersion)) fail("CAPTURE_VERSION_INVALID");
    const row = await read(input.sessionId);
    if (row.version !== input.version) fail("CAPTURE_SESSION_STALE");
    if (recovery) {
      if (input.eventVersion !== row.bound_event_version) fail("CAPTURE_EVENT_STALE");
      return row;
    }
    const valid = await db
      .prepare(
        `SELECT s.id FROM broadcast_capture_sessions s WHERE s.id=? AND s.version=?
      AND s.initiated_by=? AND s.status IN ('reserved','capturing') AND s.lease_until>? AND ${OWNER} AND ${BINDING}`,
      )
      .bind(row.id, input.version, who.actor, instant(), who.actor, input.eventVersion, instant())
      .first();
    if (!valid) fail("CAPTURE_CURRENT_BINDING_LOST");
    return row;
  }
  async function inspect(sessionId: string) {
    const who = await authorized();
    const row = await read(sessionId);
    await authorized(who);
    return publicReceipt(row);
  }
  async function claim(input: {
    eventId: string;
    eventVersion: number;
    startClaimId: string;
    container: string;
    idempotencyKey: string;
  }) {
    const who = await authorized();
    if (
      !/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(input.eventId) ||
      !positive(input.eventVersion) ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(input.idempotencyKey) ||
      !["video/x-flv", "video/mp2t", "video/x-matroska"].includes(input.container) ||
      typeof input.startClaimId !== "string" ||
      !/^[A-Za-z0-9_-]{8,128}$/.test(input.startClaimId)
    )
      fail("CAPTURE_CLAIM_INVALID");
    if (
      Object.keys(input).sort().join(",") !==
      "container,eventId,eventVersion,idempotencyKey,startClaimId"
    )
      fail("CAPTURE_CLAIM_INVALID");
    const digest = await sha256Hex(canonical(input));
    const prior = await db
      .prepare(
        "SELECT * FROM broadcast_capture_sessions WHERE organization_id='org_tngo' AND initiated_by=? AND idempotency_key=?",
      )
      .bind(who.actor, input.idempotencyKey)
      .first<CaptureSession>();
    if (prior) {
      if (prior.request_sha256 !== digest) fail("CAPTURE_IDEMPOTENCY_CONFLICT");
      await authorized(who);
      return {
        ...publicReceipt(prior),
        context: context(prior),
        replayed: true,
        forwardingAuthorized: false,
      };
    }
    const event = await db
      .prepare(
        `SELECT e.id,e.version,e.cloudflare_input_id,e.ingest_secret_id,e.ingest_secret_version,
      o.id AS claim_id,o.idempotency_key AS claim_key,o.request_sha256 AS claim_sha256,o.expected_event_version AS claim_event_version
      FROM broadcast_events e JOIN broadcast_operation_claims o ON o.event_id=e.id AND o.organization_id=e.organization_id
      WHERE e.id=? AND e.organization_id='org_tngo' AND e.channel_id='channel_tngo_originals' AND e.version=? AND o.id=? AND o.action='start' AND o.created_by=?`,
      )
      .bind(input.eventId, input.eventVersion, input.startClaimId, who.actor)
      .first<Event>();
    if (!event || !/^[a-f0-9]{32}$/.test(event.cloudflare_input_id))
      fail("CAPTURE_EVENT_NOT_AVAILABLE");
    if (
      event.claim_sha256 !==
      (await sha256Hex(
        JSON.stringify({
          eventId: event.id,
          action: "start",
          expectedVersion: event.claim_event_version,
        }),
      ))
    )
      fail("CAPTURE_START_CLAIM_INVALID");
    const id = crypto.randomUUID(),
      timestamp = instant();
    const draft = {
      id,
      organization_id: "org_tngo",
      channel_id: "channel_tngo_originals",
      event_id: event.id,
      source_event_version: event.version,
      provider_input_id: event.cloudflare_input_id,
      container: input.container,
    } as CaptureSession;
    const contextHash = await sha256Hex(canonical(context(draft)));
    await authorized(who);
    try {
      await db
        .prepare(
          `INSERT INTO broadcast_capture_sessions
        (id,organization_id,channel_id,event_id,start_claim_id,start_claim_key,start_claim_sha256,start_claim_event_version,initiated_by,idempotency_key,request_sha256,
         source_event_version,provider_input_id,ingest_secret_id,ingest_secret_version,container,context_sha256,bound_event_version,lease_until,created_at,updated_at)
        VALUES (?,'org_tngo','channel_tngo_originals',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(
          id,
          event.id,
          event.claim_id,
          event.claim_key,
          event.claim_sha256,
          event.claim_event_version,
          who.actor,
          input.idempotencyKey,
          digest,
          event.version,
          event.cloudflare_input_id,
          event.ingest_secret_id,
          event.ingest_secret_version,
          input.container,
          contextHash,
          event.version,
          lease(),
          timestamp,
          timestamp,
        )
        .run();
    } catch {
      const replay = await db
        .prepare(
          "SELECT * FROM broadcast_capture_sessions WHERE organization_id='org_tngo' AND initiated_by=? AND idempotency_key=?",
        )
        .bind(who.actor, input.idempotencyKey)
        .first<CaptureSession>();
      if (replay?.request_sha256 === digest) {
        await authorized(who);
        return {
          ...publicReceipt(replay),
          context: context(replay),
          replayed: true,
          forwardingAuthorized: false,
        };
      }
      fail("CAPTURE_CLAIM_CONFLICT");
    }
    const row = await read(id);
    await authorized(who);
    return {
      ...publicReceipt(row),
      context: context(row),
      replayed: false,
      forwardingAuthorized: false,
    };
  }
  async function validateCurrent(input: { sessionId: string; eventVersion: number }) {
    const who = await authorized();
    if (
      !UUID.test(input.sessionId) ||
      !positive(input.eventVersion) ||
      Object.keys(input).sort().join(",") !== "eventVersion,sessionId"
    )
      fail("CAPTURE_VERSION_INVALID");
    // Read-only authority is one guarded snapshot. Concurrent receipt/heartbeat
    // version increments must not revoke an otherwise identical live binding.
    const row = await db
      .prepare(
        `SELECT s.* FROM broadcast_capture_sessions s WHERE s.id=?
      AND s.initiated_by=? AND s.status IN ('reserved','capturing') AND s.lease_until>?
      AND ${OWNER} AND ${BINDING}`,
      )
      .bind(input.sessionId, who.actor, instant(), who.actor, input.eventVersion, instant())
      .first<CaptureSession>();
    if (!row) fail("CAPTURE_CURRENT_BINDING_LOST");
    await authorized(who);
    return { ...publicReceipt(row), forwardingAuthorized: false };
  }
  // Private executor descriptor: only secret identity/version, never ciphertext
  // or the ingest credential. Public session receipts remain unchanged.
  async function executionBinding(input: { sessionId: string; eventVersion: number }) {
    const who = await authorized();
    if (
      !UUID.test(input.sessionId) ||
      !positive(input.eventVersion) ||
      Object.keys(input).sort().join(",") !== "eventVersion,sessionId"
    )
      fail("CAPTURE_VERSION_INVALID");
    const row = await db
      .prepare(
        `SELECT s.* FROM broadcast_capture_sessions s WHERE s.id=?
      AND s.initiated_by=? AND s.status IN ('capturing','source_eof') AND s.lease_until>?
      AND ${OWNER} AND ${BINDING}`,
      )
      .bind(input.sessionId, who.actor, instant(), who.actor, input.eventVersion, instant())
      .first<CaptureSession>();
    if (!row) fail("CAPTURE_CURRENT_BINDING_LOST");
    const receipt = await db
      .prepare(
        "SELECT body_json,receipt_sha256 FROM broadcast_capture_receipts WHERE session_id=? AND receipt_index=?",
      )
      .bind(row.id, row.last_receipt_index)
      .first<{ body_json: string; receipt_sha256: string }>();
    if (!receipt || receipt.receipt_sha256 !== row.receipt_head_sha256)
      fail("CAPTURE_RECEIPT_INVALID");
    const body = JSON.parse(receipt.body_json) as Receipt;
    if (
      row.status === "capturing" &&
      !(
        (body.kind === "original_segment" &&
          positive(body.byteSize) &&
          HASH.test(String(body.sha256)) &&
          row.retained_bytes - row.acknowledged_bytes === body.byteSize) ||
        (body.kind === "forward_acknowledged" && row.retained_bytes === row.acknowledged_bytes)
      )
    )
      fail("CAPTURE_RECEIPT_INVALID");
    if (
      row.status === "source_eof" &&
      (body.kind !== "source_eof" ||
        row.retained_bytes < 1 ||
        row.retained_bytes !== row.acknowledged_bytes)
    )
      fail("CAPTURE_RECEIPT_INVALID");
    await authorized(who);
    // Receipt/authority reads above can await remote database work. Recheck the
    // same receipt and current event/input/secret before returning a descriptor.
    // Ordinary heartbeat version changes alone do not invalidate this snapshot.
    const stillCurrent = await db
      .prepare(
        `SELECT s.id FROM broadcast_capture_sessions s WHERE s.id=?
      AND s.initiated_by=? AND s.status=? AND s.last_receipt_index=? AND s.receipt_head_sha256=? AND s.lease_until>?
      AND ${OWNER} AND ${BINDING}`,
      )
      .bind(
        row.id,
        who.actor,
        row.status,
        row.last_receipt_index,
        row.receipt_head_sha256,
        instant(),
        who.actor,
        input.eventVersion,
        instant(),
      )
      .first();
    if (!stillCurrent) fail("CAPTURE_CURRENT_BINDING_LOST");
    return {
      sessionId: row.id,
      eventId: row.event_id,
      eventVersion: input.eventVersion,
      sourceEventVersion: row.source_event_version,
      organizationId: row.organization_id,
      channelId: row.channel_id,
      providerInputId: row.provider_input_id,
      secretId: row.ingest_secret_id,
      secretVersion: row.ingest_secret_version,
      contextSha256: row.context_sha256,
      status: row.status,
      receiptIndex: row.last_receipt_index,
      receiptSha256: row.receipt_head_sha256,
      segment:
        body.kind === "original_segment"
          ? { byteSize: body.byteSize as number, sha256: body.sha256 as string }
          : null,
      retainedBytes: row.retained_bytes,
    };
  }
  async function heartbeat(input: Mutation) {
    const who = await authorized();
    await current(input, who);
    await authorized(who);
    const result = await db
      .prepare(
        `UPDATE broadcast_capture_sessions AS s SET lease_until=?,bound_event_version=?,version=version+1,updated_at=?
      WHERE s.id=? AND s.version=? AND s.initiated_by=? AND s.status IN ('reserved','capturing') AND s.lease_until>? AND ${OWNER} AND ${BINDING}`,
      )
      .bind(
        lease(),
        input.eventVersion,
        instant(),
        input.sessionId,
        input.version,
        who.actor,
        instant(),
        who.actor,
        input.eventVersion,
        instant(),
      )
      .run();
    if (Number(result.meta.changes) !== 1) fail("CAPTURE_CURRENT_BINDING_LOST");
    const updated = await read(input.sessionId);
    await authorized(who);
    return publicReceipt(updated);
  }
  async function verifiedBytes(session: CaptureSession, row: Receipt) {
    if (
      typeof row.file !== "string" ||
      !/^segments\/\d{8}\.bin$/.test(row.file) ||
      !positive(row.byteSize) ||
      row.byteSize > MAX_SEGMENT
    )
      fail("CAPTURE_SEGMENT_INVALID");
    let bytes: Uint8Array;
    try {
      bytes = await deps.readSegment(session, row.file);
    } catch {
      fail("CAPTURE_SEGMENT_UNAVAILABLE");
    }
    if (
      !(bytes instanceof Uint8Array) ||
      bytes.byteLength !== row.byteSize ||
      (await sha256Hex(Uint8Array.from(bytes).buffer)) !== row.sha256
    )
      fail("CAPTURE_SEGMENT_CHECKSUM_MISMATCH");
  }
  async function accept(
    input: Mutation & { receiptIndex: number },
    recovery = false,
    expectedAuthority?: Authority,
  ) {
    const who = await authorized(expectedAuthority);
    if (!positive(input.receiptIndex) || input.receiptIndex > 65536)
      fail("CAPTURE_RECEIPT_INVALID");
    if (!positive(input.version) || !positive(input.eventVersion)) fail("CAPTURE_VERSION_INVALID");
    const session = await read(input.sessionId);
    if (input.receiptIndex > session.last_receipt_index) await current(input, who, recovery);
    let receiptBytes: Uint8Array;
    try {
      receiptBytes = await deps.readReceipt(session, input.receiptIndex);
    } catch {
      fail("CAPTURE_RECEIPT_UNAVAILABLE");
    }
    const row = await decodeBroadcastCaptureReceipt(receiptBytes);
    if (input.receiptIndex <= session.last_receipt_index) {
      const old = await db
        .prepare(
          "SELECT receipt_sha256,session_version,event_version FROM broadcast_capture_receipts WHERE session_id=? AND receipt_index=?",
        )
        .bind(session.id, input.receiptIndex)
        .first<{ receipt_sha256: string; session_version: number; event_version: number }>();
      if (
        !old ||
        old.receipt_sha256 !== row.receiptSha256 ||
        old.event_version !== input.eventVersion ||
        ![old.session_version, session.version].includes(input.version) ||
        (!recovery && session.initiated_by !== who.actor)
      )
        fail("CAPTURE_RECEIPT_CONFLICT");
      if (row.kind === "original_segment") await verifiedBytes(session, row);
      await authorized(who);
      return {
        ...publicReceipt(await read(session.id)),
        replayed: true,
        forwardingAuthorized: false,
      };
    }
    await current(input, who, recovery);
    const last = await db
      .prepare("SELECT kind FROM broadcast_capture_receipts WHERE session_id=? AND receipt_index=?")
      .bind(session.id, session.last_receipt_index)
      .first<{ kind: string }>();
    if (last && ["source_eof", "interrupted"].includes(last.kind)) fail("CAPTURE_RECEIPT_CLOSED");
    if (
      input.receiptIndex !== session.last_receipt_index + 1 ||
      row.previousReceiptSha256 !== session.receipt_head_sha256 ||
      session.status === "source_eof"
    )
      fail("CAPTURE_RECEIPT_CONFLICT");
    let next = session.next_segment,
      retained = session.retained_bytes,
      acknowledged = session.acknowledged_bytes;
    if (session.last_receipt_index === 0) {
      if (
        row.kind !== "capture_started" ||
        row.contextSha256 !== session.context_sha256 ||
        !positive(row.segmentBytes) ||
        row.segmentBytes > MAX_SEGMENT ||
        !positive(row.maxBytes) ||
        row.maxBytes > MAX_BYTES ||
        typeof row.forwardingEnabled !== "boolean" ||
        typeof row.startedAt !== "string" ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?\+00:00$/.test(row.startedAt)
      )
        fail("CAPTURE_HEADER_INVALID");
    } else {
      const first = await db
        .prepare(
          "SELECT body_json FROM broadcast_capture_receipts WHERE session_id=? AND receipt_index=1",
        )
        .bind(session.id)
        .first<{ body_json: string }>();
      if (!first) fail("CAPTURE_RECEIPT_MISSING");
      const header = JSON.parse(first.body_json) as Receipt;
      if (row.kind === "original_segment") {
        if (header.forwardingEnabled && retained !== acknowledged)
          fail("CAPTURE_FORWARD_AMBIGUOUS");
        if (
          row.sequence !== next ||
          row.offset !== retained ||
          row.file !== "segments/" + String(next).padStart(8, "0") + ".bin" ||
          !positive(row.byteSize) ||
          row.byteSize > Number(header.segmentBytes) ||
          retained + row.byteSize > Number(header.maxBytes) ||
          typeof row.sha256 !== "string" ||
          !HASH.test(row.sha256)
        )
          fail("CAPTURE_SEGMENT_INVALID");
        await verifiedBytes(session, row);
        retained += row.byteSize;
        next++;
      } else if (row.kind === "forward_acknowledged") {
        if (
          !header.forwardingEnabled ||
          acknowledged === retained ||
          row.sequence !== next - 1 ||
          row.forwardedBytes !== retained
        )
          fail("CAPTURE_FORWARD_RECEIPT_INVALID");
        acknowledged = retained;
      } else if (row.kind === "source_eof" || row.kind === "interrupted") {
        if (
          row.retainedBytes !== retained ||
          row.forwardedBytes !== acknowledged ||
          !Number.isSafeInteger(row.segments) ||
          ![next - 1, ...(row.kind === "interrupted" ? [next] : [])].includes(
            Number(row.segments),
          ) ||
          (row.kind === "source_eof" && header.forwardingEnabled && retained !== acknowledged)
        )
          fail("CAPTURE_FOOTER_INVALID");
      } else fail("CAPTURE_RECEIPT_INVALID");
    }
    await authorized(who);
    const observedAt = instant(),
      status =
        row.kind === "source_eof"
          ? "source_eof"
          : recovery || row.kind === "interrupted"
            ? "interrupted"
            : "capturing";
    const mode = recovery ? "recovery" : "live";
    try {
      const result = await db
        .prepare(
          `INSERT INTO broadcast_capture_receipts
        (session_id,receipt_index,session_version,event_version,kind,mode,previous_sha256,receipt_sha256,body_json,
         result_status,next_segment,retained_bytes,acknowledged_bytes,observed_by,observed_at)
        SELECT s.id,?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM broadcast_capture_sessions s
        WHERE s.id=? AND s.version=? AND s.last_receipt_index=? AND ${OWNER}
        ${recovery ? "" : `AND s.initiated_by=? AND s.lease_until>? AND ${BINDING}`}`,
        )
        .bind(
          input.receiptIndex,
          session.version,
          input.eventVersion,
          row.kind,
          mode,
          row.previousReceiptSha256,
          row.receiptSha256,
          canonical(row),
          status,
          next,
          retained,
          acknowledged,
          who.actor,
          observedAt,
          session.id,
          session.version,
          session.last_receipt_index,
          who.actor,
          ...(recovery ? [] : [who.actor, observedAt, input.eventVersion, observedAt]),
        )
        .run();
      if (Number(result.meta.changes) !== 1) fail("CAPTURE_SESSION_STALE");
    } catch (reason) {
      if (reason instanceof Error && reason.message === "CAPTURE_SESSION_STALE") throw reason;
      fail("CAPTURE_RECEIPT_NOT_COMMITTED");
    }
    const result = await read(session.id);
    await authorized(who);
    return { ...publicReceipt(result), replayed: false, forwardingAuthorized: false };
  }
  async function recoverAvailablePrefix(input: Mutation) {
    const who = await authorized(),
      session = await current(input, who, true);
    let boundary: { completeReceipts: number; uncommittedJournalTail: boolean };
    try {
      boundary = await deps.readJournalBoundary(session);
    } catch {
      fail("CAPTURE_JOURNAL_UNAVAILABLE");
    }
    if (
      !positive(boundary.completeReceipts) ||
      boundary.completeReceipts > 65536 ||
      boundary.completeReceipts < session.last_receipt_index ||
      typeof boundary.uncommittedJournalTail !== "boolean"
    )
      fail("CAPTURE_NO_VERIFIED_PREFIX");
    if (boundary.uncommittedJournalTail) {
      let tail: Uint8Array;
      try {
        tail = await deps.readReceipt(session, boundary.completeReceipts);
      } catch {
        fail("CAPTURE_RECEIPT_UNAVAILABLE");
      }
      const last = await decodeBroadcastCaptureReceipt(tail);
      if (["source_eof", "interrupted"].includes(last.kind)) fail("CAPTURE_RECEIPT_CLOSED");
    }
    let latest = publicReceipt(session);
    for (let index = 1; index <= boundary.completeReceipts; index++) {
      await authorized(who);
      const old = await db
        .prepare(
          "SELECT event_version FROM broadcast_capture_receipts WHERE session_id=? AND receipt_index=?",
        )
        .bind(session.id, index)
        .first<{ event_version: number }>();
      latest = await accept(
        {
          sessionId: session.id,
          version: latest.version,
          eventVersion: old?.event_version ?? latest.eventVersion,
          receiptIndex: index,
        },
        true,
        who,
      );
    }
    await authorized(who);
    return {
      ...latest,
      uncommittedJournalTail: boundary.uncommittedJournalTail,
      verificationScope: "committed_prefix_only",
      forwardingOutcome:
        boundary.uncommittedJournalTail ||
        latest.retainedBytes !== latest.localSinkAcknowledgedBytes
          ? "ambiguous"
          : "local_receipts_only",
      forwardingAuthorized: false,
    };
  }
  async function interrupt(input: Mutation) {
    const who = await authorized();
    await current(input, who, true);
    await authorized(who);
    const result = await db
      .prepare(
        `UPDATE broadcast_capture_sessions AS s SET status='interrupted',version=version+1,updated_at=?
      WHERE s.id=? AND s.version=? AND s.status IN ('reserved','capturing') AND ${OWNER}`,
      )
      .bind(instant(), input.sessionId, input.version, who.actor)
      .run();
    if (Number(result.meta.changes) !== 1) fail("CAPTURE_SESSION_STALE");
    const updated = await read(input.sessionId);
    await authorized(who);
    return publicReceipt(updated);
  }
  return {
    claim,
    inspect,
    validateCurrent,
    executionBinding,
    heartbeat,
    recoverAvailablePrefix,
    acceptReceipt: (input: Mutation & { receiptIndex: number }) => accept(input),
    recoverReceipt: (input: Mutation & { receiptIndex: number }) => accept(input, true),
    interrupt,
  };
}

/** Actual request authority; private storage/transport composition remains explicit. */
export function broadcastCaptureForRequest(request: Request, storage: CaptureStorage) {
  return createBroadcastCaptureCoordinator({
    ...storage,
    db: getD1(),
    authorize: async () => {
      const auth = await requireStudioOwner(request, { sameOrigin: true });
      if (auth.response) fail("CAPTURE_OWNER_REQUIRED");
      return { actor: auth.actor, organizationId: auth.organizationId };
    },
  });
}

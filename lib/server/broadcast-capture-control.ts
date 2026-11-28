import { logError } from "./log";
import { sha256Hex } from "./crypto";
import { getD1 } from "../../db";
import { createBroadcastCaptureBridge } from "./broadcast-capture-bridge";
import { startBroadcast, stopAndVerifyBroadcast } from "./broadcast-control";
import type { CaptureSession } from "./broadcast-original-capture";

type Dependencies = { db: ReturnType<typeof getD1>; bucket: R2Bucket; actor: string };
/** Queue only an already reserved exact owner start operation. No provider IO. */
export async function queueBroadcastCaptureStart(deps: Dependencies, eventId: string, key: string) {
  const row = await deps.db
    .prepare(
      `SELECT e.version,o.id FROM broadcast_events e JOIN broadcast_operation_claims o ON o.event_id=e.id
    WHERE e.id=? AND e.organization_id='org_tngo' AND e.channel_id='channel_tngo_originals' AND e.status='starting'
      AND e.active_operation_key=? AND o.idempotency_key=? AND o.created_by=? AND o.outcome_status='claimed' AND o.action='start'`,
    )
    .bind(eventId, key, key, deps.actor)
    .first<{ version: number; id: string }>();
  if (!row) throw Error("CAPTURE_START_NOT_AVAILABLE");
  return createBroadcastCaptureBridge(deps).claim({
    eventId,
    eventVersion: row.version,
    startClaimId: row.id,
    container: "video/x-flv",
    idempotencyKey: key,
  });
}
export async function pendingBroadcastCapture(deps: Dependencies) {
  const rows = await deps.db
    .prepare(
      `SELECT s.* FROM broadcast_capture_sessions s JOIN organization_memberships m
    ON m.organization_id=s.organization_id AND m.user_email=s.initiated_by
    WHERE s.organization_id='org_tngo' AND s.initiated_by=? AND s.status='reserved' AND s.last_receipt_index=0
      AND s.lease_until>? AND m.status='active' AND m.role IN ('owner','platform_owner') ORDER BY s.created_at LIMIT 1`,
    )
    .bind(deps.actor, new Date().toISOString())
    .all<CaptureSession>();
  if (!rows.results.length) return { reservation: null };
  const s = rows.results[0],
    bridge = createBroadcastCaptureBridge(deps);
  await bridge.validateCurrent({ sessionId: s.id, eventVersion: s.bound_event_version });
  const receipt = await bridge.inspect(s.id);
  return {
    reservation: {
      ...receipt,
      replayed: false,
      context: {
        organizationId: s.organization_id,
        channelId: s.channel_id,
        eventId: s.event_id,
        eventVersion: s.source_event_version,
        providerInputId: s.provider_input_id,
        sourceSessionId: s.id,
        sourceKind: "encoder_ingress",
        container: s.container,
      },
    },
  };
}
/** Provider start is delayed until exact original bytes have accepted custody.
 * Awaited provider IO is followed by an atomic current-authority/snapshot check.
 * A failure disables the attempted transport and does not replay a start. */
export async function completeBroadcastCaptureStart(
  deps: Dependencies,
  input: { sessionId: string; eventVersion: number },
) {
  const bridge = createBroadcastCaptureBridge(deps),
    binding = await bridge.executionBinding(input);
  const session = await deps.db
    .prepare("SELECT * FROM broadcast_capture_sessions WHERE id=?")
    .bind(input.sessionId)
    .first<CaptureSession>();
  if (!session || session.initiated_by !== deps.actor) throw Error("CAPTURE_OWNER_REQUIRED");
  const event = await deps.db
    .prepare(
      "SELECT status,version,destination_ids_json AS destinations FROM broadcast_events WHERE id=?",
    )
    .bind(session.event_id)
    .first<{ status: string; version: number; destinations: string }>();
  if (event?.status === "forwarding")
    return bridge.heartbeat({
      sessionId: session.id,
      version: session.version,
      eventVersion: event.version,
    });
  if (
    !event ||
    event.status !== "starting" ||
    event.version !== input.eventVersion ||
    !binding.segment
  )
    throw Error("CAPTURE_START_NOT_AVAILABLE");
  const outputs = await deps.db
    .prepare(
      `SELECT d.id,s.cloudflare_output_id AS uid FROM broadcast_event_destinations s JOIN broadcast_destinations d ON d.id=s.destination_id
    WHERE s.event_id=? AND s.status='prepared' AND d.active_event_id=? AND d.active_operation_key=? AND d.status<>'revoked'
      AND d.configuration_version=s.destination_version AND d.secret_id=s.secret_id AND d.secret_version=s.secret_version
      AND EXISTS(SELECT 1 FROM channel_secret_versions k WHERE k.id=d.secret_id AND k.destroyed_at IS NULL AND k.ciphertext IS NOT NULL
        AND (k.expires_at IS NULL OR k.expires_at>?)) ORDER BY d.id`,
    )
    .bind(session.event_id, session.event_id, session.start_claim_key, new Date().toISOString())
    .all<{ id: string; uid: string }>();
  const expected = JSON.parse(event.destinations) as string[];
  if (
    !outputs.results.length ||
    outputs.results.length !== expected.length ||
    outputs.results.some((r, i) => !r.uid || r.id !== [...expected].sort()[i])
  )
    throw Error("CAPTURE_DESTINATION_BINDING_LOST");
  await bridge.executionBinding(input);
  const uids = outputs.results.map((r) => r.uid);
  // One durable attempt per session. A lost response/crash leaves pending;
  // concurrent callers and retries cannot re-enable provider transport.
  await deps.db
    .prepare(
      `INSERT INTO broadcast_capture_control_attempts
    (session_id,event_id,start_claim_id,event_version,receipt_index,receipt_sha256,initiated_by,status,created_at)
    VALUES (?,?,?,?,?,?,?,'pending',?)`,
    )
    .bind(
      session.id,
      session.event_id,
      session.start_claim_id,
      event.version,
      binding.receiptIndex,
      binding.receiptSha256,
      deps.actor,
      new Date().toISOString(),
    )
    .run();
  try {
    await startBroadcast(session.provider_input_id, uids);
    await bridge.executionBinding(input);
    const db = deps.db,
      now = new Date().toISOString();
    // Guard statement aborts the entire D1 batch on a changed snapshot.
    await db.batch([
      db
        .prepare(
          `SELECT CASE WHEN EXISTS(SELECT 1 FROM broadcast_events e JOIN broadcast_capture_sessions s ON s.event_id=e.id
        JOIN organization_memberships m ON m.organization_id=e.organization_id AND m.user_email=s.initiated_by
        WHERE s.id=? AND s.initiated_by=? AND s.status='capturing' AND s.receipt_head_sha256=? AND s.lease_until>?
          AND EXISTS(SELECT 1 FROM broadcast_capture_control_attempts a WHERE a.session_id=s.id AND a.status='pending' AND a.receipt_sha256=s.receipt_head_sha256)
          AND EXISTS(SELECT 1 FROM channel_secret_versions k WHERE k.id=s.ingest_secret_id AND k.destroyed_at IS NULL AND k.ciphertext IS NOT NULL AND (k.expires_at IS NULL OR k.expires_at>s.updated_at))
          AND EXISTS(SELECT 1 FROM channels ch WHERE ch.id=s.channel_id AND ch.publishing_status='active')
          AND e.version=? AND e.status='starting' AND e.active_operation_key=s.start_claim_key AND m.status='active' AND m.role IN ('owner','platform_owner')
          AND (SELECT COUNT(*) FROM broadcast_destinations d JOIN broadcast_event_destinations a ON a.destination_id=d.id AND a.event_id=e.id
            JOIN channel_secret_versions k ON k.id=d.secret_id
            WHERE d.active_event_id=e.id AND d.active_operation_key=s.start_claim_key AND d.status<>'revoked' AND a.status='prepared'
              AND d.configuration_version=a.destination_version AND d.secret_id=a.secret_id AND d.secret_version=a.secret_version
              AND k.destroyed_at IS NULL AND k.ciphertext IS NOT NULL AND (k.expires_at IS NULL OR k.expires_at>?))=?)
        THEN 1 ELSE json('capture binding lost') END`,
        )
        .bind(
          session.id,
          deps.actor,
          binding.receiptSha256,
          now,
          event.version,
          now,
          expected.length,
        ),
      db
        .prepare(
          "UPDATE broadcast_events SET status='forwarding',active_operation_key=NULL,active_operation_action=NULL,active_operation_from_version=NULL,version=version+1,updated_by=?,updated_at=? WHERE id=? AND version=?",
        )
        .bind(deps.actor, now, session.event_id, event.version),
      db
        .prepare(
          "UPDATE broadcast_event_destinations SET status='forwarding',version=version+1,updated_at=? WHERE event_id=?",
        )
        .bind(now, session.event_id),
      db
        .prepare(
          "UPDATE broadcast_destinations SET status='forwarding',forwarding_event_id=?,active_operation_key=NULL,version=version+1,updated_by=?,updated_at=? WHERE active_event_id=? AND active_operation_key=?",
        )
        .bind(session.event_id, deps.actor, now, session.event_id, session.start_claim_key),
      db
        .prepare(
          "UPDATE broadcast_operation_claims SET outcome_status='completed',completed_at=? WHERE id=? AND outcome_status='claimed'",
        )
        .bind(now, session.start_claim_id),
      db
        .prepare(
          "UPDATE broadcast_capture_control_attempts SET status='completed',completed_at=? WHERE session_id=? AND status='pending'",
        )
        .bind(now, session.id),
    ]);
    const latest = await bridge.inspect(session.id);
    return bridge.heartbeat({
      sessionId: session.id,
      version: latest.version,
      eventVersion: event.version + 1,
    });
  } catch (error) {
    if (!(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError")))
      logError("studio.capture.compensate", error);

    // A failed bookkeeping write must never skip provider compensation.
    try {
      await deps.db
        .prepare(
          "UPDATE broadcast_capture_control_attempts SET status='uncertain',completed_at=? WHERE session_id=? AND status='pending'",
        )
        .bind(new Date().toISOString(), session.id)
        .run();
    } catch (error) {
      if (!(
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "SyntaxError")
      ))
        logError("studio.capture.update-attempt", error);

      /* Pending remains a non-replayable durable attempt. */
    }
    let stopped = false;
    try {
      await stopAndVerifyBroadcast(session.provider_input_id, uids);
      stopped = true;
    } catch (error) {
      if (!(
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "SyntaxError")
      ))
        logError("studio.capture.stop", error);

      /* Preserve uncertainty for explicit owner reconciliation. */
    }
    try {
      await deps.db
        .prepare(
          `UPDATE broadcast_events SET status='stop_pending',active_operation_key=NULL,active_operation_action=NULL,active_operation_from_version=NULL,
        version=version+1,updated_by=?,updated_at=? WHERE id=? AND cloudflare_input_id=? AND ingest_secret_id=?
        AND ((version=? AND status='starting' AND active_operation_key=?) OR (version=? AND status='forwarding' AND active_operation_key IS NULL))`,
        )
        .bind(
          deps.actor,
          new Date().toISOString(),
          session.event_id,
          session.provider_input_id,
          session.ingest_secret_id,
          event.version,
          session.start_claim_key,
          event.version + 1,
        )
        .run();
    } catch (error) {
      if (!(
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "SyntaxError")
      ))
        logError("studio.capture.reconcile", error);

      /* Do not overwrite a newer event or report completion on DB loss. */
    }
    try {
      await deps.db
        .prepare(
          `UPDATE broadcast_destinations SET active_operation_key=NULL,status='stop_pending',version=version+1,updated_by=?,updated_at=?
        WHERE active_event_id=? AND active_operation_key=? AND EXISTS(SELECT 1 FROM broadcast_events e WHERE e.id=? AND e.status='stop_pending'
          AND e.version IN (?,?) AND e.cloudflare_input_id=?)`,
        )
        .bind(
          deps.actor,
          new Date().toISOString(),
          session.event_id,
          session.start_claim_key,
          session.event_id,
          event.version + 1,
          event.version + 2,
          session.provider_input_id,
        )
        .run();
    } catch (error) {
      if (!(
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "SyntaxError")
      ))
        logError("studio.capture.update-reservation", error);

      /* A write outage leaves reservations visible for operator recovery. */
    }
    if (!stopped) throw Error("CAPTURE_START_STOP_UNVERIFIED");
    throw Error("CAPTURE_START_REJECTED");
  }
}

/** Owner stop also works while the retained-original start is waiting for input.
 * Interrupt authority first; retain all local/remote originals, then verify stop. */
export async function stopQueuedBroadcastCapture(
  deps: Dependencies,
  input: { eventId: string; version: number; key: string; digest: string; sessionId?: string },
) {
  const bridge = createBroadcastCaptureBridge(deps),
    db = deps.db;
  const session = await db
    .prepare(
      `SELECT s.* FROM broadcast_capture_sessions s JOIN broadcast_events e ON e.id=s.event_id
    WHERE e.id=? AND e.organization_id='org_tngo' AND e.version=?
      AND ((e.status='starting' AND e.active_operation_key=s.start_claim_key) OR (e.status='forwarding' AND e.active_operation_key IS NULL))
      AND (? IS NULL OR s.id=?) AND s.status IN ('reserved','capturing','interrupted','source_eof')
      AND NOT EXISTS(SELECT 1 FROM broadcast_operation_claims newer WHERE newer.event_id=e.id AND newer.action='start' AND newer.id<>s.start_claim_id AND newer.expected_event_version>=s.start_claim_event_version)
      ORDER BY s.created_at DESC LIMIT 1`,
    )
    .bind(input.eventId, input.version, input.sessionId ?? null, input.sessionId ?? null)
    .first<CaptureSession>();
  if (!session) throw Error("CAPTURE_STOP_NOT_AVAILABLE");
  const current = await bridge.inspect(session.id);
  if (!["interrupted", "source_eof"].includes(current.status))
    await bridge.interrupt({
      sessionId: session.id,
      version: current.version,
      eventVersion: current.eventVersion,
    });
  const outputs = await db
    .prepare(
      "SELECT cloudflare_output_id AS uid FROM broadcast_event_destinations WHERE event_id=?",
    )
    .bind(session.event_id)
    .all<{ uid: string }>();
  await stopAndVerifyBroadcast(
    session.provider_input_id,
    outputs.results.map((o) => o.uid).filter(Boolean),
  );
  const now = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        `SELECT CASE WHEN EXISTS(SELECT 1 FROM broadcast_events e JOIN broadcast_capture_sessions s ON s.event_id=e.id
      JOIN organization_memberships m ON m.organization_id=e.organization_id AND m.user_email=?
      WHERE e.id=? AND e.version=?
      AND ((e.status='starting' AND e.active_operation_key=s.start_claim_key) OR (e.status='forwarding' AND e.active_operation_key IS NULL))
      AND s.id=? AND s.status IN ('interrupted','source_eof')
      AND m.status='active' AND m.role IN ('owner','platform_owner')) THEN 1 ELSE json('capture stop binding lost') END`,
      )
      .bind(deps.actor, session.event_id, input.version, session.id),
    db
      .prepare(
        "UPDATE broadcast_events SET status='stopped',active_operation_key=NULL,active_operation_action=NULL,active_operation_from_version=NULL,provider_evidence_at=?,version=version+1,updated_by=?,updated_at=? WHERE id=? AND version=?",
      )
      .bind(now, deps.actor, now, session.event_id, input.version),
    db
      .prepare(
        "UPDATE broadcast_event_destinations SET status='disabled',version=version+1,updated_at=? WHERE event_id=? AND status<>'revoked'",
      )
      .bind(now, session.event_id),
    db
      .prepare(
        "UPDATE broadcast_destinations SET status=CASE WHEN status='revoked' THEN status ELSE 'disabled' END,active_event_id=NULL,active_operation_key=NULL,forwarding_event_id=NULL,version=version+1,updated_by=?,updated_at=? WHERE active_event_id=?",
      )
      .bind(deps.actor, now, session.event_id),
    db
      .prepare(
        "UPDATE broadcast_operation_claims SET outcome_status='uncertain',completed_at=? WHERE id=? AND outcome_status='claimed'",
      )
      .bind(now, session.start_claim_id),
    db
      .prepare(
        "INSERT INTO broadcast_operation_claims (id,idempotency_key,organization_id,event_id,action,expected_event_version,request_sha256,outcome_status,created_by,created_at,completed_at) VALUES (?,?,'org_tngo',?,'stop',?,?,'completed',?,?,?)",
      )
      .bind(
        `broadcast_claim_${crypto.randomUUID()}`,
        input.key,
        session.event_id,
        input.version,
        input.digest,
        deps.actor,
        now,
        now,
      ),
  ]);
  return { event: { id: session.event_id, status: "stopped", version: input.version + 1 } };
}

/** Machine cleanup is pinned to its own exact capture and latest start claim.
 * It cannot stop another session after a late or duplicated runtime response. */
export async function stopDispatchedBroadcastCapture(deps: Dependencies, sessionId: string) {
  const bridge = createBroadcastCaptureBridge(deps);
  await bridge.inspect(sessionId);
  const session = await deps.db
    .prepare(
      `SELECT s.*,e.version AS current_event_version FROM broadcast_capture_sessions s JOIN broadcast_events e ON e.id=s.event_id
    WHERE s.id=? AND s.initiated_by=? AND e.organization_id='org_tngo' AND e.channel_id=s.channel_id
      AND e.cloudflare_input_id=s.provider_input_id AND e.ingest_secret_id=s.ingest_secret_id AND e.ingest_secret_version=s.ingest_secret_version
      AND NOT EXISTS(SELECT 1 FROM broadcast_operation_claims newer WHERE newer.event_id=e.id AND newer.action='start' AND newer.id<>s.start_claim_id AND newer.expected_event_version>=s.start_claim_event_version)`,
    )
    .bind(sessionId, deps.actor)
    .first<CaptureSession & { current_event_version: number }>();
  if (!session) throw Error("CAPTURE_STOP_BINDING_LOST");
  const alreadyStopped = await deps.db
    .prepare(
      `SELECT e.id FROM broadcast_events e WHERE e.id=? AND e.status='stopped'
    AND e.provider_evidence_at IS NOT NULL AND EXISTS(SELECT 1 FROM broadcast_operation_claims c WHERE c.event_id=e.id AND c.action='stop'
      AND c.outcome_status='completed' AND c.expected_event_version>=? AND c.completed_at=e.provider_evidence_at)`,
    )
    .bind(session.event_id, session.source_event_version)
    .first();
  if (alreadyStopped) return { ...(await bridge.inspect(session.id)), transportStopped: true };
  const key = "capture_dispatch_stop_" + session.id;
  const existing = await deps.db
    .prepare(
      "SELECT outcome_status FROM broadcast_operation_claims WHERE event_id=? AND created_by=? AND idempotency_key=?",
    )
    .bind(session.event_id, deps.actor, key)
    .first<{ outcome_status: string }>();
  if (existing?.outcome_status !== "completed") {
    const digest = await sha256Hex(
      JSON.stringify({
        eventId: session.event_id,
        action: "stop",
        expectedVersion: session.current_event_version,
      }),
    );
    await stopQueuedBroadcastCapture(deps, {
      eventId: session.event_id,
      version: session.current_event_version,
      key,
      digest,
      sessionId: session.id,
    });
  }
  return { ...(await bridge.inspect(session.id)), transportStopped: true };
}

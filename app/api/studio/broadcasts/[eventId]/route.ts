import { env } from "cloudflare:workers";
import {
  queueBroadcastCaptureStart,
  stopQueuedBroadcastCapture,
} from "../../../../../lib/server/broadcast-capture-control";
import { getD1 } from "../../../../../db";
import {
  assertDestinationPolicy,
  nextBroadcastStatus,
  type BroadcastAction,
  type BroadcastStatus,
} from "../../../../../lib/domain/broadcast-control";
import { channelAuditStatement, readBoundedJson } from "../../../../../lib/server/brand-studio";
import {
  provisionBroadcast,
  startBroadcast,
  stopAndVerifyBroadcast,
} from "../../../../../lib/server/broadcast-control";
import {
  channelSecretInsertStatement,
  prepareChannelSecret,
  readChannelSecret,
} from "../../../../../lib/server/channel-secret-store";
import {
  listStreamLiveInputs,
  listStreamLiveOutputs,
} from "../../../../../lib/server/cloudflare-stream";
import { sha256Hex } from "../../../../../lib/server/crypto";
import { apiError } from "../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../lib/server/studio";

type Context = { params: Promise<{ eventId: string }> };
type Input = { action?: BroadcastAction; version?: number; idempotencyKey?: string };
type EventRow = {
  id: string;
  channelId: string;
  title: string;
  sourceType: "live_encoder" | "prerecorded_programme";
  contentPolicy: "general" | "firearm_handling";
  status: BroadcastStatus | "provisioning" | "starting";
  playoutReady: number;
  inputUid: string | null;
  ingestSecretId: string | null;
  version: number;
  activeKey: string | null;
  allocationKey: string | null;
};
type DestinationRow = {
  id: string;
  provider: string;
  secretId: string;
  secretVersion: number;
  destinationVersion: number;
  outputUid: string | null;
  status: string;
  currentVersion: number;
  policyAcknowledged: number;
};

export async function POST(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { eventId } = await context.params;
  try {
    const input = await readBoundedJson<Input>(request);
    if (
      !new Set(["prepare", "arm", "start", "stop", "reconcile"]).has(input.action ?? "") ||
      !Number.isSafeInteger(input.version) ||
      Number(input.version) < 1 ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(input.idempotencyKey ?? "") ||
      Object.keys(input).some(
        (field) => !new Set(["action", "version", "idempotencyKey"]).has(field),
      )
    )
      throw new Error("BROADCAST_ACTION_INVALID");
    const action = input.action as BroadcastAction,
      expectedVersion = input.version as number,
      key = input.idempotencyKey as string;
    const digest = await sha256Hex(JSON.stringify({ eventId, action, expectedVersion }));
    const replay = await operationReplay(auth.actor, key, digest);
    if (replay) return Response.json(replay, { headers: { "cache-control": "private, no-store" } });
    const { event, destinations } = await loadExactEvent(eventId);
    if (
      event.activeKey &&
      event.status === "starting" &&
      action === "stop" &&
      env.TNGO_BROADCAST_CAPTURE_ENABLED === "true"
    ) {
      const stopped = await stopQueuedBroadcastCapture(
        { db: getD1(), bucket: env.BUCKET, actor: auth.actor },
        { eventId: event.id, version: expectedVersion, key, digest },
      );
      await (
        await channelAuditStatement(getD1(), {
          actor: auth.actor,
          actorRole: "owner",
          channelId: event.channelId,
          action: "broadcast.stop",
          entityType: "broadcast_event",
          entityId: event.id,
          request,
          payload: { operationKey: key, providerVerified: true },
        })
      ).run();
      return Response.json(stopped, { headers: { "cache-control": "private, no-store" } });
    }
    if (event.activeKey) throw new Error("BROADCAST_OPERATION_MANUAL_VERIFICATION_REQUIRED");
    if (event.version !== expectedVersion) throw new Error("BROADCAST_EVENT_STALE");
    validateAction(event, destinations, action);
    await reserveOperation(event, destinations, action, key, digest, auth.actor);
    try {
      if (action === "prepare") await prepare(event, destinations, key, auth.actor);
      else if (action === "arm")
        await finish(event.id, key, "armed", auth.actor, destinations.length);
      else if (action === "start") await start(event, destinations, key, auth.actor);
      else if (action === "stop") await stop(event, destinations, key, auth.actor);
      else await reconcile(event, destinations, key, auth.actor);
    } catch (reason) {
      const failureCode = reason instanceof Error ? reason.message : "";
      await markFailure(
        event.id,
        key,
        failureCode.startsWith("BROADCAST_STOP") || failureCode === "BROADCAST_ROLLBACK_INCOMPLETE"
          ? "stop_pending"
          : "uncertain",
        auth.actor,
      );
      throw reason;
    }
    const updated = await getD1()
      .prepare("SELECT status,version FROM broadcast_events WHERE id=?")
      .bind(event.id)
      .first();
    await (
      await channelAuditStatement(getD1(), {
        actor: auth.actor,
        actorRole: "owner",
        channelId: event.channelId,
        action: `broadcast.${action}`,
        entityType: "broadcast_event",
        entityId: event.id,
        request,
        payload: {
          operationKey: key,
          providerVerified: action === "stop" || action === "reconcile",
        },
      })
    ).run();
    return Response.json(
      { event: { id: event.id, ...updated } },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const code = reason instanceof Error ? reason.message : "BROADCAST_ACTION_FAILED";
    return apiError(
      code,
      message(code),
      code.includes("STALE") || code.includes("CONFLICT") || code.includes("BUSY") ? 409 : 400,
    );
  }
}

async function operationReplay(actor: string, key: string, digest: string) {
  const row = await getD1()
    .prepare(
      "SELECT request_sha256 AS digest,outcome_status AS outcome,event_id AS eventId FROM broadcast_operation_claims WHERE organization_id='org_tngo' AND created_by=? AND idempotency_key=? LIMIT 1",
    )
    .bind(actor, key)
    .first<{ digest: string; outcome: string; eventId: string }>();
  if (!row) return null;
  if (row.digest !== digest) throw new Error("BROADCAST_IDEMPOTENCY_CONFLICT");
  const event = await getD1()
    .prepare(
      "SELECT id,status,version FROM broadcast_events WHERE id=? AND organization_id='org_tngo'",
    )
    .bind(row.eventId)
    .first();
  return { event, replayed: true, operationOutcome: row.outcome };
}

async function loadExactEvent(id: string) {
  const db = getD1();
  const event = await db
    .prepare(
      `SELECT id,channel_id AS channelId,title,source_type AS sourceType,content_policy AS contentPolicy,status,playout_ready AS playoutReady,cloudflare_input_id AS inputUid,ingest_secret_id AS ingestSecretId,version,active_operation_key AS activeKey,provider_allocation_key AS allocationKey FROM broadcast_events WHERE id=? AND organization_id='org_tngo' AND channel_id='channel_tngo_originals' LIMIT 1`,
    )
    .bind(id)
    .first<EventRow>();
  if (!event) throw new Error("BROADCAST_EVENT_NOT_FOUND");
  const destinations = await db
    .prepare(
      `SELECT d.id,d.provider,d.secret_id AS secretId,d.secret_version AS secretVersion,s.destination_version AS destinationVersion,s.cloudflare_output_id AS outputUid,s.status,d.version AS currentVersion,d.policy_acknowledged AS policyAcknowledged FROM broadcast_event_destinations s JOIN broadcast_destinations d ON d.id=s.destination_id AND d.organization_id='org_tngo' AND d.channel_id=? AND d.configuration_version=s.destination_version AND d.secret_id=s.secret_id AND d.secret_version=s.secret_version WHERE s.event_id=? ORDER BY d.id`,
    )
    .bind(event.channelId, id)
    .all<DestinationRow>();
  const expected = JSON.parse(
    String(
      (
        await db
          .prepare("SELECT destination_ids_json AS ids FROM broadcast_events WHERE id=?")
          .bind(id)
          .first<{ ids: string }>()
      )?.ids ?? "[]",
    ),
  ) as string[];
  if (
    destinations.results.length !== expected.length ||
    destinations.results.some((row, index) => row.id !== [...expected].sort()[index])
  )
    throw new Error("BROADCAST_DESTINATION_SNAPSHOT_INVALID");
  return { event, destinations: destinations.results };
}

function validateAction(event: EventRow, destinations: DestinationRow[], action: BroadcastAction) {
  const normalized =
    event.status === "provisioning" || event.status === "starting" ? "error" : event.status;
  nextBroadcastStatus({
    status: normalized,
    action,
    sourceType: event.sourceType,
    playoutReady: Boolean(event.playoutReady),
    destinationCount: destinations.length,
    policyAcknowledged: destinations.every((row) => Boolean(row.policyAcknowledged)),
  });
  for (const row of destinations) {
    if (
      row.status === "revoked" ||
      (action !== "reconcile" && ["error", "stop_pending"].includes(row.status))
    )
      throw new Error("BROADCAST_DESTINATION_UNAVAILABLE");
    assertDestinationPolicy(row.provider, event.contentPolicy, Boolean(row.policyAcknowledged));
  }
}

async function reserveOperation(
  event: EventRow,
  rows: DestinationRow[],
  action: BroadcastAction,
  key: string,
  digest: string,
  actor: string,
) {
  const db = getD1(),
    now = new Date().toISOString();
  const interim =
    action === "prepare"
      ? "provisioning"
      : action === "start"
        ? "starting"
        : action === "stop"
          ? "stop_pending"
          : event.status;
  const blockedStatuses =
    action === "reconcile" || action === "stop"
      ? "'revoked'"
      : "'revoked','error','stop_pending','forwarding'";
  const results = await db.batch([
    db
      .prepare(
        `UPDATE broadcast_events SET status=?,active_operation_key=?,active_operation_action=?,active_operation_from_version=version,provider_allocation_key=CASE WHEN ?='prepare' THEN COALESCE(provider_allocation_key,?) ELSE provider_allocation_key END,version=version+1,updated_by=?,updated_at=? WHERE id=? AND organization_id='org_tngo' AND version=? AND active_operation_key IS NULL ${rows.map(() => `AND EXISTS (SELECT 1 FROM broadcast_event_destinations s JOIN broadcast_destinations d ON d.id=s.destination_id WHERE s.event_id=broadcast_events.id AND d.id=? AND d.version=? AND d.active_operation_key IS NULL AND (d.active_event_id IS NULL OR d.active_event_id=broadcast_events.id) AND d.status NOT IN (${blockedStatuses}))`).join(" ")}`,
      )
      .bind(
        interim,
        key,
        action,
        action,
        key,
        actor,
        now,
        event.id,
        event.version,
        ...rows.flatMap((row) => [row.id, row.currentVersion]),
      ),
    ...rows.map((row) =>
      db
        .prepare(
          `UPDATE broadcast_destinations SET active_event_id=?,active_operation_key=?,version=version+1,updated_by=?,updated_at=? WHERE id=? AND organization_id='org_tngo' AND version=? AND active_operation_key IS NULL AND (active_event_id IS NULL OR active_event_id=?) AND status NOT IN (${blockedStatuses}) AND EXISTS (SELECT 1 FROM broadcast_events e WHERE e.id=? AND e.active_operation_key=?)`,
        )
        .bind(event.id, key, actor, now, row.id, row.currentVersion, event.id, event.id, key),
    ),
    db
      .prepare(
        `INSERT INTO broadcast_operation_claims (id,idempotency_key,organization_id,event_id,action,expected_event_version,request_sha256,outcome_status,created_by,created_at) SELECT ?,?,'org_tngo',?,?,?,?,'claimed',?,? WHERE EXISTS (SELECT 1 FROM broadcast_events WHERE id=? AND active_operation_key=?)`,
      )
      .bind(
        `broadcast_claim_${crypto.randomUUID()}`,
        key,
        event.id,
        action,
        event.version,
        digest,
        actor,
        now,
        event.id,
        key,
      ),
  ]);
  if (
    Number(results[0].meta.changes) !== 1 ||
    results.slice(1, 1 + rows.length).some((result) => Number(result.meta.changes) !== 1) ||
    Number(results.at(-1)?.meta.changes) !== 1
  )
    throw new Error("BROADCAST_OPERATION_BUSY");
}

async function exactSecrets(event: EventRow, rows: DestinationRow[]) {
  return Promise.all(
    rows.map(async (row) => {
      const secret = await readChannelSecret<{ url: string; streamKey: string }>({
        channelId: event.channelId,
        secretId: row.secretId,
        provider: row.provider,
        expectedSubjectType: "distribution_destination",
        expectedSubjectId: row.id,
        expectedPurpose: "rtmp_stream_key",
      });
      assertDestinationPolicy(row.provider, event.contentPolicy, Boolean(row.policyAcknowledged));
      return { ...row, ...secret };
    }),
  );
}

async function prepare(event: EventRow, rows: DestinationRow[], key: string, actor: string) {
  if (event.sourceType === "prerecorded_programme")
    return finish(event.id, key, "awaiting_source", actor, rows.length);
  const secrets = await exactSecrets(event, rows);
  await provisionBroadcast(event.title, key, secrets, {
    inputCreated: async (uid, ingest) => {
      const secret = await prepareChannelSecret({
        actor,
        channelId: event.channelId,
        subjectType: "live_event",
        subjectId: event.id,
        purpose: "live_ingest_key",
        provider: "cloudflare_stream",
        value: ingest,
      });
      const db = getD1();
      await db.batch([
        channelSecretInsertStatement(db, secret),
        db
          .prepare(
            "UPDATE broadcast_events SET cloudflare_input_id=?,ingest_secret_id=?,ingest_secret_version=?,version=version+1 WHERE id=? AND active_operation_key=?",
          )
          .bind(uid, secret.id, secret.secretVersion, event.id, key),
      ]);
    },
    outputCreated: async (destinationId, uid) => {
      const result = await getD1()
        .prepare(
          "UPDATE broadcast_event_destinations SET cloudflare_output_id=?,status='provisioning',operation_key=?,version=version+1,updated_at=? WHERE event_id=? AND destination_id=? AND cloudflare_output_id IS NULL",
        )
        .bind(uid, key, new Date().toISOString(), event.id, destinationId)
        .run();
      if (Number(result.meta.changes) !== 1) throw new Error("BROADCAST_OUTPUT_PERSIST_FAILED");
    },
  });
  await getD1()
    .prepare(
      "UPDATE broadcast_event_destinations SET status='prepared',version=version+1,updated_at=? WHERE event_id=? AND operation_key=? AND status='provisioning'",
    )
    .bind(new Date().toISOString(), event.id, key)
    .run();
  await finish(event.id, key, "prepared", actor, rows.length);
}

async function start(event: EventRow, rows: DestinationRow[], key: string, actor: string) {
  await exactSecrets(event, rows);
  const current = await getD1()
    .prepare(
      "SELECT cloudflare_input_id AS uid,ingest_secret_id AS ingestSecretId FROM broadcast_events WHERE id=? AND active_operation_key=?",
    )
    .bind(event.id, key)
    .first<{ uid: string; ingestSecretId: string }>();
  if (
    !current?.uid ||
    !current.ingestSecretId ||
    rows.some((row) => !row.outputUid || row.status !== "prepared")
  )
    throw new Error("BROADCAST_NOT_PREPARED");
  const ingest = await readChannelSecret<{ url?: string; streamKey?: string }>({
    channelId: event.channelId,
    secretId: current.ingestSecretId,
    provider: "cloudflare_stream",
    expectedSubjectType: "live_event",
    expectedSubjectId: event.id,
    expectedPurpose: "live_ingest_key",
  });
  if (!ingest.url || !ingest.streamKey) throw new Error("CHANNEL_SECRET_UNAVAILABLE");
  if (env.TNGO_BROADCAST_CAPTURE_ENABLED === "true") {
    if (!env.TNGO_BROADCAST_CAPTURE_TOKEN || env.TNGO_BROADCAST_CAPTURE_OWNER_EMAIL !== actor)
      throw new Error("CAPTURE_CONFIGURATION_UNAVAILABLE");
    await queueBroadcastCaptureStart({ db: getD1(), bucket: env.BUCKET, actor }, event.id, key);
    return;
  }
  await startBroadcast(
    current.uid,
    rows.map((row) => row.outputUid!),
  );
  await getD1()
    .prepare(
      "UPDATE broadcast_event_destinations SET status='forwarding',version=version+1,updated_at=? WHERE event_id=? AND status='prepared'",
    )
    .bind(new Date().toISOString(), event.id)
    .run();
  await getD1()
    .prepare(
      "UPDATE broadcast_destinations SET status='forwarding',forwarding_event_id=?,version=version+1,updated_by=?,updated_at=? WHERE active_event_id=? AND active_operation_key=?",
    )
    .bind(event.id, actor, new Date().toISOString(), event.id, key)
    .run();
  await finish(event.id, key, "forwarding", actor, rows.length);
}

async function stop(event: EventRow, rows: DestinationRow[], key: string, actor: string) {
  const current = await getD1()
    .prepare(
      "SELECT cloudflare_input_id AS uid,provider_allocation_key AS allocationKey FROM broadcast_events WHERE id=? AND active_operation_key=?",
    )
    .bind(event.id, key)
    .first<{ uid: string | null; allocationKey: string | null }>();
  if (!current?.uid && current?.allocationKey) throw new Error("BROADCAST_PROVIDER_ID_UNCERTAIN");
  if (current?.uid) {
    const outputs = await listStreamLiveOutputs(current.uid);
    await stopAndVerifyBroadcast(
      current.uid,
      outputs.map((output) => output.uid),
    );
  }
  await getD1()
    .prepare(
      "UPDATE broadcast_event_destinations SET status='disabled',version=version+1,updated_at=? WHERE event_id=? AND status<>'revoked'",
    )
    .bind(new Date().toISOString(), event.id)
    .run();
  await getD1()
    .prepare(
      "UPDATE broadcast_destinations SET status='disabled',forwarding_event_id=NULL,version=version+1,updated_by=?,updated_at=? WHERE active_event_id=? AND active_operation_key=? AND forwarding_event_id=?",
    )
    .bind(actor, new Date().toISOString(), event.id, key, event.id)
    .run();
  await finish(event.id, key, "stopped", actor, rows.length, true);
}

async function reconcile(event: EventRow, rows: DestinationRow[], key: string, actor: string) {
  let uid = event.inputUid;
  if (!uid) {
    const matches = (await listStreamLiveInputs()).filter(
      (input) => input.meta?.operationKey === event.allocationKey,
    );
    if (matches.length !== 1) throw new Error("BROADCAST_PROVIDER_ID_UNCERTAIN");
    uid = matches[0].uid;
    const persisted = await getD1()
      .prepare(
        "UPDATE broadcast_events SET cloudflare_input_id=?,version=version+1,updated_by=?,updated_at=? WHERE id=? AND active_operation_key=? AND cloudflare_input_id IS NULL",
      )
      .bind(uid, actor, new Date().toISOString(), event.id, key)
      .run();
    if (Number(persisted.meta.changes) !== 1) throw new Error("BROADCAST_INPUT_PERSIST_FAILED");
  }
  const outputs = await listStreamLiveOutputs(uid);
  if (event.status === "stop_pending" || event.status === "error") {
    await stopAndVerifyBroadcast(
      uid,
      outputs.map((output) => output.uid),
    );
    await getD1()
      .prepare(
        "UPDATE broadcast_event_destinations SET status='disabled',version=version+1,updated_at=? WHERE event_id=? AND status<>'revoked'",
      )
      .bind(new Date().toISOString(), event.id)
      .run();
    await getD1()
      .prepare(
        "UPDATE broadcast_destinations SET status='disabled',forwarding_event_id=NULL,version=version+1,updated_by=?,updated_at=? WHERE active_event_id=? AND active_operation_key=?",
      )
      .bind(actor, new Date().toISOString(), event.id, key)
      .run();
    return finish(event.id, key, "stopped", actor, rows.length, true);
  }
  throw new Error("BROADCAST_RECONCILE_STATE_INVALID");
}

async function finish(
  eventId: string,
  key: string,
  status: string,
  actor: string,
  destinationCount: number,
  evidenced = false,
) {
  const db = getD1(),
    now = new Date().toISOString();
  const releaseDestination = status === "stopped";
  const results = await db.batch([
    db
      .prepare(
        "UPDATE broadcast_events SET status=?,active_operation_key=NULL,active_operation_action=NULL,active_operation_from_version=NULL,provider_evidence_at=CASE WHEN ? THEN ? ELSE provider_evidence_at END,version=version+1,updated_by=?,updated_at=? WHERE id=? AND active_operation_key=?",
      )
      .bind(status, evidenced ? 1 : 0, now, actor, now, eventId, key),
    db
      .prepare(
        "UPDATE broadcast_destinations SET active_event_id=CASE WHEN ? THEN NULL ELSE active_event_id END,active_operation_key=NULL,version=version+1,updated_by=?,updated_at=? WHERE active_event_id=? AND active_operation_key=?",
      )
      .bind(releaseDestination ? 1 : 0, actor, now, eventId, key),
    db
      .prepare(
        "UPDATE broadcast_operation_claims SET outcome_status='completed',completed_at=? WHERE event_id=? AND idempotency_key=?",
      )
      .bind(now, eventId, key),
  ]);
  if (
    Number(results[0].meta.changes) !== 1 ||
    Number(results[1].meta.changes) !== destinationCount ||
    Number(results[2].meta.changes) !== 1
  )
    throw new Error("BROADCAST_OPERATION_OWNERSHIP_LOST");
}

async function markFailure(
  eventId: string,
  key: string,
  outcome: "uncertain" | "stop_pending",
  actor: string,
) {
  const db = getD1(),
    now = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        "UPDATE broadcast_events SET status=?,active_operation_key=NULL,active_operation_action=NULL,active_operation_from_version=NULL,version=version+1,updated_by=?,updated_at=? WHERE id=? AND active_operation_key=?",
      )
      .bind(outcome === "stop_pending" ? "stop_pending" : "error", actor, now, eventId, key),
    db
      .prepare(
        "UPDATE broadcast_destinations SET active_operation_key=NULL,status=CASE WHEN status='forwarding' THEN status ELSE 'error' END,version=version+1,updated_by=?,updated_at=? WHERE active_event_id=? AND active_operation_key=?",
      )
      .bind(actor, now, eventId, key),
    db
      .prepare(
        "UPDATE broadcast_operation_claims SET outcome_status=? WHERE event_id=? AND idempotency_key=?",
      )
      .bind(outcome, eventId, key),
  ]);
}

function message(code: string) {
  const known: Record<string, string> = {
    BROADCAST_EVENT_STALE: "Refresh before changing this broadcast.",
    BROADCAST_OPERATION_BUSY: "Another operation owns this event or one of its destinations.",
    BROADCAST_PLAYOUT_EXECUTOR_REQUIRED: "An approved cloud playout executor is required.",
    BROADCAST_STOP_INCOMPLETE: "Stop remains pending until every provider disable is verified.",
    BROADCAST_ROLLBACK_INCOMPLETE: "Provider rollback is incomplete; reconcile before retrying.",
    BROADCAST_PROVIDER_ID_UNCERTAIN:
      "Provider allocation evidence is ambiguous. Keep this event reserved and use operator-assisted reconciliation; no replacement input will be allocated.",
    CHANNEL_SECRET_UNAVAILABLE: "A pinned destination credential is revoked or unavailable.",
    BROADCAST_OPERATION_MANUAL_VERIFICATION_REQUIRED:
      "A prior provider operation is still owned by this event. Verify Cloudflare input, lifecycle, and outputs manually before an operator-assisted recovery; no new provider allocation was attempted.",
  };
  return known[code] ?? "Broadcast Studio could not safely complete that action.";
}

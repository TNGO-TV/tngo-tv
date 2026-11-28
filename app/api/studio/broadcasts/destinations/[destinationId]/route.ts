import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { channelAuditStatement } from "../../../../../../lib/server/brand-studio";
import {
  deleteStreamLiveOutput,
  listStreamLiveOutputs,
  setStreamLiveOutputEnabled,
} from "../../../../../../lib/server/cloudflare-stream";
import { apiError } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type Context = { params: Promise<{ destinationId: string }> };
type Destination = {
  channelId: string;
  secretId: string;
  status: string;
  version: number;
  activeKey: string | null;
  activeEventId: string | null;
};

export async function DELETE(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const key = request.headers.get("idempotency-key")?.trim() ?? "";
  const version = Number(new URL(request.url).searchParams.get("version"));
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(key))
    return apiError(
      "BROADCAST_IDEMPOTENCY_KEY_REQUIRED",
      "A stable revocation retry key is required.",
      400,
    );
  const { destinationId } = await context.params;
  const db = getD1();
  let destination = await loadDestination(destinationId);
  if (!destination)
    return apiError("BROADCAST_DESTINATION_NOT_FOUND", "Destination not found.", 404);
  if (destination.activeEventId && destination.activeEventId !== "destination-revocation")
    return apiError(
      "BROADCAST_DESTINATION_RESERVED",
      "Stop and verify the associated broadcast before revoking this destination.",
      409,
    );
  if (destination.activeKey && destination.activeKey !== key)
    return apiError(
      "BROADCAST_DESTINATION_BUSY",
      "Another broadcast operation owns this destination.",
      409,
    );
  if (!destination.activeKey) {
    if (!Number.isSafeInteger(version) || version !== destination.version)
      return apiError(
        "BROADCAST_DESTINATION_STALE",
        "Refresh before revoking this destination.",
        409,
      );
    const result = await db
      .prepare(
        `UPDATE broadcast_destinations SET status='stop_pending',active_event_id='destination-revocation',active_operation_key=?,version=version+1,updated_by=?,updated_at=? WHERE id=? AND organization_id='org_tngo' AND version=? AND active_operation_key IS NULL`,
      )
      .bind(key, auth.actor, new Date().toISOString(), destinationId, version)
      .run();
    if (Number(result.meta.changes) !== 1)
      return apiError(
        "BROADCAST_DESTINATION_BUSY",
        "Another operation acquired this destination.",
        409,
      );
    destination = await loadDestination(destinationId);
  }
  if (!destination)
    return apiError("BROADCAST_DESTINATION_NOT_FOUND", "Destination not found.", 404);
  const outputs = await db
    .prepare(
      `SELECT event.cloudflare_input_id AS inputUid,selection.cloudflare_output_id AS outputUid,event.id AS eventId FROM broadcast_event_destinations selection JOIN broadcast_events event ON event.id=selection.event_id AND event.organization_id='org_tngo' WHERE selection.destination_id=? AND selection.cloudflare_output_id IS NOT NULL AND selection.status<>'revoked'`,
    )
    .bind(destinationId)
    .all<{ inputUid: string; outputUid: string; eventId: string }>();
  try {
    for (const output of outputs.results) {
      const current = await listStreamLiveOutputs(output.inputUid);
      if (current.some((item) => item.uid === output.outputUid)) {
        await setStreamLiveOutputEnabled(output.inputUid, output.outputUid, false);
        await deleteStreamLiveOutput(output.inputUid, output.outputUid);
      }
      const verified = await listStreamLiveOutputs(output.inputUid);
      if (verified.some((item) => item.uid === output.outputUid))
        throw new Error("BROADCAST_DESTINATION_STOP_PENDING");
    }
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.broadcasts.stop", error, { request });

    await db
      .prepare(
        `UPDATE broadcast_event_destinations SET status='stop_pending',version=version+1,updated_at=? WHERE destination_id=? AND status<>'revoked'`,
      )
      .bind(new Date().toISOString(), destinationId)
      .run();
    return apiError(
      "BROADCAST_DESTINATION_STOP_PENDING",
      "Output shutdown is not yet verified; retry reconciliation with the same operation key.",
      502,
    );
  }
  const now = new Date().toISOString();
  const results = await db.batch([
    db
      .prepare(
        `UPDATE broadcast_destinations SET status='revoked',forwarding_event_id=NULL,active_event_id=NULL,active_operation_key=NULL,version=version+1,updated_by=?,updated_at=? WHERE id=? AND active_operation_key=? AND status='stop_pending'`,
      )
      .bind(auth.actor, now, destinationId, key),
    db
      .prepare(
        `UPDATE broadcast_event_destinations SET status='revoked',version=version+1,updated_at=? WHERE destination_id=? AND status<>'revoked'`,
      )
      .bind(now, destinationId),
    db
      .prepare(
        `UPDATE channel_secret_versions SET ciphertext=NULL,kdf_salt=NULL,iv=NULL,destroyed_by=?,destroyed_at=?,destruction_reason='destination revoked' WHERE id=? AND organization_id='org_tngo' AND channel_id=? AND destroyed_at IS NULL`,
      )
      .bind(auth.actor, now, destination.secretId, destination.channelId),
    await channelAuditStatement(db, {
      actor: auth.actor,
      actorRole: "owner",
      channelId: destination.channelId,
      action: "broadcast.destination_revoked",
      entityType: "broadcast_destination",
      entityId: destinationId,
      request,
      payload: { outputsDisabled: outputs.results.length },
    }),
  ]);
  if (Number(results[0].meta.changes) !== 1)
    return apiError(
      "BROADCAST_DESTINATION_BUSY",
      "Destination ownership changed before revocation completed.",
      409,
    );
  return Response.json(
    { destination: { id: destinationId, status: "revoked" }, disconnectMayTakeSeconds: 30 },
    { headers: { "cache-control": "private, no-store" } },
  );
}

async function loadDestination(id: string) {
  return getD1()
    .prepare(
      `SELECT channel_id AS channelId,secret_id AS secretId,status,version,active_operation_key AS activeKey,active_event_id AS activeEventId FROM broadcast_destinations WHERE id=? AND organization_id='org_tngo' AND channel_id='channel_tngo_originals' LIMIT 1`,
    )
    .bind(id)
    .first<Destination>();
}

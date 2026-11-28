import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../../db";
import { channelAuditStatement, readBoundedJson } from "../../../../../../lib/server/brand-studio";
import { readChannelSecret } from "../../../../../../lib/server/channel-secret-store";
import { apiError } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type Context = { params: Promise<{ eventId: string }> };

export async function POST(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { eventId } = await context.params;
  const input = await readBoundedJson<{ confirm?: boolean; version?: number }>(request).catch(
    () => null,
  );
  if (
    input?.confirm !== true ||
    !Number.isSafeInteger(input.version) ||
    Number(input.version) < 1 ||
    Object.keys(input).some((field) => !new Set(["confirm", "version"]).has(field))
  )
    return apiError(
      "BROADCAST_INGEST_CONFIRMATION_REQUIRED",
      "Confirm the one-time encoder credential reveal.",
      400,
    );
  const event = await getD1()
    .prepare(
      `SELECT channel_id AS channelId,ingest_secret_id AS secretId,version,status FROM broadcast_events WHERE id=? AND organization_id='org_tngo' AND channel_id='channel_tngo_originals' LIMIT 1`,
    )
    .bind(eventId)
    .first<{ channelId: string; secretId: string | null; version: number; status: string }>();
  if (
    !event ||
    event.version !== input.version ||
    !event.secretId ||
    !new Set(["prepared", "armed", "forwarding"]).has(event.status)
  )
    return apiError(
      "BROADCAST_INGEST_UNAVAILABLE",
      "Refresh the prepared broadcast before revealing encoder setup.",
      409,
    );
  // Capture mode must never reveal a bypass directly to the delivery provider.
  // Public ingress/access activation remains a separately held operation.
  if (env.TNGO_BROADCAST_CAPTURE_ENABLED === "true")
    return apiError("CAPTURE_INGRESS_NOT_ACTIVATED", "Protected encoder setup is not active.", 409);
  try {
    const ingest = await readChannelSecret<{ url?: string; streamKey?: string }>({
      channelId: event.channelId,
      secretId: event.secretId,
      provider: "cloudflare_stream",
      expectedSubjectType: "live_event",
      expectedSubjectId: eventId,
      expectedPurpose: "live_ingest_key",
    });
    if (!ingest.url || !ingest.streamKey) throw new Error("CHANNEL_SECRET_UNAVAILABLE");
    await (
      await channelAuditStatement(getD1(), {
        actor: auth.actor,
        actorRole: "owner",
        channelId: event.channelId,
        action: "broadcast.ingest_revealed",
        entityType: "broadcast_event",
        entityId: eventId,
        request,
        payload: { version: event.version },
      })
    ).run();
    return Response.json(
      { ingest: { url: ingest.url, streamKey: ingest.streamKey } },
      { headers: { "cache-control": "private, no-store", pragma: "no-cache" } },
    );
  } catch {
    return apiError(
      "BROADCAST_INGEST_UNAVAILABLE",
      "The encoder credential is unavailable or revoked.",
      409,
    );
  }
}

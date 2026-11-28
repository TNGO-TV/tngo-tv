import { logError } from "../../../../../../../lib/server/log";
import { getD1 } from "../../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../lib/server/brand-studio";
import { channelSecretEncryptionConfigured } from "../../../../../../../lib/server/channel-secret-envelope";
import {
  channelSecretInsertStatement,
  prepareChannelSecret,
} from "../../../../../../../lib/server/channel-secret-store";

type RouteContext = { params: Promise<{ slug: string }> };
type ManualConnectionInput = {
  provider?: string;
  name?: string;
  protocol?: string;
  serverUrl?: string;
  streamKey?: string;
};

const allowedProviders = new Set([
  "youtube",
  "facebook",
  "instagram",
  "x",
  "tiktok",
  "rumble",
  "twitch",
  "custom_rtmp",
]);

export async function POST(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    if (!channelSecretEncryptionConfigured()) {
      throw new BrandStudioInputError(
        "SECURE_CREDENTIAL_VAULT_UNAVAILABLE",
        "The TNGO secure credential vault must be activated before saving a live destination.",
        503,
      );
    }
    const payload = await readBoundedJson<ManualConnectionInput>(request);
    const providerInput = payload.provider?.trim().toLowerCase() ?? "";
    const provider = providerInput === "custom" ? "custom_rtmp" : providerInput;
    const name = payload.name?.trim() ?? "";
    const protocol = payload.protocol?.trim().toLowerCase() ?? "";
    const serverUrl = normalizeIngestUrl(payload.serverUrl, protocol);
    const streamKey = payload.streamKey ?? "";
    if (!allowedProviders.has(provider)) {
      throw new BrandStudioInputError(
        "LIVE_PROVIDER_INVALID",
        "Choose a supported live destination provider.",
      );
    }
    if (name.length < 3 || name.length > 100) {
      throw new BrandStudioInputError(
        "LIVE_DESTINATION_NAME_INVALID",
        "Use a destination name between 3 and 100 characters.",
      );
    }
    if (
      streamKey.length < 4 ||
      streamKey.length > 1000 ||
      /[\u0000-\u001f\u007f]/.test(streamKey)
    ) {
      throw new BrandStudioInputError(
        "LIVE_SECRET_INVALID",
        "The provider stream key or passphrase is invalid.",
      );
    }

    const connectionId = `channel_connection_${crypto.randomUUID()}`;
    const destinationId = `channel_destination_${crypto.randomUUID()}`;
    const secret = await prepareChannelSecret({
      actor: auth.principal.actor,
      channelId: auth.channel.id,
      subjectType: "distribution_destination",
      subjectId: destinationId,
      purpose: "rtmp_stream_key",
      provider,
      value: { protocol, serverUrl, streamKey },
    });
    const now = new Date().toISOString();
    const db = getD1();
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: auth.channel.role,
      channelId: auth.channel.id,
      action: "distribution_destination.secured",
      entityType: "channel_distribution_destination",
      entityId: destinationId,
      request,
      payload: { provider, protocol, connectionId, secretStored: true },
    });
    await db.batch([
      db
        .prepare(
          `
          INSERT INTO channel_distribution_connections
            (id, organization_id, channel_id, provider, display_name, auth_mode,
             status, scopes_json, capabilities_json, created_by, updated_by,
             version, created_at, updated_at)
          VALUES (?, 'org_tngo', ?, ?, ?, 'manual_live', 'connected', '[]', ?, ?, ?, 1, ?, ?)
        `,
        )
        .bind(
          connectionId,
          auth.channel.id,
          provider,
          name,
          JSON.stringify(["live_simulcast"]),
          auth.principal.actor,
          auth.principal.actor,
          now,
          now,
        ),
      db
        .prepare(
          `
          INSERT INTO channel_distribution_destinations
            (id, organization_id, channel_id, connection_id,
             external_destination_ref, destination_type, display_name,
             capabilities_json, secret_ref, status, created_by, updated_by,
             version, created_at, updated_at)
          VALUES (?, 'org_tngo', ?, ?, ?, ?, ?, ?, NULL, 'draft', ?, ?, 1, ?, ?)
        `,
        )
        .bind(
          destinationId,
          auth.channel.id,
          connectionId,
          `manual:${destinationId}`,
          provider === "custom_rtmp" ? "custom_rtmp" : "live_endpoint",
          name,
          JSON.stringify(["live_simulcast"]),
          auth.principal.actor,
          auth.principal.actor,
          now,
          now,
        ),
      channelSecretInsertStatement(db, secret),
      db
        .prepare(
          `
          UPDATE channel_distribution_destinations
          SET secret_ref = ?, status = 'ready', updated_by = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND connection_id = ? AND status = 'draft' AND secret_ref IS NULL
        `,
        )
        .bind(secret.id, auth.principal.actor, now, destinationId, auth.channel.id, connectionId),
      audit,
    ]);
    return Response.json(
      {
        connection: {
          id: connectionId,
          provider,
          displayName: name,
          authMode: "manual_live",
          status: "connected",
        },
        destination: { id: destinationId, provider, name, status: "ready", connectionId },
      },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.connections.manual-post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}

function normalizeIngestUrl(value: string | undefined, protocol: string) {
  if (!new Set(["rtmps", "srt"]).has(protocol)) {
    throw new BrandStudioInputError("LIVE_PROTOCOL_INVALID", "Choose RTMPS or SRT.");
  }
  const raw = value?.trim() ?? "";
  if (raw.length < 12 || raw.length > 1000) {
    throw new BrandStudioInputError(
      "LIVE_SERVER_URL_INVALID",
      "Enter the secure provider server URL.",
    );
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BrandStudioInputError(
      "LIVE_SERVER_URL_INVALID",
      "Enter a valid RTMPS or SRT server URL.",
    );
  }
  if (url.protocol !== `${protocol}:` || url.username || url.password || !url.hostname) {
    throw new BrandStudioInputError(
      "LIVE_SERVER_URL_INVALID",
      `Enter a ${protocol.toUpperCase()} server URL without embedded credentials.`,
    );
  }
  url.hash = "";
  return url.toString();
}

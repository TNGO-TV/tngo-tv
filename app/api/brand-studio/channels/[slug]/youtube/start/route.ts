import { logError } from "../../../../../../../lib/server/log";
import { getD1 } from "../../../../../../../db";
import {
  BrandStudioInputError,
  brandStudioError,
  channelAuditStatement,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../lib/server/brand-studio";
import { randomToken, sha256Hex } from "../../../../../../../lib/server/crypto";
import { channelSecretEncryptionConfigured } from "../../../../../../../lib/server/channel-secret-envelope";
import {
  channelSecretInsertStatement,
  prepareChannelSecret,
} from "../../../../../../../lib/server/channel-secret-store";
import {
  createPkcePair,
  youtubeAuthorizationUrl,
  youtubeOauthConfigured,
  youtubeScopes,
} from "../../../../../../../lib/server/youtube";

type RouteContext = { params: Promise<{ slug: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
  if (auth.response) return auth.response;

  try {
    await readBoundedJson<Record<string, never>>(request);
    if (!channelSecretEncryptionConfigured() || !youtubeOauthConfigured()) {
      throw new BrandStudioInputError(
        "YOUTUBE_OAUTH_NOT_CONFIGURED",
        "YouTube account linking is awaiting the TNGO OAuth configuration.",
        503,
      );
    }

    const connectionId = `channel_connection_${crypto.randomUUID()}`;
    const oauthStateId = `channel_oauth_${crypto.randomUUID()}`;
    const rawState = randomToken(32);
    const stateSha256 = await sha256Hex(rawState);
    const pkce = await createPkcePair();
    const redirectUri = "https://tngo.tv/api/brand-studio/oauth/youtube/callback";
    const returnTo = `/channel-studio?channel=${encodeURIComponent(slug)}`;
    const authorizationUrl = youtubeAuthorizationUrl({
      state: rawState,
      redirectUri,
      codeChallenge: pkce.challenge,
    });
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const secret = await prepareChannelSecret({
      actor: auth.principal.actor,
      channelId: auth.channel.id,
      subjectType: "oauth_state",
      subjectId: oauthStateId,
      purpose: "pkce_verifier",
      provider: "youtube",
      value: { verifier: pkce.verifier },
      expiresAt,
    });
    const now = new Date().toISOString();
    const db = getD1();
    const audit = await channelAuditStatement(db, {
      actor: auth.principal.actor,
      actorRole: auth.channel.role,
      channelId: auth.channel.id,
      action: "youtube_oauth.started",
      entityType: "channel_distribution_connection",
      entityId: connectionId,
      request,
      payload: { provider: "youtube", stateStoredAsHash: true, expiresAt },
    });
    await db.batch([
      db
        .prepare(
          `
          INSERT INTO channel_distribution_connections
            (id, organization_id, channel_id, provider, display_name, auth_mode,
             status, scopes_json, capabilities_json, created_by, updated_by,
             version, created_at, updated_at)
          VALUES (?, 'org_tngo', ?, 'youtube', 'YouTube channel', 'oauth',
                  'authorization_pending', ?, ?, ?, ?, 1, ?, ?)
        `,
        )
        .bind(
          connectionId,
          auth.channel.id,
          JSON.stringify(youtubeScopes()),
          JSON.stringify(["vod_upload"]),
          auth.principal.actor,
          auth.principal.actor,
          now,
          now,
        ),
      db
        .prepare(
          `
          INSERT INTO channel_oauth_states
            (id, state_sha256, organization_id, channel_id, connection_id,
             provider, initiated_by, return_to, pkce_secret_ref, status,
             expires_at, created_at)
          VALUES (?, ?, 'org_tngo', ?, ?, 'youtube', ?, ?, NULL, 'pending', ?, ?)
        `,
        )
        .bind(
          oauthStateId,
          stateSha256,
          auth.channel.id,
          connectionId,
          auth.principal.actor,
          returnTo,
          expiresAt,
          now,
        ),
      channelSecretInsertStatement(db, secret),
      db
        .prepare(
          `
          UPDATE channel_oauth_states
          SET pkce_secret_ref = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND connection_id = ? AND status = 'pending' AND pkce_secret_ref IS NULL
        `,
        )
        .bind(secret.id, oauthStateId, auth.channel.id, connectionId),
      audit,
    ]);
    return Response.json(
      { authorizationUrl },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.youtube.start-post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}

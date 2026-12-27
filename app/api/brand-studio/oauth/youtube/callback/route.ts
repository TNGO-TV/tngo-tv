import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import {
  brandStudioAccessForEmail,
  channelAuditStatement,
} from "../../../../../../lib/server/brand-studio";
import { actorEmail, actorUserId } from "../../../../../../lib/server/request";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import {
  channelSecretInsertStatement,
  prepareChannelSecret,
  readChannelSecret,
} from "../../../../../../lib/server/channel-secret-store";
import {
  exchangeYoutubeCode,
  readYoutubeChannel,
  youtubeGrantedCapabilities,
  YoutubeIntegrationError,
} from "../../../../../../lib/server/youtube";
import { wroteRow } from "../../../../../../lib/server/d1-changes";

type OauthStateRow = {
  id: string;
  channelId: string;
  channelSlug: string;
  connectionId: string;
  initiatedBy: string;
  returnTo: string;
  pkceSecretRef: string;
};

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const userId = actorUserId();
  const email = actorEmail();
  const code = requestUrl.searchParams.get("code")?.trim() ?? "";
  const rawState = requestUrl.searchParams.get("state")?.trim() ?? "";
  if (!userId || !code || !rawState || rawState.length > 256) {
    return redirectResult("/channel-studio", "youtube", "not_connected");
  }

  const principal = await brandStudioAccessForEmail(email, userId);
  if (!principal) return redirectResult("/channel-studio", "youtube", "access_required");
  const actor = principal.actor;
  const stateSha256 = await sha256Hex(rawState);
  const now = new Date().toISOString();
  const db = getD1();
  const state = await db
    .prepare(
      `
      SELECT os.id, os.channel_id AS channelId, c.slug AS channelSlug,
             os.connection_id AS connectionId, os.initiated_by AS initiatedBy,
             os.return_to AS returnTo, os.pkce_secret_ref AS pkceSecretRef
      FROM channel_oauth_states os
      JOIN channels c
        ON c.id = os.channel_id AND c.organization_id = os.organization_id
      JOIN channel_studio_workspaces workspace
        ON workspace.channel_id = c.id
       AND workspace.organization_id = c.organization_id
       AND workspace.status = 'active'
      JOIN channel_distribution_connections dc
        ON dc.id = os.connection_id
       AND dc.organization_id = os.organization_id
       AND dc.channel_id = os.channel_id
       AND dc.provider = 'youtube' AND dc.auth_mode = 'oauth'
       AND dc.status = 'authorization_pending'
      WHERE os.organization_id = 'org_tngo' AND os.provider = 'youtube'
        AND os.state_sha256 = ? AND os.status = 'pending'
        AND os.expires_at > ? AND os.initiated_by = ?
      LIMIT 1
    `,
    )
    .bind(stateSha256, now, actor)
    .first<OauthStateRow>();
  if (!state) return redirectResult("/channel-studio", "youtube", "state_expired");

  const channelAccess = principal.channels.find((channel) => channel.id === state.channelId);
  if (!channelAccess || !new Set(["owner", "brand_admin"]).has(channelAccess.role)) {
    return redirectResult("/channel-studio", "youtube", "access_required");
  }

  const consumed = await db
    .prepare(
      `
      UPDATE channel_oauth_states
      SET status = 'consumed', consumed_at = ?
      WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
        AND status = 'pending' AND expires_at > ? AND initiated_by = ?
    `,
    )
    .bind(now, state.id, state.channelId, now, actor)
    .run();
  if (!wroteRow(consumed)) {
    return redirectResult(state.returnTo, "youtube", "state_used");
  }

  try {
    const pkce = await readChannelSecret<{ verifier: string }>({
      channelId: state.channelId,
      secretId: state.pkceSecretRef,
      provider: "youtube",
      expectedSubjectType: "oauth_state",
      expectedSubjectId: state.id,
      expectedPurpose: "pkce_verifier",
    });
    if (typeof pkce.verifier !== "string" || pkce.verifier.length < 43) {
      throw new YoutubeIntegrationError(
        "YOUTUBE_PKCE_INVALID",
        "YouTube connection verification failed.",
      );
    }
    const redirectUri = "https://tngo.tv/api/brand-studio/oauth/youtube/callback";
    const tokenBundle = await exchangeYoutubeCode({
      code,
      redirectUri,
      codeVerifier: pkce.verifier,
    });
    const capabilities = youtubeGrantedCapabilities(tokenBundle.scope);
    const youtubeChannel = await readYoutubeChannel(tokenBundle.accessToken);
    const tokenSecret = await prepareChannelSecret({
      actor,
      channelId: state.channelId,
      subjectType: "distribution_connection",
      subjectId: state.connectionId,
      purpose: "oauth_token_bundle",
      provider: "youtube",
      value: tokenBundle,
    });
    const destinationId = `channel_destination_${crypto.randomUUID()}`;
    const connectedAt = new Date().toISOString();
    const audit = await channelAuditStatement(db, {
      actor,
      actorRole: channelAccess.role,
      channelId: state.channelId,
      action: "youtube_oauth.connected",
      entityType: "channel_distribution_connection",
      entityId: state.connectionId,
      request,
      payload: {
        provider: "youtube",
        destinationId,
        oauthStateId: state.id,
        channelIdentityReturnedByGoogle: true,
        ownerIdentityReviewRequired: true,
        capabilities,
      },
    });
    await db.batch([
      channelSecretInsertStatement(db, tokenSecret),
      db
        .prepare(
          `
          UPDATE channel_distribution_connections
          SET display_name = ?, status = 'connected', external_account_ref = ?,
              external_account_label = ?, profile_url = ?, scopes_json = ?,
              capabilities_json = ?, current_secret_ref = ?, token_expires_at = ?,
              last_verified_at = NULL, last_error_code = NULL, updated_by = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND provider = 'youtube' AND status = 'authorization_pending'
        `,
        )
        .bind(
          youtubeChannel.title,
          youtubeChannel.id,
          youtubeChannel.handle || youtubeChannel.title,
          `https://www.youtube.com/channel/${encodeURIComponent(youtubeChannel.id)}`,
          JSON.stringify(tokenBundle.scope.split(/\s+/).filter(Boolean)),
          JSON.stringify(capabilities),
          tokenSecret.id,
          tokenBundle.expiresAt,
          actor,
          connectedAt,
          state.connectionId,
          state.channelId,
        ),
      db
        .prepare(
          `
          INSERT INTO channel_distribution_destinations
            (id, organization_id, channel_id, connection_id,
             external_destination_ref, destination_type, display_name,
              profile_url, capabilities_json, status, last_verified_at,
             created_by, updated_by, version, created_at, updated_at)
          VALUES (?, 'org_tngo', ?, ?, ?, 'channel', ?, ?, ?, 'pending_review', NULL, ?, ?, 1, ?, ?)
        `,
        )
        .bind(
          destinationId,
          state.channelId,
          state.connectionId,
          youtubeChannel.id,
          youtubeChannel.title,
          `https://www.youtube.com/channel/${encodeURIComponent(youtubeChannel.id)}`,
          JSON.stringify(capabilities),
          actor,
          actor,
          connectedAt,
          connectedAt,
        ),
      db
        .prepare(
          `
          UPDATE channel_secret_versions
          SET kdf_salt = NULL, iv = NULL, ciphertext = NULL,
              destroyed_by = ?, destroyed_at = ?, destruction_reason = 'oauth_state_consumed'
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND subject_type = 'oauth_state' AND subject_id = ?
            AND purpose = 'pkce_verifier' AND destroyed_at IS NULL
        `,
        )
        .bind(actor, connectedAt, state.pkceSecretRef, state.channelId, state.id),
      audit,
    ]);
    return redirectResult(state.returnTo, "youtube", "pending_owner_review");
  } catch (reason) {
    if (
      !(reason instanceof YoutubeIntegrationError && reason.status < 500) &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("studio.youtube.authorize", reason, { request });
    const errorCode =
      reason instanceof YoutubeIntegrationError ? reason.code : "YOUTUBE_CONNECTION_FAILED";
    const failedAt = new Date().toISOString();
    await db.batch([
      db
        .prepare(
          `
          UPDATE channel_distribution_connections
          SET status = 'error', last_error_code = ?, updated_by = ?,
              version = version + 1, updated_at = ?
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND status = 'authorization_pending'
        `,
        )
        .bind(errorCode, actor, failedAt, state.connectionId, state.channelId),
      db
        .prepare(
          `
          UPDATE channel_secret_versions
          SET kdf_salt = NULL, iv = NULL, ciphertext = NULL,
              destroyed_by = ?, destroyed_at = ?, destruction_reason = 'oauth_state_failed'
          WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
            AND subject_type = 'oauth_state' AND subject_id = ?
            AND purpose = 'pkce_verifier' AND destroyed_at IS NULL
        `,
        )
        .bind(actor, failedAt, state.pkceSecretRef, state.channelId, state.id),
    ]);
    return redirectResult(state.returnTo, "youtube", "connection_failed");
  }
}

function redirectResult(returnTo: string, key: string, value: string) {
  const safe =
    returnTo.startsWith("/channel-studio") && !returnTo.startsWith("//")
      ? new URL(returnTo, "https://tngo.tv")
      : new URL("/channel-studio", "https://tngo.tv");
  safe.searchParams.set(key, value);
  return new Response(null, {
    status: 303,
    headers: {
      location: safe.toString(),
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

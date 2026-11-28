import { getD1 } from "../../../../../../db";
import { FOUNDING_DRIVE_CONNECTION_ID } from "../../../../../../lib/domain/founding-drive-transfer";
import { randomToken, sha256Hex } from "../../../../../../lib/server/crypto";
import { driveTransferSecretConfigured } from "../../../../../../lib/server/drive-transfer-secret";
import {
  createGoogleDrivePkce,
  googleDriveAuthorizationUrl,
  googleDriveOauthConfigured,
  googleDriveScope,
  signGoogleDriveOauthCookie,
} from "../../../../../../lib/server/google-drive-transfer";
import { apiError, requestId } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

const redirectUri = "https://tngo.tv/api/studio/drive-migration/oauth/callback";

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  if (!googleDriveOauthConfigured() || !driveTransferSecretConfigured()) {
    return apiError(
      "DRIVE_OAUTH_NOT_CONFIGURED",
      "The private read-only Drive connection is awaiting its secure OAuth configuration.",
      503,
    );
  }

  const rawState = randomToken(32);
  const stateSha256 = await sha256Hex(rawState);
  const stateId = `drive_oauth_${crypto.randomUUID()}`;
  const pkce = await createGoogleDrivePkce();
  const authorizationUrl = googleDriveAuthorizationUrl({
    state: rawState,
    redirectUri,
    codeChallenge: pkce.challenge,
  });
  const cookie = await signGoogleDriveOauthCookie(stateId, pkce.verifier);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
  const db = getD1();
  await db.batch([
    db
      .prepare(
        `
        INSERT INTO drive_transfer_oauth_states
          (id, organization_id, connection_id, state_sha256, initiated_by,
           status, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)
      `,
      )
      .bind(
        stateId,
        auth.organizationId,
        FOUNDING_DRIVE_CONNECTION_ID,
        stateSha256,
        auth.actor,
        expiresAt,
        now.toISOString(),
      ),
    db
      .prepare(
        `
        UPDATE drive_transfer_connections
        SET status = 'authorization_pending', scopes_json = ?, last_error_code = NULL,
            updated_by = ?, updated_at = ?, version = version + 1
        WHERE id = ? AND organization_id = ? AND provider = 'google_drive'
      `,
      )
      .bind(
        JSON.stringify([googleDriveScope()]),
        auth.actor,
        now.toISOString(),
        FOUNDING_DRIVE_CONNECTION_ID,
        auth.organizationId,
      ),
    db
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        VALUES (?, ?, ?, 'drive_transfer.oauth_started', 'drive_transfer_connection',
                ?, ?, ?, ?)
      `,
      )
      .bind(
        `audit_drive_oauth_started_${stateId}`,
        auth.organizationId,
        auth.actor,
        FOUNDING_DRIVE_CONNECTION_ID,
        requestId(request),
        JSON.stringify({ scope: "drive.readonly", expiresAt, sourceAccess: "read_only" }),
        now.toISOString(),
      ),
  ]);

  return Response.json(
    { authorizationUrl },
    {
      headers: {
        "cache-control": "private, no-store",
        "set-cookie": `__Host-tngo_drive_oauth=${cookie}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      },
    },
  );
}

import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import { FOUNDING_DRIVE_CONNECTION_ID } from "../../../../../../lib/domain/founding-drive-transfer";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import {
  driveTokenSecretInsertStatement,
  prepareDriveTokenSecret,
} from "../../../../../../lib/server/drive-transfer-secret";
import {
  exchangeGoogleDriveCode,
  GoogleDriveTransferError,
  readGoogleDriveAccountLabel,
  verifyGoogleDriveOauthCookie,
} from "../../../../../../lib/server/google-drive-transfer";
import { requestId } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

const redirectUri = "https://tngo.tv/api/studio/drive-migration/oauth/callback";
const clearCookie = "__Host-tngo_drive_oauth=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";

type StateRow = {
  id: string;
  initiatedBy: string;
};

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return redirect("access_required");
  const url = new URL(request.url);
  const code = url.searchParams.get("code")?.trim() ?? "";
  const providerError = url.searchParams.get("error")?.trim() ?? "";
  const rawState = url.searchParams.get("state")?.trim() ?? "";
  const cookieValue = readCookie(request, "__Host-tngo_drive_oauth");
  const cookie = cookieValue ? await verifyGoogleDriveOauthCookie(cookieValue) : null;
  if (
    (!code && !providerError) ||
    (code && providerError) ||
    !rawState ||
    rawState.length > 256 ||
    !cookie
  ) {
    return redirect("callback_invalid");
  }

  const stateSha256 = await sha256Hex(rawState);
  const now = new Date().toISOString();
  const db = getD1();
  const state = await db
    .prepare(
      `
      SELECT id, initiated_by AS initiatedBy
      FROM drive_transfer_oauth_states
      WHERE id = ? AND organization_id = ? AND connection_id = ?
        AND state_sha256 = ? AND initiated_by = ?
        AND status = 'pending' AND expires_at > ?
      LIMIT 1
    `,
    )
    .bind(
      cookie.stateId,
      auth.organizationId,
      FOUNDING_DRIVE_CONNECTION_ID,
      stateSha256,
      auth.actor,
      now,
    )
    .first<StateRow>();
  if (!state) return redirect("state_expired");

  const consumed = await db
    .prepare(
      `
      UPDATE drive_transfer_oauth_states
      SET status = 'consumed', consumed_at = ?
      WHERE id = ? AND organization_id = ? AND connection_id = ?
        AND status = 'pending' AND expires_at > ? AND initiated_by = ?
    `,
    )
    .bind(now, state.id, auth.organizationId, FOUNDING_DRIVE_CONNECTION_ID, now, auth.actor)
    .run();
  if (Number(consumed.meta.changes ?? 0) !== 1) return redirect("state_used");

  try {
    if (providerError) {
      throw new GoogleDriveTransferError(
        providerError === "access_denied" ? "DRIVE_OAUTH_DENIED" : "DRIVE_OAUTH_FAILED",
        "Google did not authorize the read-only Drive connection.",
        409,
      );
    }
    const tokens = await exchangeGoogleDriveCode({
      code,
      redirectUri,
      codeVerifier: cookie.verifier,
    });
    const accountLabel = await readGoogleDriveAccountLabel(tokens.accessToken);
    const secret = await prepareDriveTokenSecret({ actor: auth.actor, value: tokens });
    const connectedAt = new Date().toISOString();
    await db.batch([
      driveTokenSecretInsertStatement(db, secret),
      db
        .prepare(
          `
          UPDATE drive_transfer_connections
          SET status = 'connected', account_label = ?, current_secret_ref = ?,
              token_expires_at = ?, last_verified_at = ?, last_error_code = NULL,
              updated_by = ?, updated_at = ?, version = version + 1
          WHERE id = ? AND organization_id = ? AND provider = 'google_drive'
        `,
        )
        .bind(
          accountLabel,
          secret.id,
          tokens.expiresAt,
          connectedAt,
          auth.actor,
          connectedAt,
          FOUNDING_DRIVE_CONNECTION_ID,
          auth.organizationId,
        ),
      db
        .prepare(
          `
          INSERT INTO audit_events
            (id, organization_id, actor_email, action, entity_type, entity_id,
             request_id, payload_json, created_at)
          VALUES (?, ?, ?, 'drive_transfer.oauth_connected',
                  'drive_transfer_connection', ?, ?, ?, ?)
        `,
        )
        .bind(
          `audit_drive_oauth_connected_${state.id}`,
          auth.organizationId,
          auth.actor,
          FOUNDING_DRIVE_CONNECTION_ID,
          requestId(request),
          JSON.stringify({ scope: "drive.readonly", sourceAccess: "read_only" }),
          connectedAt,
        ),
    ]);
    return redirect("connected");
  } catch (reason) {
    if (
      !(reason instanceof GoogleDriveTransferError && reason.status < 500) &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.drive.authorize", reason, { request });
    const codeValue =
      reason instanceof GoogleDriveTransferError ? reason.code : "DRIVE_OAUTH_FAILED";
    await db
      .prepare(
        `
        UPDATE drive_transfer_connections
        SET status = 'error', last_error_code = ?, updated_by = ?,
            updated_at = ?, version = version + 1
        WHERE id = ? AND organization_id = ?
      `,
      )
      .bind(
        codeValue,
        auth.actor,
        new Date().toISOString(),
        FOUNDING_DRIVE_CONNECTION_ID,
        auth.organizationId,
      )
      .run();
    return redirect("not_connected");
  }
}

function readCookie(request: Request, name: string) {
  const cookies = request.headers.get("cookie") ?? "";
  for (const pair of cookies.split(";")) {
    const separator = pair.indexOf("=");
    if (separator < 0) continue;
    if (pair.slice(0, separator).trim() === name) {
      return pair.slice(separator + 1).trim();
    }
  }
  return "";
}

function redirect(status: string) {
  const target = new URL("https://tngo.tv/studio/intake");
  target.searchParams.set("drive", status);
  return new Response(null, {
    status: 303,
    headers: {
      location: target.toString(),
      "cache-control": "private, no-store",
      "set-cookie": clearCookie,
    },
  });
}

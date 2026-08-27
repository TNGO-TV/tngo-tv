import { getD1 } from "../../../../../db";
import { normalizeUserCode, sha256Hex } from "../../../../../lib/server/crypto";
import {
  apiError,
  requireActor,
  requireSameOrigin,
  requestId,
} from "../../../../../lib/server/request";

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const auth = requireActor(request);
  if (auth.response) return auth.response;

  const membership = await getD1()
    .prepare(`
      SELECT role FROM organization_memberships
      WHERE organization_id = 'org_tngo' AND user_email = ?
        AND status = 'active' AND role IN ('owner', 'platform_owner')
      LIMIT 1
    `)
    .bind(auth.actor)
    .first<{ role: string }>();
  if (!membership) return apiError("OWNER_ROLE_REQUIRED", "Only a TNGO owner may approve a television.", 403);

  let payload: { userCode?: string };
  try {
    payload = (await request.json()) as { userCode?: string };
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }

  const normalizedCode = normalizeUserCode(payload.userCode ?? "");
  if (normalizedCode.length !== 8) {
    return apiError("INVALID_USER_CODE", "Enter the eight-character television code.");
  }

  const userCodeHash = await sha256Hex(normalizedCode);
  const db = getD1();
  const now = new Date();
  const activation = await db
    .prepare(`
      SELECT id, device_identifier AS deviceIdentifier, platform, device_name AS deviceName,
             device_token_hash AS deviceTokenHash, status, expires_at AS expiresAt
      FROM device_authorizations
      WHERE user_code_hash = ?
      LIMIT 1
    `)
    .bind(userCodeHash)
    .first<{
      id: string;
      deviceIdentifier: string;
      platform: string;
      deviceName: string;
      deviceTokenHash: string;
      status: string;
      expiresAt: string;
    }>();

  if (!activation) return apiError("ACTIVATION_NOT_FOUND", "That television code was not found.", 404);
  if (activation.status !== "pending") {
    return apiError("ACTIVATION_NOT_PENDING", "That television code has already been used or closed.", 409);
  }
  if (new Date(activation.expiresAt).getTime() <= now.getTime()) {
    await db
      .prepare("UPDATE device_authorizations SET status = 'expired', updated_at = ? WHERE id = ?")
      .bind(now.toISOString(), activation.id)
      .run();
    return apiError("ACTIVATION_EXPIRED", "That television code has expired.", 410);
  }

  const deviceId = `device_${crypto.randomUUID()}`;
  const deviceTokenExpiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const auditId = `audit_${crypto.randomUUID()}`;
  const approvalMarker = crypto.randomUUID();

  const results = await db.batch([
    db
      .prepare(`
        UPDATE device_authorizations
        SET status = 'approved', approved_by = ?, approved_at = ?, approval_marker = ?, updated_at = ?
        WHERE id = ? AND status = 'pending'
      `)
      .bind(
        auth.actor,
        now.toISOString(),
        approvalMarker,
        now.toISOString(),
        activation.id,
      ),
    db
      .prepare(`
        INSERT INTO devices
          (id, user_email, device_identifier, platform, device_name, token_hash,
           status, token_expires_at, created_at, updated_at)
        SELECT ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM device_authorizations
          WHERE id = ? AND status = 'approved' AND approval_marker = ?
        )
        ON CONFLICT(user_email, device_identifier) DO UPDATE SET
          platform = excluded.platform,
          device_name = excluded.device_name,
          token_hash = excluded.token_hash,
          status = 'active',
          token_expires_at = excluded.token_expires_at,
          updated_at = excluded.updated_at
      `)
      .bind(
        deviceId,
        auth.actor,
        activation.deviceIdentifier,
        activation.platform,
        activation.deviceName,
        activation.deviceTokenHash,
        deviceTokenExpiresAt,
        now.toISOString(),
        now.toISOString(),
        activation.id,
        approvalMarker,
      ),
    db
      .prepare(`
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, 'org_tngo', ?, 'device.approved', 'device_authorization', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM device_authorizations
          WHERE id = ? AND status = 'approved' AND approval_marker = ?
        )
      `)
      .bind(
        auditId,
        auth.actor,
        activation.id,
        requestId(request),
        JSON.stringify({ platform: activation.platform, deviceName: activation.deviceName }),
        now.toISOString(),
        activation.id,
        approvalMarker,
      ),
  ]);

  if (Number(results[0]?.meta.changes ?? 0) === 0) {
    return apiError(
      "ACTIVATION_NOT_PENDING",
      "That television code was approved or closed by another request.",
      409,
    );
  }

  return Response.json(
    {
      status: "approved",
      deviceName: activation.deviceName,
      platform: activation.platform,
    },
    { headers: { "cache-control": "no-store" } },
  );
}

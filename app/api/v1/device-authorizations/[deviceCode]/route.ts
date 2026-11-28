import { getD1 } from "../../../../../db";
import { sha256Hex } from "../../../../../lib/server/crypto";
import { apiError } from "../../../../../lib/server/request";

type RouteContext = { params: Promise<{ deviceCode: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { deviceCode } = await context.params;
  if (!deviceCode || deviceCode.length > 100) {
    return apiError("INVALID_DEVICE_CODE", "The device code is invalid.");
  }

  const codeHash = await sha256Hex(deviceCode);
  const db = getD1();
  const activation = await db
    .prepare(
      `
      SELECT id, status, expires_at AS expiresAt,
             poll_interval_seconds AS pollIntervalSeconds,
             last_polled_at AS lastPolledAt
      FROM device_authorizations
      WHERE device_code_hash = ?
      LIMIT 1
    `,
    )
    .bind(codeHash)
    .first<{
      id: string;
      status: string;
      expiresAt: string;
      pollIntervalSeconds: number;
      lastPolledAt: string | null;
    }>();

  if (!activation) return apiError("DEVICE_CODE_NOT_FOUND", "The device code was not found.", 404);

  const now = new Date();
  if (activation.status === "approved") {
    return Response.json(
      { status: "approved", interval: activation.pollIntervalSeconds },
      { headers: { "cache-control": "no-store" } },
    );
  }
  if (new Date(activation.expiresAt).getTime() <= now.getTime()) {
    await db
      .prepare(
        "UPDATE device_authorizations SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending'",
      )
      .bind(now.toISOString(), activation.id)
      .run();
    return Response.json(
      { status: "expired" },
      { status: 410, headers: { "cache-control": "no-store" } },
    );
  }

  const pollThreshold = new Date(
    now.getTime() - activation.pollIntervalSeconds * 1000,
  ).toISOString();
  const pollClaim = await db
    .prepare(
      `
      UPDATE device_authorizations
      SET last_polled_at = ?, updated_at = ?
      WHERE id = ? AND (last_polled_at IS NULL OR last_polled_at <= ?)
    `,
    )
    .bind(now.toISOString(), now.toISOString(), activation.id, pollThreshold)
    .run();
  if (Number(pollClaim.meta.changes ?? 0) === 0) {
    const retryAfter = Math.max(
      1,
      Math.ceil(
        (new Date(activation.lastPolledAt ?? now.toISOString()).getTime() +
          activation.pollIntervalSeconds * 1000 -
          now.getTime()) /
          1000,
      ),
    );
    return Response.json(
      { status: "slow_down", interval: activation.pollIntervalSeconds + retryAfter },
      {
        status: 429,
        headers: { "cache-control": "no-store", "retry-after": String(retryAfter) },
      },
    );
  }

  return Response.json(
    { status: activation.status, interval: activation.pollIntervalSeconds },
    { headers: { "cache-control": "no-store" } },
  );
}

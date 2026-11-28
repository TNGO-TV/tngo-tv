import { getD1 } from "../../../../db";
import { randomToken, randomUserCode, sha256Hex } from "../../../../lib/server/crypto";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";

const platforms = new Set(["apple_tv", "android_tv", "google_tv", "fire_tv", "web_tv"]);

type DeviceAuthorizationRequest = {
  deviceId?: string;
  platform?: string;
  deviceName?: string;
  deviceTokenHash?: string;
};

export async function POST(request: Request) {
  if (
    request.headers.has("origin") ||
    request.headers.has("sec-fetch-site") ||
    request.headers.has("referer")
  ) {
    const denied = requireSameOrigin(request);
    if (denied) return denied;
  }
  const db = getD1();
  const nowMs = Date.now();
  const since = nowMs - 600000;
  const fingerprint = await sha256Hex(
    "device-authorization|" + (request.headers.get("cf-connecting-ip") || "unknown"),
  );
  const [, , reservation] = await db.batch([
    db
      .prepare("DELETE FROM device_authorizations WHERE expires_at <= ?")
      .bind(new Date(nowMs).toISOString()),
    db.prepare("DELETE FROM device_authorization_attempts WHERE requested_at <= ?").bind(since),
    db
      .prepare(
        "INSERT INTO device_authorization_attempts(ip_hash,requested_at) SELECT ?,? WHERE (SELECT COUNT(*) FROM device_authorization_attempts WHERE ip_hash=? AND requested_at>?)<10",
      )
      .bind(fingerprint, nowMs, fingerprint, since),
  ]);
  if (!reservation.meta.changes)
    return Response.json(
      {
        error: "ACTIVATION_RATE_LIMITED",
        message: "Wait before requesting another television code.",
      },
      { status: 429, headers: { "cache-control": "no-store", "retry-after": "600" } },
    );
  const tooLarge = () => apiError("REQUEST_TOO_LARGE", "The request is too large.", 413);
  if (Number(request.headers.get("content-length")) > 2048) return tooLarge();
  let payload: DeviceAuthorizationRequest;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error("Missing body");
    const bytes = new Uint8Array(2048);
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (length + value.byteLength > bytes.length) {
          await reader.cancel();
          return tooLarge();
        }
        bytes.set(value, length);
        length += value.byteLength;
      }
    } finally {
      reader.releaseLock();
    }
    payload = JSON.parse(new TextDecoder().decode(bytes.subarray(0, length)));
    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      [payload.deviceId, payload.deviceName, payload.platform, payload.deviceTokenHash].some(
        (v) => v !== undefined && typeof v !== "string",
      )
    )
      throw new Error("Invalid body");
  } catch {
    return apiError("INVALID_JSON", "The request body must be valid JSON.");
  }
  const deviceId = payload.deviceId?.trim() ?? "";
  const platform = payload.platform?.trim() ?? "";
  const deviceName = payload.deviceName?.trim().slice(0, 100) || "TNGO television";
  const deviceTokenHash = payload.deviceTokenHash?.trim().toLowerCase() ?? "";

  if (!deviceId || deviceId.length > 160 || !platforms.has(platform)) {
    return apiError("INVALID_DEVICE", "A supported platform and device identifier are required.");
  }
  if (!/^[a-f0-9]{64}$/.test(deviceTokenHash)) {
    return apiError(
      "INVALID_DEVICE_TOKEN_HASH",
      "The device must generate a 256-bit secret and send only its SHA-256 hash.",
    );
  }

  const oneMinuteAgo = new Date(Date.now() - 60 * 1000).toISOString();
  const recentAttempts = await db
    .prepare(
      `
      SELECT COUNT(*) AS count
      FROM device_authorizations
      WHERE device_identifier = ? AND created_at > ?
    `,
    )
    .bind(deviceId, oneMinuteAgo)
    .first<{ count: number }>();
  if (Number(recentAttempts?.count ?? 0) >= 5) {
    return Response.json(
      {
        error: "ACTIVATION_RATE_LIMITED",
        message: "Wait before requesting another television code.",
      },
      { status: 429, headers: { "cache-control": "no-store", "retry-after": "60" } },
    );
  }

  let deviceCode = "";
  let userCode = "";
  let deviceCodeHash = "";
  let userCodeHash = "";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    deviceCode = randomToken(32);
    userCode = randomUserCode();
    [deviceCodeHash, userCodeHash] = await Promise.all([
      sha256Hex(deviceCode),
      sha256Hex(userCode.replace("-", "")),
    ]);
    const collision = await db
      .prepare(
        `
        SELECT 1
        FROM device_authorizations
        WHERE device_code_hash = ? OR user_code_hash = ?
        LIMIT 1
      `,
      )
      .bind(deviceCodeHash, userCodeHash)
      .first();
    if (!collision) break;
    deviceCode = "";
  }
  if (!deviceCode) {
    return apiError(
      "ACTIVATION_CODE_UNAVAILABLE",
      "A television code could not be allocated.",
      503,
    );
  }

  const id = `activation_${crypto.randomUUID()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);

  await db
    .prepare(
      `
      INSERT INTO device_authorizations
        (id, device_code_hash, user_code_hash, device_token_hash,
         device_identifier, platform, device_name, status, expires_at,
         poll_interval_seconds, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, 5, ?, ?)
    `,
    )
    .bind(
      id,
      deviceCodeHash,
      userCodeHash,
      deviceTokenHash,
      deviceId,
      platform,
      deviceName,
      expiresAt.toISOString(),
      now.toISOString(),
      now.toISOString(),
    )
    .run();

  const origin = new URL(request.url).origin;
  return Response.json(
    {
      deviceCode,
      userCode,
      verificationUri: `${origin}/activate`,
      verificationUriComplete: `${origin}/activate?code=${encodeURIComponent(userCode)}`,
      expiresIn: 600,
      interval: 5,
    },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}

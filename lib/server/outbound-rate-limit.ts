import { sha256Hex } from "./crypto";

/** Atomic per-edge-IP budget. A missing edge address shares the strict fallback bucket. */
export async function allowOutboundRequest(db: D1Database, request: Request, now = Date.now()) {
  const address = request.headers.get("cf-connecting-ip")?.slice(0, 64) || "unknown";
  const key = "outbound:" + (await sha256Hex(address));
  const window = Math.floor(now / 60000);
  const result = await db
    .prepare(
      "INSERT INTO invitation_rate_limits(key,window,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET window=excluded.window,count=CASE WHEN invitation_rate_limits.window=excluded.window THEN invitation_rate_limits.count+1 ELSE 1 END WHERE invitation_rate_limits.window<>excluded.window OR invitation_rate_limits.count<60 RETURNING count",
    )
    .bind(key, window)
    .first<{ count: number }>();
  await db
    .prepare(
      "DELETE FROM invitation_rate_limits WHERE key IN (SELECT key FROM invitation_rate_limits WHERE key >= 'outbound:' AND key < 'outbound;' AND window < ? LIMIT 100)",
    )
    .bind(window - 1440)
    .run();
  return Boolean(result);
}

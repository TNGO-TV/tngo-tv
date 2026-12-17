import { getD1 } from "../../../db";
import { logError } from "../../../lib/server/log";

export async function GET(request: Request) {
  try {
    const result = await getD1().prepare("SELECT 1 AS healthy").first<{ healthy: number }>();
    if (result?.healthy !== 1) throw new Error("Health check unavailable");
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    logError("health.database", error, { request, status: 503 });
    return Response.json({ ok: false }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

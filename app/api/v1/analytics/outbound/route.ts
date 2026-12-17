import { allowOutboundRequest } from "../../../../../lib/server/outbound-rate-limit";
import { requireSameOrigin } from "../../../../../lib/server/request";
import { getD1 } from "../../../../../db";
import { isProductionReferralOrigin } from "../../../../../lib/domain/outbound-link";
import { JsonBodyError, readJsonBody } from "../../../../../lib/server/json-body";
import { logError } from "../../../../../lib/server/log";
import {
  parseOutboundClick,
  recordOutboundClick,
} from "../../../../../lib/server/outbound-referrals";

export async function POST(request: Request) {
  const respond = (status: number) =>
    new Response(null, { status, headers: { "cache-control": "no-store" } });
  const origin = new URL(request.url).origin;
  if (!isProductionReferralOrigin(origin)) return respond(404);
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const source = URL.parse(request.headers.get("referer") ?? "");
  if (request.headers.get("origin") !== origin || source?.origin !== origin) return respond(403);
  try {
    if (!(await allowOutboundRequest(getD1(), request)))
      return new Response(null, {
        status: 429,
        headers: { "cache-control": "no-store", "retry-after": "60" },
      });
    const click = parseOutboundClick(await readJsonBody(request, 8192), source.pathname, origin);
    if (!click || !(await recordOutboundClick(getD1(), click))) return respond(400);
    return respond(204);
  } catch (error) {
    if (error instanceof JsonBodyError)
      return respond(error.code === "PAYLOAD_TOO_LARGE" ? 413 : 400);
    logError("analytics.outbound", error, { request, status: 503 });
    return respond(503);
  }
}

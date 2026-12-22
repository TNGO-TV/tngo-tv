import { logError } from "../../../../../lib/server/log";
import { loadMobileSquad } from "../../../../../lib/server/mobile-catalogue";
import { apiError } from "../../../../../lib/server/request";

const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

export async function GET(request?: Request) {
  try {
    return Response.json(await loadMobileSquad(), { headers });
  } catch (error) {
    if (!request?.signal?.aborted) logError("public.mobile.squad", error, { request, status: 503 });
    return apiError("MOBILE_SQUAD_UNAVAILABLE", "Squad is temporarily unavailable.", 503);
  }
}

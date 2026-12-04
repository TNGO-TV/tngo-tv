import { logError } from "../../../../../lib/server/log";
import { loadMobileCatalogue } from "../../../../../lib/server/mobile-catalogue";
import { apiError } from "../../../../../lib/server/request";

const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

export async function GET(request?: Request) {
  try {
    return Response.json(await loadMobileCatalogue(), { headers });
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.mobile.catalogue", error, { request, status: 503 });
    }

    return apiError(
      "MOBILE_CATALOGUE_UNAVAILABLE",
      "The catalogue is temporarily unavailable.",
      503,
    );
  }
}

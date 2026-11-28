import { loadMobileCatalogue } from "../../../../../lib/server/mobile-catalogue";
import { apiError } from "../../../../../lib/server/request";

const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

export async function GET() {
  try {
    return Response.json(await loadMobileCatalogue(), { headers });
  } catch {
    return apiError(
      "MOBILE_CATALOGUE_UNAVAILABLE",
      "The catalogue is temporarily unavailable.",
      503,
    );
  }
}

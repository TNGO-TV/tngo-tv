import { logError } from "../../../../../../lib/server/log";
import { loadMobileBrand } from "../../../../../../lib/server/mobile-catalogue";
import { apiError } from "../../../../../../lib/server/request";

const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  try {
    const brand = await loadMobileBrand(slug);
    if (!brand) return apiError("MOBILE_BRAND_NOT_FOUND", "This brand is not available.", 404);
    return Response.json(brand, { headers });
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.mobile.brand", error, { request, status: 503 });
    }

    return apiError("MOBILE_BRAND_UNAVAILABLE", "This brand is temporarily unavailable.", 503);
  }
}

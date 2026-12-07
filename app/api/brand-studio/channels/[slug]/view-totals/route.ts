import { logError } from "../../../../../../lib/server/log";
import { brandStudioError, requireBrandChannel } from "../../../../../../lib/server/brand-studio";
import { channelViewTotals } from "../../../../../../lib/server/film-views";

type Context = { params: Promise<{ slug: string }> };
const PERIODS = new Set([7, 30, 90, 365]);

/** A channel's views for a period: verified paid members and free viewers as separate lines. */
export async function GET(request: Request, context: Context) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_viewer");
  if (auth.response) return auth.response;
  const requested = Number(new URL(request.url).searchParams.get("days") ?? 30);
  const days = PERIODS.has(requested) ? requested : 30;
  try {
    return Response.json(await channelViewTotals(auth.channel, days), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    const response = brandStudioError(error);
    if (response.status >= 500 && !request.signal.aborted)
      logError("studio.view-totals", error, { request, status: response.status });
    return response;
  }
}

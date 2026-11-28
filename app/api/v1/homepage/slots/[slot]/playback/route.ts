import { logError } from "../../../../../../../lib/server/log";
import { PAYWALL_ENFORCED } from "../../../../../../../lib/domain/access";
import { getAccess } from "../../../../../../../lib/server/access";
import { publishedHomePlayback } from "../../../../../../../lib/server/home-editorial";

export async function GET(request: Request, context: { params: Promise<{ slot: string }> }) {
  const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
  try {
    if (PAYWALL_ENFORCED && (await getAccess(request)).level === "visitor") {
      return Response.json({ error: "MEMBERSHIP_REQUIRED" }, { status: 403, headers });
    }
    const { slot } = await context.params;
    const manifestUrl = await publishedHomePlayback(slot);
    if (!manifestUrl) return Response.json({ error: "FILM_UNAVAILABLE" }, { status: 404, headers });
    return Response.json({ kind: "stream_hls", manifestUrl }, { headers });
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.home.playback", error, { request, status: 503 });
    }

    return Response.json({ error: "PLAYBACK_UNAVAILABLE" }, { status: 503, headers });
  }
}

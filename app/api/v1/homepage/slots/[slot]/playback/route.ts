import { publishedHomePlayback } from "../../../../../../../lib/server/home-editorial";

export async function GET(_request: Request, context: { params: Promise<{ slot: string }> }) {
  const { slot } = await context.params;
  const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
  try {
    const manifestUrl = await publishedHomePlayback(slot);
    if (!manifestUrl) return Response.json({ error: "FILM_UNAVAILABLE" }, { status: 404, headers });
    return Response.json({ kind: "stream_hls", manifestUrl }, { headers });
  } catch {
    return Response.json({ error: "PLAYBACK_UNAVAILABLE" }, { status: 503, headers });
  }
}

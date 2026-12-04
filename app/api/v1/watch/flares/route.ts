import { logError } from "../../../../../lib/server/log";
import { watchFlares } from "../../../../../lib/server/watch-catalogue";

const headers = { "cache-control": "no-store" };
/** Recheck live channel/publication eligibility when the later row approaches view. */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const channel = query.get("channel"),
    page = query.get("page") ?? "1";
  if (
    [...query.keys()].some((key) => !["channel", "page"].includes(key)) ||
    query.getAll("channel").length > 1 ||
    query.getAll("page").length > 1 ||
    (channel !== null && (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(channel) || channel.length > 100)) ||
    !/^[1-4]$/.test(page)
  )
    return Response.json({ error: "INVALID_QUERY" }, { status: 400, headers });
  try {
    const rows = await watchFlares(channel),
      offset = (Number(page) - 1) * 12;
    const next = new URLSearchParams({
      ...(channel ? { channel } : {}),
      tab: "flares",
      page: String(Number(page) + 1),
    });
    return Response.json(
      {
        items: rows.slice(offset, offset + 12),
        more: offset + 12 < rows.length ? `/watch?${next}#watch-flares` : null,
      },
      { headers },
    );
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.watch.flares", error, { request, status: 503 });
    }

    return Response.json({ error: "UNAVAILABLE" }, { status: 503, headers });
  }
}

import { logError } from "../../../../lib/server/log";
import type { ShortFormCursor } from "../../../../lib/server/public-watch-film";
import { getPublicFlaresPage } from "../../../../lib/server/public-flares";
const headers = { "cache-control": "no-store" };
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  if (
    [...query.keys()].some((key) => !["channel", "cursor"].includes(key)) ||
    query.getAll("channel").length > 1 ||
    query.getAll("cursor").length > 1
  ) {
    return Response.json({ message: "This page link is invalid." }, { status: 400, headers });
  }
  const channel = query.get("channel");
  if (
    (channel !== null && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(channel)) ||
    (channel?.length ?? 0) > 100
  ) {
    return Response.json({ message: "Choose a valid channel." }, { status: 400, headers });
  }
  const encoded = query.get("cursor");
  let cursor: ShortFormCursor | null = null;
  if (encoded !== null) {
    try {
      if (!encoded || encoded.length > 1000) throw Error();
      const parsed = JSON.parse(atob(encoded));
      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed) ||
        Object.keys(parsed).sort().join(",") !== "id,publishedAt" ||
        typeof parsed.id !== "string" ||
        !/^[A-Za-z0-9_-]{1,200}$/.test(parsed.id) ||
        typeof parsed.publishedAt !== "string" ||
        parsed.publishedAt.length > 40 ||
        !Number.isFinite(Date.parse(parsed.publishedAt))
      )
        throw Error();
      // Historical SQLite publication timestamps have no zone but are UTC, never server-local time.
      const legacy = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?)?$/.test(
        parsed.publishedAt,
      );
      const timestamp = legacy
        ? parsed.publishedAt.length === 10
          ? parsed.publishedAt + "T00:00:00.000Z"
          : parsed.publishedAt.replace(" ", "T") + "Z"
        : parsed.publishedAt;
      cursor = { id: parsed.id, publishedAt: new Date(timestamp).toISOString() };
    } catch {
      return Response.json(
        { message: "This page link is invalid. Start again from the first page." },
        { status: 400, headers },
      );
    }
  }
  try {
    const page = await getPublicFlaresPage(channel, cursor);
    return Response.json(
      {
        items: page.items.map((item) => ({
          id: item.id,
          title: item.title,
          description: item.description,
          channelSlug: item.channelSlug,
          channelName: item.channelName,
          watchPagePath: `/watch/films/${encodeURIComponent(item.id)}`,
          artworkPath: item.artworkPath,
          thumbnailPath: item.thumbnailPath,
          durationMs: item.durationMs,
        })),
        nextCursor: page.next ? btoa(JSON.stringify(page.next)) : null,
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
      logError("public.stories.list", error, { request, status: 503 });
    }

    return Response.json(
      { message: "Videos could not be loaded. Please try again." },
      { status: 503, headers },
    );
  }
}

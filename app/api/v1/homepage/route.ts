import { logError } from "../../../../lib/server/log";
import { publicHomepage } from "../../../../lib/server/homepage";
import { publishedHomeMedia } from "../../../../lib/server/home-editorial";
import { listCalendarEvents } from "../../../../lib/server/calendar";
import { withSchedule } from "../../../../lib/domain/calendar-schedule";
import { publicCalendarEvent, publicHomeMedia } from "../../../../lib/domain/public-home-api";
export const dynamic = "force-dynamic";
export async function GET(request?: Request) {
  try {
    const [content, media, events] = await Promise.all([
      publicHomepage(),
      publishedHomeMedia(),
      listCalendarEvents({ upcoming: true, limit: 5 }),
    ]);
    return Response.json(
      {
        content,
        media: publicHomeMedia(media),
        events: withSchedule(events, { upcoming: true, limit: 5 })
          .map(publicCalendarEvent)
          .filter((event) => event !== null),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.home.content", error, { request, status: 503 });
    }

    return Response.json(
      { error: "HOMEPAGE_UNAVAILABLE" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}

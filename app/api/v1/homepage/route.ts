import { publicHomepage } from "../../../../lib/server/homepage";
import { publishedHomeMedia } from "../../../../lib/server/home-editorial";
import { listCalendarEvents } from "../../../../lib/server/calendar";
import { publicCalendarEvent, publicHomeMedia } from "../../../../lib/domain/public-home-api";
export const dynamic = "force-dynamic";
export async function GET() {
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
        events: events.map(publicCalendarEvent).filter((event) => event !== null),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "HOMEPAGE_UNAVAILABLE" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}

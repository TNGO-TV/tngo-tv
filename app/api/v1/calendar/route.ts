import { logError } from "../../../../lib/server/log";
import { listCalendarEvents } from "../../../../lib/server/calendar";
import { withSchedule } from "../../../../lib/domain/calendar-schedule";
import { publicCalendarEvent } from "../../../../lib/domain/public-home-api";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "no-store" };
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const month = params.get("month") ?? undefined;
  const limit = params.has("limit") ? Number(params.get("limit")) : 100;
  const upcoming = params.get("upcoming");
  if (month !== undefined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    return Response.json({ error: "INVALID_MONTH" }, { status: 400, headers });
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    return Response.json({ error: "INVALID_LIMIT" }, { status: 400, headers });
  if (upcoming !== null && upcoming !== "true" && upcoming !== "false")
    return Response.json({ error: "INVALID_UPCOMING" }, { status: 400, headers });
  try {
    const filter = { month, limit, upcoming: upcoming === "true" };
    const events = withSchedule(await listCalendarEvents(filter), filter);
    return Response.json(
      { events: events.map(publicCalendarEvent).filter((event) => event !== null) },
      { headers },
    );
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.calendar.list", error, { request, status: 503 });
    }

    return Response.json({ error: "CALENDAR_UNAVAILABLE" }, { status: 503, headers });
  }
}

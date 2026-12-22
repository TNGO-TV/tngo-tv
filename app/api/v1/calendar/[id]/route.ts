import { logError } from "../../../../../lib/server/log";
import { getCalendarEvent } from "../../../../../lib/server/calendar";
import { SCHEDULED_CALENDAR_EVENTS } from "../../../../../lib/domain/calendar-schedule";
import { publicCalendarEvent } from "../../../../../lib/domain/public-home-api";
export const dynamic = "force-dynamic";
const headers = { "cache-control": "no-store" };
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(id))
    return Response.json({ error: "EVENT_NOT_FOUND" }, { status: 404, headers });
  try {
    const record =
      (await getCalendarEvent(id)) ?? SCHEDULED_CALENDAR_EVENTS.find((entry) => entry.id === id);
    const event = record ? publicCalendarEvent(record) : null;
    return event
      ? Response.json({ event }, { headers })
      : Response.json({ error: "EVENT_NOT_FOUND" }, { status: 404, headers });
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.calendar.event", error, { request, status: 503 });
    }

    return Response.json({ error: "CALENDAR_UNAVAILABLE" }, { status: 503, headers });
  }
}

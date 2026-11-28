import { logError } from "../../../../lib/server/log";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { listCalendarEvents, saveCalendarEvent } from "../../../../lib/server/calendar";
import { CalendarInputError } from "../../../../lib/domain/calendar";
import { apiError } from "../../../../lib/server/request";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(await listCalendarEvents({ studio: true }), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.calendar.get", error, { request, status: 503 });
    return apiError("CALENDAR_UNAVAILABLE", "Calendar unavailable.", 503);
  }
}
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    if (!request.headers.get("content-type")?.includes("application/json"))
      return apiError("CONTENT_TYPE", "Send JSON.", 415);
    const reader = request.body?.getReader();
    if (!reader) return apiError("BODY_REQUIRED", "Event required.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 12000) {
        await reader.cancel();
        return apiError("TOO_LARGE", "Event too large.", 413);
      }
      chunks.push(value);
    }
    const data = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
      data.set(c, at);
      at += c.length;
    }
    const input = JSON.parse(new TextDecoder().decode(data));
    return Response.json(await saveCalendarEvent(input, auth.actor), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof CalendarInputError) {
      if (
        e.status >= 500 &&
        !request.signal.aborted &&
        !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
      )
        logError("studio.calendar.post", e, { request, status: e.status });
      return apiError("EVENT_INPUT", e.message, e.status);
    }
    if (e instanceof SyntaxError) return apiError("INVALID_JSON", "Invalid event JSON.");
    if (
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("studio.calendar.post", e, { request, status: 503 });
    return apiError("EVENT_SAVE_FAILED", "Event could not save.", 503);
  }
}

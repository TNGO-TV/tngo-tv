import { logError } from "../../../../../lib/server/log";
import { recordPrerollEvent } from "../../../../../lib/server/prerolls";
import { requireSameOrigin } from "../../../../../lib/server/request";

/** Counts an impression, completion, skip or click for a pre-roll the server served. */
export async function POST(request: Request) {
  const origin = requireSameOrigin(request);
  if (origin) return origin;
  const body = (await request.json().catch(() => null)) as {
    ticket?: unknown;
    event?: unknown;
  } | null;
  try {
    await recordPrerollEvent(body?.ticket, body?.event);
  } catch (reason) {
    if (!request.signal.aborted && !(reason instanceof Error && reason.name === "AbortError"))
      logError("public.prerolls.event", reason, { request, status: 204 });
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

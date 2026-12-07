import { logError } from "../../../../lib/server/log";
import { servePreroll } from "../../../../lib/server/prerolls";

const MEDIA_KEY = /^(?:official|creator|business):[A-Za-z0-9_.:-]{1,130}$/;
const headers = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

/** The pre-roll before a free viewer's film, or null. A failure never blocks the film. */
export async function GET(request: Request) {
  const film = new URL(request.url).searchParams.get("film") ?? "";
  if (!MEDIA_KEY.test(film)) return Response.json({ preroll: null }, { status: 400, headers });
  try {
    return Response.json({ preroll: await servePreroll(film) }, { headers });
  } catch (reason) {
    if (!request.signal.aborted && !(reason instanceof Error && reason.name === "AbortError"))
      logError("public.prerolls.serve", reason, { request, status: 200 });
    return Response.json({ preroll: null }, { headers });
  }
}

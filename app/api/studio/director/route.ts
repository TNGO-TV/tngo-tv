import { logError } from "../../../../lib/server/log";
import { env } from "cloudflare:workers";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { DIRECTOR_CONTRACT } from "../../../../lib/domain/director";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const auth = await requireStudioOwner(request);
    if (auth.response) return auth.response;
    if (env.TNGO_STUDIO_DIRECTOR_ENABLED !== "true") return new Response(null, { status: 404 });
    // No provider/session/tenant bridge has been configured or authorized. Never ship fixture jobs.
    return Response.json(
      { contract: DIRECTOR_CONTRACT, enabled: true, fixture: false, role: "director", jobs: [] },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    logError("studio.director.boundary", error, { request, status: 503 });
    return Response.json(
      { message: "The Studio worker connection is unavailable." },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }
}

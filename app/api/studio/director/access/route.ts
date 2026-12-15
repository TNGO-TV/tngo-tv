import { env } from "cloudflare:workers";
import { requireStudioOwner } from "../../../../../lib/server/studio";
import { logError } from "../../../../../lib/server/log";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const auth = await requireStudioOwner(request);
    if (auth.response) return auth.response;
    return Response.json(
      {
        enabled: env.TNGO_STUDIO_DIRECTOR_ENABLED === "true",
        fixtureControls: false,
        offlineReview: Boolean(env.TNGO_DIRECTOR_OPLI),
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    logError("studio.director.access", error, { request, status: 503 });
    return Response.json(
      { enabled: false },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }
}

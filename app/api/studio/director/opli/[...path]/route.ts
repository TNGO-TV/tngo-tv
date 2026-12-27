import { logError } from "../../../../../../lib/server/log";
import { actorUserId } from "../../../../../../lib/server/request";
import { directorOpliRequest } from "../../../../../../lib/server/director-opli";
import { env } from "cloudflare:workers";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

export const dynamic = "force-dynamic";
async function unavailable(request: Request) {
  try {
    const auth = await requireStudioOwner(request, {
      sameOrigin: !["GET", "HEAD"].includes(request.method),
    });
    if (auth.response) return auth.response;
    if (env.TNGO_STUDIO_DIRECTOR_ENABLED !== "true") return new Response(null, { status: 404 });
    if (env.TNGO_DIRECTOR_OPLI && actorUserId())
      return await directorOpliRequest(
        request,
        env.TNGO_DIRECTOR_OPLI,
        `${auth.organizationId}:${actorUserId()}`,
        { secret: env.TNGO_MEDIA_SOURCE_SIGNING_SECRET },
      );
    // Fail closed until a server-owned, tenant-scoped session transport is separately connected.
    // Never forward browser-supplied keys, cookies, tenant IDs or upstream URLs.
    return Response.json(
      { message: "The Studio worker connection is not configured." },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    logError("studio.director.boundary", error, { request, status: 503 });
    return Response.json(
      { message: "The Studio worker connection is unavailable." },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }
}
export const GET = unavailable;
export const POST = unavailable;

export const HEAD = unavailable;

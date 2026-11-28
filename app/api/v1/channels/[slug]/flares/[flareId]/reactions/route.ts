import {
  flareVisitorFromRequest,
  recordFlareReaction,
} from "../../../../../../../../lib/server/brand-flares";
import { requireSameOrigin } from "../../../../../../../../lib/server/request";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string; flareId: string }> },
) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const { slug, flareId } = await context.params;
  let payload: { kind?: string };
  try {
    payload = (await request.json()) as { kind?: string };
  } catch {
    return Response.json({ message: "The request body must be valid JSON." }, { status: 400 });
  }
  const visitorId = await flareVisitorFromRequest(request);
  if (!visitorId)
    return Response.json(
      { message: "Reload the page before reacting." },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  const result = await recordFlareReaction(slug, flareId, payload.kind ?? "", visitorId);
  if (!result)
    return Response.json(
      { message: "That reaction could not be saved." },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  if ("limited" in result) {
    return Response.json(
      { message: "That reaction can be tried again later." },
      { status: 429, headers: { "cache-control": "no-store" } },
    );
  }
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}

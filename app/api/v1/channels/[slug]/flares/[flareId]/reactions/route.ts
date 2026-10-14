import { recordFlareReaction } from "../../../../../../../../lib/server/brand-flares";
import { requireSameOrigin } from "../../../../../../../../lib/server/request";

export async function POST(request: Request, context: { params: Promise<{ slug: string; flareId: string }> }) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const { slug, flareId } = await context.params;
  let payload: { kind?: string; actorKey?: string };
  try {
    payload = await request.json() as { kind?: string; actorKey?: string };
  } catch {
    return Response.json({ message: "The request body must be valid JSON." }, { status: 400 });
  }
  const result = await recordFlareReaction(slug, flareId, payload.kind ?? "", payload.actorKey ?? "");
  if (!result) return Response.json({ message: "That reaction could not be saved." }, { status: 400 });
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}

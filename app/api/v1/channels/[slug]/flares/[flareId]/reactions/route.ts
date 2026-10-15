import { flareAccountKey, recordFlareReaction } from "../../../../../../../../lib/server/brand-flares";
import { requireSameOrigin, requireViewer } from "../../../../../../../../lib/server/request";

export async function POST(request: Request, context: { params: Promise<{ slug: string; flareId: string }> }) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const viewer = await requireViewer(request);
  if (viewer.response) return viewer.response;
  const { slug, flareId } = await context.params;
  let payload: { kind?: string };
  try {
    payload = await request.json() as { kind?: string };
  } catch {
    return Response.json({ message: "The request body must be valid JSON." }, { status: 400 });
  }
  const accountKey = await flareAccountKey(request);
  if (!accountKey) {
    return Response.json({ message: "Sign in to react to a Flare." }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const result = await recordFlareReaction(slug, flareId, payload.kind ?? "", accountKey);
  if (!result) return Response.json({ message: "That reaction could not be saved." }, { status: 400, headers: { "cache-control": "no-store" } });
  if ("limited" in result) {
    return Response.json({ message: "That reaction can be tried again later." }, { status: 429, headers: { "cache-control": "no-store" } });
  }
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}

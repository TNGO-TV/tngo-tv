import { flareAccountKey, saveFlare } from "../../../../../../../../lib/server/brand-flares";
import { requireSameOrigin, requireViewer } from "../../../../../../../../lib/server/request";

export async function POST(request: Request, context: { params: Promise<{ slug: string; flareId: string }> }) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const viewer = await requireViewer(request);
  if (viewer.response) return viewer.response;
  const { slug, flareId } = await context.params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !/^flare_[a-f0-9]{32}$/.test(flareId)) {
    return Response.json({ message: "That Flare was not found." }, { status: 404, headers: { "cache-control": "no-store" } });
  }
  let payload: { saved?: boolean };
  try {
    payload = await request.json() as { saved?: boolean };
  } catch {
    return Response.json({ message: "The request body must be valid JSON." }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  if (typeof payload.saved !== "boolean") {
    return Response.json({ message: "Choose whether to save this Flare." }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  const accountKey = await flareAccountKey(request);
  if (!accountKey) {
    return Response.json({ message: "Sign in to save a Flare." }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const result = await saveFlare(slug, flareId, accountKey, payload.saved);
  if (!result) return Response.json({ message: "That Flare could not be saved." }, { status: 400, headers: { "cache-control": "no-store" } });
  return Response.json({ saved: result.saved }, { headers: { "cache-control": "no-store" } });
}

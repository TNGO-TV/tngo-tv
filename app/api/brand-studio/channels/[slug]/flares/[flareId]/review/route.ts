import { setFlareReview } from "../../../../../../../../lib/server/brand-flares";
import { BrandStudioInputError, brandStudioError, requireBrandChannel } from "../../../../../../../../lib/server/brand-studio";

export async function POST(request: Request, context: { params: Promise<{ slug: string; flareId: string }> }) {
  try {
    const { slug, flareId } = await context.params;
    const auth = await requireBrandChannel(request, slug, "owner", { sameOrigin: true });
    if (auth.response) return auth.response;
    if (!auth.principal.isOwner) {
      throw new BrandStudioInputError("FLARE_REVIEW_REQUIRED", "A Flare stays private until TNGO approves it.", 403);
    }
    if (!/^flare_[a-f0-9]{32}$/.test(flareId)) {
      throw new BrandStudioInputError("FLARE_NOT_FOUND", "That Flare was not found.", 404);
    }
    const payload = await request.json() as { action?: string };
    const state = payload.action === "approve" ? "live" : payload.action === "hold" ? "hold" : "";
    if (!state) throw new BrandStudioInputError("FLARE_REVIEW_REQUIRED", "Choose approve or hold.");
    const saved = await setFlareReview(auth.channel.id, flareId, state);
    if (!saved) throw new BrandStudioInputError("FLARE_NOT_FOUND", "That Flare was not found.", 404);
    return Response.json(saved, { headers: { "cache-control": "private, no-store" } });
  } catch (reason) {
    return brandStudioError(reason);
  }
}

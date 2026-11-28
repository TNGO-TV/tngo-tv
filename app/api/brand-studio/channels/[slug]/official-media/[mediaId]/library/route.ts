import {
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../../lib/server/brand-studio";
import {
  getVideoDetails,
  saveCategory,
  type BrandVideoCategory,
} from "../../../../../../../../lib/server/brand-video-library";

type Context = { params: Promise<{ slug: string; mediaId: string }> };
export async function PATCH(request: Request, context: Context) {
  const { slug, mediaId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor", { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const input = await readBoundedJson<{
      expectedVersion: number;
      category: BrandVideoCategory;
      showOnChannel?: boolean;
      videoFormat?: "standard" | "short_form";
    }>(request);
    const videoDetails = await saveCategory(
      auth.channel.id,
      mediaId,
      auth.principal.actor,
      request,
      input,
      auth.channel.role,
    );
    return Response.json({ videoDetails }, { headers: { "cache-control": "private, no-store" } });
  } catch (reason) {
    return brandStudioError(reason);
  }
}

export async function GET(request: Request, context: Context) {
  const { slug, mediaId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_viewer");
  if (auth.response) return auth.response;
  try {
    return Response.json(
      { videoDetails: await getVideoDetails(auth.channel.id, mediaId) },
      {
        headers: { "cache-control": "private, no-store" },
      },
    );
  } catch (reason) {
    return brandStudioError(reason);
  }
}

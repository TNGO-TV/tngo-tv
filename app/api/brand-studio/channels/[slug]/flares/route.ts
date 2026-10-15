import { readImageInfo } from "../../../../../../lib/domain/news-image";
import { uploadStandardProblem } from "../../../../../../lib/domain/upload-standard";
import { canSubmitFlare, listStudioFlares, recordPrivateFlare } from "../../../../../../lib/server/brand-flares";
import { BrandStudioInputError, brandStudioError, requireBrandChannel } from "../../../../../../lib/server/brand-studio";
import { getMediaBucket } from "../../../../../../lib/server/storage";

const maxBytes = 8 * 1024 * 1024;

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
    if (auth.response) return auth.response;
    const items = await listStudioFlares(auth.channel.id);
    return Response.json({ items }, { headers: { "cache-control": "private, no-store" } });
  } catch (reason) {
    return brandStudioError(reason);
  }
}

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
    if (auth.response) return auth.response;
    if (!canSubmitFlare(auth.channel)) {
      throw new BrandStudioInputError("FLARE_REVIEW_REQUIRED", "A signed-in creator or official channel can submit a Flare. It stays private until it is approved.", 403);
    }
    const form = await request.formData();
    const body = String(form.get("body") ?? "").trim().replace(/\s+/g, " ");
    const alt = String(form.get("alt") ?? "").trim().replace(/\s+/g, " ");
    const rights = form.get("rightsConfirmed");
    const file = form.get("file");
    if (rights !== "on" && rights !== "true") {
      throw new BrandStudioInputError("FLARE_RIGHTS_REQUIRED", "Tick the rights box before this Flare can go on the brand page.");
    }
    if (body.length < 1 || body.length > 500) {
      throw new BrandStudioInputError("FLARE_MESSAGE_REQUIRED", "Write a message of 500 characters or fewer.");
    }
    if (alt.length < 1 || alt.length > 200) {
      throw new BrandStudioInputError("FLARE_ALT_REQUIRED", "Describe the photo in 200 characters or fewer.");
    }
    if (!(file instanceof File) || file.size <= 0 || file.size > maxBytes) {
      throw new BrandStudioInputError("FLARE_PHOTO_REQUIRED", "Choose one JPG, PNG or WebP photo under 8 MB.", 413);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const info = readImageInfo(bytes);
    const problem = uploadStandardProblem("flare", info?.width ?? null, info?.height ?? null);
    if (!info || problem) throw new BrandStudioInputError("FLARE_PHOTO_REJECTED", problem ?? "Flares must be JPG, PNG or WebP photos.");
    const id = `flare_${crypto.randomUUID().replaceAll("-", "")}`;
    const imageKey = `flares/org_tngo/${auth.channel.id}/${id}`;
    await getMediaBucket().put(imageKey, bytes, { httpMetadata: { contentType: info.type } });
    const saved = await recordPrivateFlare({
      id,
      channelId: auth.channel.id,
      body,
      alt,
      imageKey,
      width: info.width,
      height: info.height,
      actor: auth.principal.actor,
    });
    return Response.json(saved, { status: 201, headers: { "cache-control": "private, no-store" } });
  } catch (reason) {
    return brandStudioError(reason);
  }
}

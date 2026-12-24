import { HOTSPOT_IMAGE_MAX_BYTES } from "../../../../../../lib/domain/shop-hotspots";
import {
  HotspotError,
  hotspotReply,
  privateHotspotJson,
  readHotspotSceneImage,
  saveHotspotSceneImage,
} from "../../../../../../lib/server/shop-hotspots";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type Context = { params: Promise<{ sceneId: string }> };

const MULTIPART_LIMIT_BYTES = HOTSPOT_IMAGE_MAX_BYTES + 256 * 1024;

export async function GET(request: Request, context: Context) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const { sceneId } = await context.params;
  return hotspotReply(request, "studio.hotspots.image.read", async () => {
    const image = await readHotspotSceneImage(sceneId, false);
    if (!image) return new Response("Not found", { status: 404 });
    return new Response(image.body, {
      headers: {
        "content-type": image.contentType,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  });
}

export async function POST(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { sceneId } = await context.params;
  return hotspotReply(request, "studio.hotspots.image.upload", async () => {
    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MULTIPART_LIMIT_BYTES) {
      throw new HotspotError("HOTSPOT_IMAGE_TOO_LARGE", "Keep the build image under 8 MB.", 413);
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      throw new HotspotError(
        "HOTSPOT_IMAGE_INVALID",
        "Upload the build photo using multipart form data.",
      );
    }

    const form = await request.formData();
    const file = form.get("image");
    if (!(file instanceof File)) {
      throw new HotspotError("HOTSPOT_IMAGE_INVALID", "Attach an image file in the `image` field.");
    }
    if (file.size > HOTSPOT_IMAGE_MAX_BYTES) {
      throw new HotspotError("HOTSPOT_IMAGE_TOO_LARGE", "Keep the build image under 8 MB.", 413);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const saved = await saveHotspotSceneImage(sceneId, bytes, auth.actor);
    return privateHotspotJson(saved, 200);
  });
}

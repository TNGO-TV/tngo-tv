import { hotspotReply, readHotspotSceneImage } from "../../../../../../lib/server/shop-hotspots";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ sceneId: string }> };

export async function GET(request: Request, context: Context) {
  const { sceneId } = await context.params;
  return hotspotReply(request, "shop-hotspots.image", async () => {
    const image = await readHotspotSceneImage(sceneId, true);
    if (!image) return new Response("Not found", { status: 404 });
    return new Response(image.body, {
      headers: {
        "content-type": image.contentType,
        "cache-control": "public, max-age=3600",
        "x-content-type-options": "nosniff",
      },
    });
  });
}

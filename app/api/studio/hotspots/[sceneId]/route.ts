import { readBoundedJson } from "../../../../../lib/server/brand-studio";
import {
  deleteHotspotScene,
  hotspotReply,
  privateHotspotJson,
  updateHotspotScene,
} from "../../../../../lib/server/shop-hotspots";
import { requireStudioOwner } from "../../../../../lib/server/studio";

type Context = { params: Promise<{ sceneId: string }> };

export async function PATCH(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { sceneId } = await context.params;
  return hotspotReply(request, "studio.hotspots.update", async () => {
    const body = await readBoundedJson<Record<string, unknown>>(request, 64 * 1024);
    const scene = await updateHotspotScene(sceneId, body, auth.actor);
    return privateHotspotJson({ scene });
  });
}

export async function DELETE(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { sceneId } = await context.params;
  return hotspotReply(request, "studio.hotspots.delete", async () =>
    privateHotspotJson(await deleteHotspotScene(sceneId)),
  );
}

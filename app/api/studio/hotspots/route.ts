import { readBoundedJson } from "../../../../lib/server/brand-studio";
import {
  createHotspotScene,
  hotspotReply,
  listStudioHotspotDesk,
  privateHotspotJson,
} from "../../../../lib/server/shop-hotspots";
import { requireStudioOwner } from "../../../../lib/server/studio";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  return hotspotReply(request, "studio.hotspots.list", async () =>
    privateHotspotJson(await listStudioHotspotDesk()),
  );
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  return hotspotReply(request, "studio.hotspots.create", async () => {
    const body = await readBoundedJson<Record<string, unknown>>(request, 64 * 1024);
    const scene = await createHotspotScene(body, auth.actor);
    return privateHotspotJson({ scene }, 201);
  });
}

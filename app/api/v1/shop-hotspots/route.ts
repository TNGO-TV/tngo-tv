import {
  isHotspotPublicPlacement,
  type HotspotPublicPlacement,
} from "../../../../lib/domain/shop-hotspots";
import {
  HotspotError,
  hotspotReply,
  listPublishedHotspotScenes,
} from "../../../../lib/server/shop-hotspots";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return hotspotReply(request, "shop-hotspots.list", async () => {
    const rawPlacement = new URL(request.url).searchParams.get("placement")?.trim() ?? "";
    let placement: HotspotPublicPlacement | undefined;
    if (rawPlacement) {
      if (!isHotspotPublicPlacement(rawPlacement)) {
        throw new HotspotError(
          "HOTSPOT_PLACEMENT_INVALID",
          "Placement must be shop or live-shopping.",
          400,
        );
      }
      placement = rawPlacement;
    }
    const scenes = await listPublishedHotspotScenes(placement);
    return Response.json(
      { scenes },
      { headers: { "cache-control": "public, max-age=60, stale-while-revalidate=120" } },
    );
  });
}

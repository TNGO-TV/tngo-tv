import { getD1 } from "../../../../../db";
import { validBannerSlot } from "../../../../../lib/server/academy-banners";
import { getMediaBucket } from "../../../../../lib/server/storage";
export async function GET(request: Request, { params }: { params: Promise<{ slot: string }> }) {
  const { slot } = await params;
  if (!validBannerSlot(slot)) return new Response(null, { status: 404 });
  const banner = await getD1()
    .prepare(
      `SELECT b.headline,b.alt_text,b.destination,b.version,a.storage_key,a.mime_type FROM academy_banners b JOIN media_assets a ON a.id=b.asset_id AND a.organization_id=b.organization_id WHERE b.slot=? AND b.organization_id='org_tngo' AND b.status='active' AND a.status='ready' AND a.kind='partner_banner_image' LIMIT 1`,
    )
    .bind(slot)
    .first<{
      headline: string;
      alt_text: string;
      destination: string;
      version: number;
      storage_key: string;
      mime_type: string;
    }>();
  if (!banner) return Response.json({ banner: null }, { headers: { "cache-control": "no-store" } });
  if (new URL(request.url).searchParams.get("image") === "1") {
    const object = await getMediaBucket().get(banner.storage_key);
    if (!object) return new Response(null, { status: 404 });
    return new Response(object.body, {
      headers: {
        "content-type": banner.mime_type,
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
      },
    });
  }
  return Response.json(
    {
      banner: {
        headline: banner.headline,
        altText: banner.alt_text,
        destination: banner.destination,
        imageUrl: `/api/academy/banners/${encodeURIComponent(slot)}?image=1&v=${banner.version}`,
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}

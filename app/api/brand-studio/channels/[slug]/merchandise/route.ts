import { env } from "cloudflare:workers";
import { requireBrandChannel } from "../../../../../../lib/server/brand-studio";
import { getOdooMerchandiseCatalog } from "../../../../../../lib/server/odoo-business-catalog";
const headers = { "cache-control": "private, no-store" };
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_viewer");
  if (auth.response) return auth.response;
  if (new URL(request.url).search) return Response.json({ code: "INVALID_CATALOG_QUERY" }, { status: 400, headers });
  try {
    return Response.json({ ...(await getOdooMerchandiseCatalog(env.BUCKET, auth.channel.id)),
      checkout: "not_activated", inventoryAuthority: "odoo" }, { headers });
  } catch { return Response.json({ code: "CATALOG_UNAVAILABLE" }, { status: 503, headers }); }
}

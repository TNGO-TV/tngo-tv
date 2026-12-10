import { listPublishedShopProductsForSeo } from "../../../lib/server/shop";
import { buildGoogleMerchantFeedXml } from "../../../lib/domain/shop-seo";
import { logError } from "../../../lib/server/log";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const products = await listPublishedShopProductsForSeo();
    const xml = buildGoogleMerchantFeedXml(products);
    return new Response(xml, {
      status: 200,
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=300, stale-while-revalidate=600",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) {
      logError("shop.feed.render", error, { request, status: 500 });
    }
    return new Response(buildGoogleMerchantFeedXml([]), {
      status: 200,
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
}

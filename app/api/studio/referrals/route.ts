import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { referralCounts } from "../../../../lib/server/outbound-referrals";
import { billingCsv } from "../../../../lib/server/billing-documents";
import { logError } from "../../../../lib/server/log";

export async function GET(request: Request) {
  const headers = { "cache-control": "private, no-store" };
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: false });
    if (auth.response) return auth.response;
    const counts = await referralCounts(getD1());
    if (new URL(request.url).searchParams.get("format") === "csv") {
      return new Response(
        billingCsv(counts, [
          "category",
          "entity_id",
          "entity_name",
          "website_clicks",
          "registration_clicks",
          "directions_clicks",
          "total_clicks",
        ]),
        {
          headers: {
            ...headers,
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="tngo-outbound-referrals.csv"',
          },
        },
      );
    }
    return Response.json(counts, { headers });
  } catch (error) {
    logError("studio.referrals", error, { request, status: 503 });
    return Response.json({ error: "REFERRALS_UNAVAILABLE" }, { status: 503, headers });
  }
}

import { searchFflDealers } from "../../../../lib/server/ffl-directory";
import { logError } from "../../../../lib/server/log";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const query = url.searchParams.get("q") ?? "";
    const state = url.searchParams.get("state") ?? "";
    const zip = url.searchParams.get("zip") ?? "";
    const onFileOnly = url.searchParams.get("onFile") === "1";
    const limitParam = Number(url.searchParams.get("limit") ?? "40");
    const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(80, limitParam)) : 40;

    const result = await searchFflDealers({ query, state, zip, onFileOnly, limit });
    return Response.json(result, {
      status: 200,
      headers: { "cache-control": "public, max-age=60, stale-while-revalidate=300" },
    });
  } catch (error) {
    logError("shop.dealers.search", error, { request, status: 500 });
    return Response.json({ dealers: [], totalActive: 0, error: "UNAVAILABLE" }, { status: 500 });
  }
}

import { getD1 } from "../../../db";
import { sha256Hex } from "../../../lib/server/crypto";
import { SocialError } from "../../../lib/domain/social";
import { requireViewer } from "../../../lib/server/request";
import { currentSocialProfile } from "../../../lib/server/social";
import { searchPublished } from "../../../lib/server/search";
import { socialReply } from "../../../lib/server/social-http";
import { SEARCH_TABS, type SearchTab } from "../../../lib/domain/search";
export async function GET(request: Request) {
  const auth = await requireViewer(request);
  const signedInAccountId = auth.response ? null : auth.principal.accountUserId;
  return socialReply(async () => {
    const rateKey = signedInAccountId
      ? "search\n" + signedInAccountId
      : "search-visitor\n" +
        (request.headers.get("cf-connecting-ip") ||
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          "anonymous");
    const viewerHash = await sha256Hex(rateKey),
      window = Math.floor(Date.now() / 60000);
    const allowed = await getD1()
      .prepare(
        "INSERT INTO tngo_search_limits(viewer_hash,window,count) VALUES(?,?,1) ON CONFLICT(viewer_hash) DO UPDATE SET window=excluded.window,count=CASE WHEN tngo_search_limits.window=excluded.window THEN tngo_search_limits.count+1 ELSE 1 END WHERE tngo_search_limits.window<>excluded.window OR tngo_search_limits.count<60 RETURNING count",
      )
      .bind(viewerHash, window)
      .first();
    if (!allowed) throw new SocialError("RATE_LIMITED", 429);
    const url = new URL(request.url),
      query = (url.searchParams.get("q") ?? "").slice(0, 100),
      value = url.searchParams.get("tab") ?? "all";
    const tab: SearchTab = SEARCH_TABS.includes(value as SearchTab) ? (value as SearchTab) : "all";
    let viewer: string | null = null;
    if (signedInAccountId) {
      try {
        viewer = (await currentSocialProfile(request)).id;
      } catch (error) {
        if (
          !(error instanceof Error) ||
          !("status" in error) ||
          ![401, 403, 409].includes(Number(error.status))
        )
          throw error;
      }
    }
    return searchPublished(query, tab, viewer);
  });
}

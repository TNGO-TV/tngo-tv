import { brandShow } from "../../../../../../../lib/server/live-shows";
import { privateJson, showReply } from "../../../../../../../lib/server/live-shows-http";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ slug: string; showId: string }> };

/** What Zin.Zan reads to run a brand's cue cards on its TNGO show. */
export async function GET(request: Request, context: Context) {
  const { slug, showId } = await context.params;
  return showReply(request, "live-shopping.brand-show", async () =>
    privateJson(await brandShow(slug, showId)),
  );
}

import { reportShowMessage } from "../../../../../../../../../lib/server/live-shows";
import { privateJson, showReply } from "../../../../../../../../../lib/server/live-shows-http";
import { requireSameOrigin } from "../../../../../../../../../lib/server/request";
import { currentSocialProfile, socialLimit } from "../../../../../../../../../lib/server/social";

type Context = { params: Promise<{ showId: string; messageId: string }> };

/** The people running the show see reported messages first. */
export async function POST(request: Request, context: Context) {
  const refused = requireSameOrigin(request);
  if (refused) return refused;
  const { showId, messageId } = await context.params;
  return showReply(request, "live-shopping.report", async () => {
    const profile = await currentSocialProfile(request);
    await socialLimit(profile.id, "live_show_report", 20, 3600);
    await reportShowMessage(showId, messageId, profile.id);
    return privateJson({ reported: true });
  });
}

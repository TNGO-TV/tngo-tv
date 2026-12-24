import { readBoundedJson } from "../../../../../../../lib/server/brand-studio";
import { sendShowMessage } from "../../../../../../../lib/server/live-shows";
import { privateJson, showReply } from "../../../../../../../lib/server/live-shows-http";
import { requireSameOrigin } from "../../../../../../../lib/server/request";
import { currentSocialProfile, socialLimit } from "../../../../../../../lib/server/social";

type Context = { params: Promise<{ showId: string }> };

export async function POST(request: Request, context: Context) {
  const refused = requireSameOrigin(request);
  if (refused) return refused;
  const { showId } = await context.params;
  return showReply(request, "live-shopping.message", async () => {
    const profile = await currentSocialProfile(request);
    const input = await readBoundedJson<{ text?: unknown }>(request, 4096);
    await socialLimit(profile.id, "live_show", 12, 60);
    return privateJson({ message: await sendShowMessage(showId, profile, input.text) }, 201);
  });
}

import { addAlertPhone, removeAlertPhone } from "../../../../../lib/server/alerts";
import { currentSocialProfile, socialLimit } from "../../../../../lib/server/social";
import { socialJson, socialReply } from "../../../../../lib/server/social-http";

/** Turns alerts on for this member's phone, or off for this phone. */
export async function POST(request: Request) {
  return socialReply(
    async () => {
      const input = await socialJson(request, 8192);
      if (input.on !== true) return removeAlertPhone(input);
      const profile = await currentSocialProfile(request);
      await socialLimit(profile.id, "alerts", 30);
      return addAlertPhone(profile.id, input);
    },
    200,
    request,
  );
}

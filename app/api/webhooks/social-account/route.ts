import { boundedBody, socialReply } from "../../../../lib/server/social-http";
import {
  eraseSocialAccount,
  verifySocialAccountEvent,
} from "../../../../lib/server/social-account-deletion";
import { SocialError } from "../../../../lib/domain/social";
export async function POST(request: Request) {
  return socialReply(async () => {
    const body = await boundedBody(request, 1024 * 1024);
    await verifySocialAccountEvent(body, request.headers);
    let event;
    try {
      event = JSON.parse(new TextDecoder().decode(body)) as {
        type?: string;
        data?: { id?: string };
      };
    } catch {
      throw new SocialError("INVALID_JSON");
    }
    if (event.type !== "user.deleted") return { received: true };
    const userId = event.data?.id;
    if (!userId || !/^user_[A-Za-z0-9]{1,100}$/.test(userId))
      throw new SocialError("INVALID_EVENT");
    await eraseSocialAccount("clerk:" + userId);
    return { received: true };
  });
}

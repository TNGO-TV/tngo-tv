import { requireStudioOwner } from "../../../../../lib/server/studio";
import { brandStudioError, readBoundedJson } from "../../../../../lib/server/brand-studio";
import {
  getChannelIdentityReview,
  reviewChannelIdentity,
} from "../../../../../lib/server/channel-identity-review";
type Context = { params: Promise<{ slug: string }> };
const headers = { "cache-control": "private, no-store" };
export async function GET(request: Request, context: Context) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(
      { identity: await getChannelIdentityReview((await context.params).slug) },
      { headers },
    );
  } catch (error) {
    return brandStudioError(error);
  }
}
export async function POST(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    return Response.json(
      {
        identity: await reviewChannelIdentity(
          (await context.params).slug,
          auth.actor,
          request,
          await readBoundedJson(request),
        ),
      },
      { headers },
    );
  } catch (error) {
    return brandStudioError(error);
  }
}

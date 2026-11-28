import { logError } from "../../../../../lib/server/log";
import { brandStudioError, readBoundedJson } from "../../../../../lib/server/brand-studio";
import { reviewBusinessPublicProfile } from "../../../../../lib/server/business-public-profiles";
import { requireStudioOwner } from "../../../../../lib/server/studio";
type Context = {
  params: Promise<{
    slug: string;
  }>;
};
export async function POST(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, {
    sameOrigin: true,
  });
  if (auth.response) return auth.response;
  try {
    const { slug } = await context.params;
    const input = await readBoundedJson<{
      expectedVersion?: unknown;
      action?: unknown;
      officialChannelDisclosure?: unknown;
    }>(request);
    return Response.json(
      {
        profile: await reviewBusinessPublicProfile(slug, auth.actor, request, input),
      },
      {
        headers: {
          "cache-control": "private, no-store",
        },
      },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.business-public-profiles.post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}

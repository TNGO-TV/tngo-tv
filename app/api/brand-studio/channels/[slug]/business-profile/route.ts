import { logError } from "../../../../../../lib/server/log";
import {
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";
import {
  getBusinessPublicProfile,
  saveBusinessPublicProfile,
} from "../../../../../../lib/server/business-public-profiles";
type Context = {
  params: Promise<{
    slug: string;
  }>;
};
export async function GET(request: Request, context: Context) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug);
  if (auth.response) return auth.response;
  try {
    return Response.json(
      {
        profile: await getBusinessPublicProfile(auth.channel.id),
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
      logError("studio.business-profile.get", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
export async function POST(request: Request, context: Context) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor", {
    sameOrigin: true,
  });
  if (auth.response) return auth.response;
  try {
    const input = await readBoundedJson<{
      expectedVersion?: unknown;
    }>(request);
    return Response.json(
      {
        profile: await saveBusinessPublicProfile(
          auth.channel.id,
          auth.principal.actor,
          request,
          input,
          auth.channel.role,
        ),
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
      logError("studio.business-profile.post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}

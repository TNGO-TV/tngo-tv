import { logError } from "../../../../lib/server/log";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";
import { readBoundedJson, BrandStudioInputError } from "../../../../lib/server/brand-studio";
import { CommunityProfileError } from "../../../../lib/domain/community-profile";
import {
  communityProfileScope,
  getCommunityProfile,
  saveCommunityProfile,
} from "../../../../lib/server/community-profile";
const headers = { "cache-control": "private, no-store" };
export async function GET(request?: Request) {
  const user = getCustomerContext()?.user;
  if (!user)
    return apiError("AUTHENTICATION_REQUIRED", "Sign in to manage your community profile.", 401);
  try {
    return Response.json(
      {
        profile: await getCommunityProfile(user.accountUserId),
        profileScope: await communityProfileScope(user.accountUserId),
      },
      { headers },
    );
  } catch (error) {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.account.read-profile", error, { request, status: 503 });
    return apiError(
      "PROFILE_UNAVAILABLE",
      "Your profile is temporarily unavailable. Please try again.",
      503,
    );
  }
}
export async function PUT(request: Request) {
  const user = getCustomerContext()?.user;
  if (!user)
    return apiError("AUTHENTICATION_REQUIRED", "Sign in to manage your community profile.", 401);
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  try {
    const profileScope = await communityProfileScope(user.accountUserId);
    if (request.headers.get("x-tngo-profile-scope") !== profileScope) {
      return apiError(
        "PROFILE_ACCOUNT_CHANGED",
        "Your signed-in account changed. Reload its private profile before editing.",
        409,
      );
    }
    const input = await readBoundedJson<unknown>(request, 4096);
    return Response.json(
      { profile: await saveCommunityProfile(user.accountUserId, input), profileScope },
      { headers },
    );
  } catch (error) {
    const handled =
      error instanceof CommunityProfileError || error instanceof BrandStudioInputError;
    const status = handled ? error.status : 503;
    if (
      status >= 500 &&
      !request?.signal?.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    )
      logError("public.account.save-profile", error, { request, status });
    if (handled) return apiError(error.code, error.message, status);
    return apiError(
      "PROFILE_UNAVAILABLE",
      "Your profile could not be saved. Please try again.",
      503,
    );
  }
}

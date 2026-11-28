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
export async function GET() {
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
  } catch {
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
    if (error instanceof CommunityProfileError || error instanceof BrandStudioInputError)
      return apiError(error.code, error.message, error.status);
    return apiError(
      "PROFILE_UNAVAILABLE",
      "Your profile could not be saved. Please try again.",
      503,
    );
  }
}

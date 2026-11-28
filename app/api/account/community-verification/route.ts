import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";
import { readBoundedJson, BrandStudioInputError } from "../../../../lib/server/brand-studio";
import { CommunityVerificationError } from "../../../../lib/domain/community-verification";
import {
  getCommunityVerification,
  requestCommunityVerification,
} from "../../../../lib/server/community-verification";
import { communityProfileScope } from "../../../../lib/server/community-profile";
const headers = { "cache-control": "private, no-store" };
function errorResponse(error: unknown) {
  if (error instanceof CommunityVerificationError || error instanceof BrandStudioInputError)
    return apiError(error.code, error.message, error.status);
  return apiError(
    "VERIFICATION_UNAVAILABLE",
    "Verification is temporarily unavailable. Please try again.",
    503,
  );
}
export async function GET() {
  const user = getCustomerContext()?.user;
  if (!user)
    return apiError("AUTHENTICATION_REQUIRED", "Sign in to view your verification status.", 401);
  try {
    return Response.json(
      {
        verification: await getCommunityVerification(user.accountUserId),
        participationOpen: false,
        profileScope: await communityProfileScope(user.accountUserId),
      },
      { headers },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  const user = getCustomerContext()?.user;
  if (!user) return apiError("AUTHENTICATION_REQUIRED", "Sign in to request verification.", 401);
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  try {
    const profileScope = await communityProfileScope(user.accountUserId);
    if (request.headers.get("x-tngo-profile-scope") !== profileScope) {
      return apiError(
        "PROFILE_ACCOUNT_CHANGED",
        "Your signed-in account changed. Refresh its review status before continuing.",
        409,
      );
    }
    const input = await readBoundedJson<unknown>(request, 1024);
    return Response.json(
      {
        verification: await requestCommunityVerification(user.accountUserId, input),
        participationOpen: false,
        profileScope,
      },
      { headers },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

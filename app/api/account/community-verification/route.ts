import { logError } from "../../../../lib/server/log";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";
import { readBoundedJson, BrandStudioInputError } from "../../../../lib/server/brand-studio";
import { CommunityVerificationError } from "../../../../lib/domain/community-verification";
import {
  getCommunityVerification,
  requestCommunityVerification,
} from "../../../../lib/server/community-verification";
import { communityProfileScope } from "../../../../lib/server/community-profile";
import { invitationRequired } from "../../../../lib/server/invitations";
import { getD1 } from "../../../../db";
const headers = { "cache-control": "private, no-store" };
function errorResponse(error: unknown, request?: Request) {
  const handled =
    error instanceof CommunityVerificationError || error instanceof BrandStudioInputError;
  const status = handled ? error.status : 503;
  if (
    status >= 500 &&
    !request?.signal?.aborted &&
    (error as { name?: string } | null)?.name !== "AbortError"
  )
    logError("public.verification.status", error, { request, status });
  if (handled) return apiError(error.code, error.message, status);
  return apiError(
    "VERIFICATION_UNAVAILABLE",
    "Verification is temporarily unavailable. Please try again.",
    503,
  );
}
export async function GET(request?: Request) {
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
    return errorResponse(error, request);
  }
}
export async function POST(request: Request) {
  const user = getCustomerContext()?.user;
  if (!user) return apiError("AUTHENTICATION_REQUIRED", "Sign in to request verification.", 401);
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  try {
    const uninvited = await invitationRequired(getD1(), headers);
    if (uninvited) return uninvited;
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
    return errorResponse(error, request);
  }
}

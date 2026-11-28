import { logError } from "../../../../lib/server/log";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { apiError } from "../../../../lib/server/request";
import { readBoundedJson, BrandStudioInputError } from "../../../../lib/server/brand-studio";
import { CommunityVerificationError } from "../../../../lib/domain/community-verification";
import {
  listCommunityVerificationRequests,
  reviewCommunityVerification,
} from "../../../../lib/server/community-verification";
const headers = { "cache-control": "private, no-store" };
function errorResponse(error: unknown) {
  if (error instanceof CommunityVerificationError || error instanceof BrandStudioInputError)
    return apiError(error.code, error.message, error.status);
  return apiError(
    "VERIFICATION_UNAVAILABLE",
    "Member reviews are temporarily unavailable. Please try again.",
    503,
  );
}
export async function GET(request: Request) {
  if (!getCustomerContext()?.user)
    return apiError("AUTHENTICATION_REQUIRED", "Sign in with your TNGO owner account.", 401);
  try {
    const auth = await requireStudioOwner(request);
    if (auth.response) return auth.response;
    const rawOffset = new URL(request.url).searchParams.get("offset") ?? "0";
    if (!/^\d+$/.test(rawOffset))
      return apiError("VERIFICATION_INVALID", "Choose a valid review page.", 400);
    const offset = Number(rawOffset);
    const requests = await listCommunityVerificationRequests(offset);
    return Response.json(
      {
        requests,
        nextOffset: requests.length === 100 && offset + 100 <= 1000000 ? offset + 100 : null,
        participationOpen: false,
      },
      { headers },
    );
  } catch (error) {
    const response = errorResponse(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.community-verification.request", error, {
        request,
        status: response.status,
      });
    return response;
  }
}
export async function PATCH(request: Request) {
  const reviewer = getCustomerContext()?.user;
  if (!reviewer)
    return apiError("AUTHENTICATION_REQUIRED", "Sign in with your TNGO owner account.", 401);
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: true });
    if (auth.response) return auth.response;
    const input = await readBoundedJson<unknown>(request, 4096);
    if (!input || typeof input !== "object" || Array.isArray(input))
      return apiError("VERIFICATION_INVALID", "Choose a member and review action.", 400);
    const { accountUserId, ...decision } = input as Record<string, unknown>;
    if (
      typeof accountUserId !== "string" ||
      !/^clerk:user_[A-Za-z0-9]+$/.test(accountUserId) ||
      accountUserId.length > 200
    )
      return apiError("VERIFICATION_INVALID", "Choose a valid member account.", 400);
    return Response.json(
      {
        verification: await reviewCommunityVerification(
          accountUserId,
          reviewer.accountUserId,
          decision,
        ),
        participationOpen: false,
      },
      { headers },
    );
  } catch (error) {
    const response = errorResponse(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.community-verification.request", error, {
        request,
        status: response.status,
      });
    return response;
  }
}

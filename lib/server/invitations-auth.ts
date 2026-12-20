import { getCustomerContext } from "./customer-context";
import { requireStudioOwner } from "./studio";
import { apiError } from "./request";
/** Invitation administration never accepts the legacy identity-header fallback. */
export async function requireInvitationOwner(
  request: Request,
  options: { sameOrigin?: boolean } = {},
) {
  const user = getCustomerContext()?.user;
  if (
    !user ||
    !(
      (user.provider === "clerk" && user.accountUserId.startsWith("clerk:")) ||
      (user.provider === "trigger" && user.accountUserId.startsWith("trigger:"))
    )
  )
    return {
      actor: null,
      organizationId: null,
      response: apiError("SIGN_IN_REQUIRED", "Sign in.", 401),
    };
  return requireStudioOwner(request, options);
}

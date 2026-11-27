import { accountScopeMatches } from "../../../../lib/server/account-scope";
import { accountUnavailable } from "../../../../lib/server/access";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";

export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const user = getCustomerContext()?.user;
  if (!user) return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  if (!await accountScopeMatches(request, user.accountUserId)) {
    return apiError("ACCOUNT_CHANGED", "Reload your account.", 409);
  }
  return accountUnavailable();
}

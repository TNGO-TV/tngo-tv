import { logError } from "../../../../lib/server/log";
import { accountScopeMatches } from "../../../../lib/server/account-scope";
import type { ClerkEnvironment } from "../../../../lib/server/clerk-configuration";
import { env } from "cloudflare:workers";
import { createClerkClient } from "@clerk/backend";
import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";
import { readBoundedJson, brandStudioError } from "../../../../lib/server/brand-studio";
import { requestAccountDeletion } from "../../../../lib/server/account-deletion";
export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const user = getCustomerContext()?.user;
  if (!user || !user.accountUserId.startsWith("clerk:"))
    return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  if (!(await accountScopeMatches(request, user.accountUserId)))
    return apiError("ACCOUNT_CHANGED", "Reload your account.", 409);
  try {
    const input = await readBoundedJson<{ confirm?: string }>(request, 1024);
    if (input.confirm !== "DELETE")
      return apiError("CONFIRM_REQUIRED", "Type DELETE to continue.", 400);
    const secret = (env as ClerkEnvironment).CLERK_SECRET_KEY;
    if (!secret) return apiError("ACCOUNT_UNAVAILABLE", "Account services unavailable.", 503);
    const clerk = createClerkClient({ secretKey: secret });
    const result = await requestAccountDeletion(getD1(), user, (id) => clerk.users.deleteUser(id));
    return Response.json(result, {
      status: result.deleted ? 200 : 202,
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    const response = brandStudioError(error);
    if (
      response.status >= 500 &&
      !request?.signal?.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    )
      logError("public.account.delete", error, { request, status: response.status });
    return response;
  }
}

import { logError } from "../../../../lib/server/log";
import { accountRequestScope, accountScopeMatches } from "../../../../lib/server/account-scope";
import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { requireSameOrigin, apiError } from "../../../../lib/server/request";
import {
  readAccountPreferences,
  saveAccountPreferences,
  unblockAccount,
} from "../../../../lib/server/account-preferences";
import { readBoundedJson, brandStudioError } from "../../../../lib/server/brand-studio";
export async function GET(request: Request) {
  const user = getCustomerContext()?.user;
  if (!user) return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  try {
    const params = request ? new URL(request.url).searchParams : null;
    const rawLimit = params?.get("blocksLimit");
    const blocksLimit = rawLimit && /^\d+$/.test(rawLimit) ? Number(rawLimit) : undefined;
    return Response.json(
      {
        scope: await accountRequestScope(user.accountUserId),
        ...(await readAccountPreferences(getD1(), user.accountUserId, {
          blocksCursor: params?.get("blocksCursor"),
          blocksLimit,
        })),
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return brandStudioError(error);
  }
}
export async function PATCH(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const user = getCustomerContext()?.user;
  if (!user) return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  if (!(await accountScopeMatches(request, user.accountUserId)))
    return apiError("ACCOUNT_CHANGED", "Reload your account.", 409);
  try {
    const input = await readBoundedJson<{
      privacy?: unknown;
      notifications?: unknown;
      comments?: unknown;
      expectedRevision?: unknown;
      confirmBroadenVisibility?: unknown;
      unblock?: unknown;
    }>(request, 4096);
    if (input.unblock !== undefined) {
      await unblockAccount(getD1(), user.accountUserId, input.unblock);
      return Response.json({ saved: true }, { headers: { "cache-control": "private, no-store" } });
    }
    const saved = await saveAccountPreferences(getD1(), user.accountUserId, input);
    return Response.json(
      { saved: true, ...saved },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const response = brandStudioError(error);
    if (
      response.status >= 500 &&
      !request?.signal?.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    )
      logError("public.account.preferences", error, { request, status: response.status });
    return response;
  }
}

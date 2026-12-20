import { logError } from "../../../../lib/server/log";
import { accountScopeMatches } from "../../../../lib/server/account-scope";
import {
  deleteTriggerIdentity,
  clearTriggerCookies,
  revokeTriggerWebSession,
  type TriggerWebEnvironment,
} from "../../../../lib/server/trigger-web-auth";
import {
  purgeExecutiveContact,
  type ExecutiveVaultEnvironment,
} from "../../../../lib/server/executive-contact-vault";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";
import { readBoundedJson, brandStudioError } from "../../../../lib/server/brand-studio";
import { requestAccountDeletion } from "../../../../lib/server/account-deletion";
export async function POST(request: Request) {
  const url = new URL(request.url);
  const nativeBearer =
    url.pathname === "/api/account/delete" &&
    !url.search &&
    /^Bearer\s+\S+$/i.test(request.headers.get("authorization")?.trim() ?? "") &&
    !["cookie", "origin", "referer", "sec-fetch-site", "sec-fetch-dest"].some((header) =>
      request.headers.has(header),
    );
  const context = getCustomerContext();
  if (!nativeBearer) {
    const denied = requireSameOrigin(request);
    if (denied) return denied;
  }
  const user = nativeBearer
    ? context?.user && (context.user.provider === "trigger" || context.clerkSessionPresent)
      ? context.user
      : null
    : context?.user;
  if (
    !user ||
    (!user.accountUserId.startsWith("clerk:") && !user.accountUserId.startsWith("trigger:"))
  )
    return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  if (!nativeBearer && !(await accountScopeMatches(request, user.accountUserId)))
    return apiError("ACCOUNT_CHANGED", "Reload your account.", 409);
  try {
    const input = await readBoundedJson<{ confirm?: string }>(request, 1024);
    if (input.confirm !== "DELETE")
      return apiError("CONFIRM_REQUIRED", "Type DELETE to continue.", 400);
    const settings = env as TriggerWebEnvironment;
    if (!user.accountUserId.startsWith("trigger:"))
      return apiError(
        "HISTORICAL_IDENTITY_UNMAPPED",
        "This historical account needs an explicit identity migration.",
        409,
      );
    if (!settings.TRIGGER_ACCOUNT_ADMIN)
      return apiError(
        "TRIGGER_DELETION_NOT_CONFIGURED",
        "Identity deletion is unavailable. No deletion has been claimed.",
        503,
      );
    // The legacy erasure helper performs email-keyed writes. Do not let an opaque Trigger
    // identity with an empty email erase unrelated empty-email records. The operational D1
    // lane must supply account-scoped erasure before this preflight can be removed.
    if (!user.email)
      return apiError(
        "ACCOUNT_ERASURE_MIGRATION_REQUIRED",
        "Account-scoped erasure is not configured. No deletion has been performed.",
        503,
      );
    const result = await requestAccountDeletion(getD1(), user, async () => {
      const vault = await purgeExecutiveContact(
        env as ExecutiveVaultEnvironment,
        user.accountUserId,
      );
      if (!vault.purged) throw new Error("Contact purge unconfirmed");
      await revokeTriggerWebSession(request, settings);
      await deleteTriggerIdentity(settings, user.accountUserId);
    });
    const headers = new Headers({ "cache-control": "private, no-store" });
    if (result.deleted) clearTriggerCookies(headers);
    return Response.json(result, { status: result.deleted ? 200 : 202, headers });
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

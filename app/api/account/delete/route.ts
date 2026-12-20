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
    // Migration 0246 makes immediate device/member revocation account-scoped.
    // Keep the full opaque subject through each external acknowledgement.
    const result = await requestAccountDeletion(getD1(), user, async (accountUserId) => {
      if (accountUserId !== user.accountUserId) throw new Error("Identity mismatch");
      const vault = await purgeExecutiveContact(
        env as ExecutiveVaultEnvironment,
        user.accountUserId,
        async (input, init) => {
          try {
            // workerd requires a separate flag for redirect:"error". A manual
            // request plus explicit rejection preserves the no-follow boundary
            // without changing production compatibility configuration.
            const response = await fetch(input, { ...init, redirect: "manual" });
            if (response.status >= 300 && response.status < 400)
              throw new Error("Vault redirects are refused");
            return response;
          } catch (error) {
            logError("public.account.vault-purge", error, { request, status: 503 });
            throw error;
          }
        },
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

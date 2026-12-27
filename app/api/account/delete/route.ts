import { logError } from "../../../../lib/server/log";
import { accountScopeMatches } from "../../../../lib/server/account-scope";
import {
  completeTriggerAccountErasure,
  clearTriggerCookies,
  revokeTriggerWebSession,
  triggerAccountAccessToken,
  forgetTriggerWebSession,
  type TriggerWebEnvironment,
} from "../../../../lib/server/trigger-web-auth";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";
import { readBoundedJson, brandStudioError } from "../../../../lib/server/brand-studio";
import {
  recordAccountDeletionIntent,
  requestAccountDeletion,
} from "../../../../lib/server/account-deletion";
import {
  requestTriggerAccountApi,
  triggerAccountApiOrigin,
  verifiedTriggerDeletion,
  TriggerAccountApiError,
} from "../../../../lib/server/trigger-account-api";
import { triggerAccountErrorResponse } from "../../../../lib/server/trigger-account-sessions";
import { purgeExecutiveContact } from "../../../../lib/server/executive-contact-vault";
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
    ? context?.user && context.user.provider === "trigger"
      ? context.user
      : null
    : context?.user;
  if (!user) return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  if (!nativeBearer && !(await accountScopeMatches(request, user.accountUserId)))
    return apiError("ACCOUNT_CHANGED", "Reload your account.", 409);
  try {
    const bodyCopy = request.clone();
    const input = await readBoundedJson<{ confirm?: string }>(request, 1024);
    if (
      input.confirm !== "DELETE" ||
      Object.keys(input).length !== 1 ||
      !/^\s*\{\s*"confirm"\s*:\s*"DELETE"\s*\}\s*$/.test(await bodyCopy.text())
    )
      return apiError("CONFIRM_REQUIRED", "Type DELETE to continue.", 400);
    const settings = env as TriggerWebEnvironment;
    if (!user.accountUserId.startsWith("trigger:"))
      return apiError(
        "HISTORICAL_IDENTITY_UNMAPPED",
        "This historical account needs an explicit identity migration.",
        409,
      );
    if (
      settings.TRIGGER_ACCOUNT_API_URL !== undefined ||
      settings.TRIGGER_ACCOUNT_API_APP_KEY !== undefined
    ) {
      triggerAccountApiOrigin(settings);
      const bearer = await triggerAccountAccessToken(request, settings, user.accountUserId);
      const db = getD1();
      // W22: Persist a durable resumable deletion intent BEFORE calling Tank or the vault,
      // preserving the single original purge_after deadline without disabling local state yet.
      await recordAccountDeletionIntent(db, user);
      const receipt = verifiedTriggerDeletion(
        await requestTriggerAccountApi(settings, bearer, "delete-account"),
        user.accountUserId,
      );
      const issuerDeletedAt = new Date().toISOString();
      let vaultStatus = "tank_purged";
      let vaultPurgedAt = issuerDeletedAt;
      // Tank normally purges the vault. An app without that association must still
      // obtain TNGO's own purge acknowledgement before recording completion.
      if (receipt.steps.vault === "not_applicable") {
        const vault = await purgeExecutiveContact(
          settings,
          user.accountUserId,
          async (url, init) => {
            const response = await fetch(url, { ...init, redirect: "manual" });
            if (
              (response.status >= 300 && response.status < 400) ||
              response.headers.has("location")
            )
              throw new TriggerAccountApiError("TRIGGER_ACCOUNT_REDIRECT_REFUSED");
            return response;
          },
        );
        if (!vault.purged) throw new TriggerAccountApiError("TRIGGER_VAULT_UNAVAILABLE");
        vaultStatus = "tngo_purged";
        vaultPurgedAt = new Date().toISOString();
      }
      // W04: Issuer-wide session revocation evidence comes strictly from the issuer receipt,
      // never from local browser cookie clearing (forgetTriggerWebSession).
      const sessionsStatus = receipt.steps.sessions ?? "issuer_account_deleted";
      const result = await requestAccountDeletion(db, user, async (accountUserId) => {
        if (accountUserId !== receipt.userId) throw new Error("Identity mismatch");
        return {
          accountUserId,
          vaultPurged: true,
          issuerDeleted: true,
          sessionsRevoked: true,
          vaultStatus,
          issuerStatus: receipt.steps.identity,
          sessionsStatus,
          vaultPurgedAt,
          issuerDeletedAt,
          sessionsRevokedAt: issuerDeletedAt,
          receipt: {
            source: "trigger_account_api",
            vault: receipt.steps.vault,
            identity: receipt.steps.identity,
            sessions: sessionsStatus,
          },
        };
      });
      const headers = new Headers({ "cache-control": "private, no-store" });
      if (result.deleted) {
        await forgetTriggerWebSession(request, settings);
        clearTriggerCookies(headers);
      }
      return Response.json(result, { status: result.deleted ? 200 : 202, headers });
    }
    if (!settings.TRIGGER_ACCOUNT_ADMIN)
      return apiError(
        "TRIGGER_DELETION_NOT_CONFIGURED",
        "Account deletion is unavailable right now. Nothing has been deleted.",
        503,
      );
    // Migration 0246 makes immediate device/member revocation account-scoped.
    // Keep the full opaque subject through each external acknowledgement.
    const result = await requestAccountDeletion(getD1(), user, async (accountUserId) => {
      if (accountUserId !== user.accountUserId) throw new Error("Identity mismatch");
      await revokeTriggerWebSession(request, settings);
      return completeTriggerAccountErasure(settings, accountUserId);
    });
    const headers = new Headers({ "cache-control": "private, no-store" });
    if (result.deleted) clearTriggerCookies(headers);
    return Response.json(result, { status: result.deleted ? 200 : 202, headers });
  } catch (error) {
    if (error instanceof TriggerAccountApiError) return triggerAccountErrorResponse(error, request);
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

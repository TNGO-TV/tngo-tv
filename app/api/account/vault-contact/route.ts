import { env } from "cloudflare:workers";
import { accountScopeMatches } from "../../../../lib/server/account-scope";
import { brandStudioError, readBoundedJson } from "../../../../lib/server/brand-studio";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import {
  ExecutiveVaultError,
  vaultExecutiveContact,
  type ExecutiveVaultEnvironment,
} from "../../../../lib/server/executive-contact-vault";
import { logError } from "../../../../lib/server/log";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";

type VaultContactRequest = {
  email?: string;
  phoneNumber?: string;
  displayName?: string;
  commsTermsAccepted?: boolean;
  commsTermsVersion?: string;
  source?: "web" | "mobile" | "trigger";
};

/**
 * Authenticated WRITE-ONLY ingest endpoint forwarding consented sign-up email and
 * contact phone number immediately to the Offsite 3-Executive Contact Vault.
 *
 * Zero plaintext email or phone number is written to TNGO's D1 database or logs.
 * GET/read/list methods are intentionally NOT implemented (HTTP 405).
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const nativeBearer =
    url.pathname === "/api/account/vault-contact" &&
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
    (!user.accountUserId.startsWith("trigger:") && !user.accountUserId.startsWith("clerk:"))
  ) {
    return apiError("SIGN_IN_REQUIRED", "Sign in.", 401);
  }
  if (!nativeBearer && !(await accountScopeMatches(request, user.accountUserId))) {
    return apiError("ACCOUNT_CHANGED", "Reload your account.", 409);
  }
  try {
    const input = await readBoundedJson<VaultContactRequest>(request, 2048);
    const result = await vaultExecutiveContact(env as ExecutiveVaultEnvironment, {
      accountUserId: user.accountUserId,
      email: input.email ?? user.email,
      phoneNumber: input.phoneNumber ?? "",
      // An absent name preserves the vaulted name. Session labels can be placeholders.
      displayName: input.displayName,
      commsTermsAccepted: input.commsTermsAccepted === true,
      commsTermsVersion: input.commsTermsVersion ?? "",
      source: nativeBearer ? "mobile" : (input.source ?? "web"),
    });
    return Response.json(result, {
      status: 200,
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof ExecutiveVaultError) {
      return apiError(error.code, "Contact vaulting could not be completed.", error.status);
    }
    const response = brandStudioError(error);
    if (
      response.status >= 500 &&
      !request?.signal?.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    ) {
      logError("public.account.vault-contact", error, { request, status: response.status });
    }
    return response;
  }
}

import type { PinnedSignUpPolicySelection } from "../../app/legal/pinned-policies";

/**
 * Strict WRITE-ONLY + PURGE client for the Offsite 3-Executive Contact Vault.
 *
 * Security boundaries (non-negotiable):
 * 1. Under NO circumstances are sign-in emails or contact numbers stored in TNGO's
 *    operational D1 database or any store accessible to support, Studio staff,
 *    moderators, or general employees.
 * 2. TNGO's Worker holds ONLY a write-only ingest credential (`TNGO_VAULT_INGEST_TOKEN`)
 *    that can append/upsert vaulted contacts on sign-up and purge them on account
 *    deletion. This module intentionally exports ZERO read, list, search, or export
 *    functions — read/export exists strictly offsite for the two authorized directors
 *    (the CEO and the Financial Director).
 * 3. Mandatory Terms of Use & communications consent (`commsTermsAccepted === true`)
 *    is hard-enforced fail-closed before any contact record is accepted.
 * 4. Raw email addresses, phone numbers, and tokens are NEVER logged or echoed.
 */

export interface ExecutiveVaultEnvironment {
  TNGO_VAULT_URL?: string;
  TNGO_VAULT_INGEST_TOKEN?: string;
}

export type VaultContactInput = {
  accountUserId: string;
  email: string;
  phoneNumber: string;
  displayName?: string | null;
  commsTermsAccepted: boolean;
  commsTermsVersion: string;
  source: "web" | "mobile" | "trigger";
};

export type ValidatedVaultContact = {
  accountUserId: string;
  email: string;
  phoneNumber: string;
  displayName: string | null;
  termsAccepted: true;
  termsVersion: string;
  consentedAt: string;
  source: "web" | "mobile" | "trigger";
};

export class ExecutiveVaultError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const ACCOUNT_ID_PATTERN = /^(?:trigger|clerk):[A-Za-z0-9._:@-]{1,180}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_PHONE_PATTERN = /^\+[1-9][0-9]{6,14}$/;
const TERMS_VERSION_PATTERN = /^[A-Za-z0-9._-]{4,40}$/;

export function normalizeE164Phone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/[\s().-]+/g, "");
  if (!E164_PHONE_PATTERN.test(cleaned)) return null;
  return cleaned;
}

export function validateVaultContactInput(
  input: Partial<VaultContactInput>,
  now = new Date(),
): ValidatedVaultContact {
  if (input.commsTermsAccepted !== true) {
    throw new ExecutiveVaultError("VAULT_CONSENT_REQUIRED", 400);
  }
  const accountUserId = typeof input.accountUserId === "string" ? input.accountUserId.trim() : "";
  if (!ACCOUNT_ID_PATTERN.test(accountUserId)) {
    throw new ExecutiveVaultError("VAULT_INVALID_ACCOUNT", 400);
  }
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!email || email.length > 320 || !EMAIL_PATTERN.test(email)) {
    throw new ExecutiveVaultError("VAULT_INVALID_EMAIL", 400);
  }
  const phoneNumber = normalizeE164Phone(input.phoneNumber);
  if (!phoneNumber) {
    throw new ExecutiveVaultError("VAULT_INVALID_PHONE", 400);
  }
  const termsVersion =
    typeof input.commsTermsVersion === "string" ? input.commsTermsVersion.trim() : "";
  if (!TERMS_VERSION_PATTERN.test(termsVersion)) {
    throw new ExecutiveVaultError("VAULT_INVALID_TERMS_VERSION", 400);
  }
  const source = input.source;
  if (source !== "web" && source !== "mobile" && source !== "trigger") {
    throw new ExecutiveVaultError("VAULT_INVALID_SOURCE", 400);
  }
  const displayName =
    typeof input.displayName === "string" && input.displayName.trim()
      ? input.displayName.trim().slice(0, 120)
      : null;

  return {
    accountUserId,
    email,
    phoneNumber,
    displayName,
    termsAccepted: true,
    termsVersion,
    consentedAt: now.toISOString(),
    source,
  };
}

function resolveVaultEndpoint(env: ExecutiveVaultEnvironment): { baseUrl: string; token: string } {
  const rawUrl = (env.TNGO_VAULT_URL ?? "").trim().replace(/\/+$/, "");
  const token = (env.TNGO_VAULT_INGEST_TOKEN ?? "").trim();
  if (!rawUrl || !token) {
    throw new ExecutiveVaultError("VAULT_NOT_CONFIGURED", 503);
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ExecutiveVaultError("VAULT_INVALID_ENDPOINT", 503);
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new ExecutiveVaultError("VAULT_INSECURE_ENDPOINT", 503);
  }
  return { baseUrl: parsed.origin + parsed.pathname.replace(/\/+$/, ""), token };
}

/** Write-only ingest to the offsite 3-executive contact vault. Never writes to D1. */
export async function vaultExecutiveContact(
  env: ExecutiveVaultEnvironment,
  input: Partial<VaultContactInput>,
  fetchImpl: typeof fetch = fetch,
  policyAcceptance?: PinnedSignUpPolicySelection,
): Promise<{ vaulted: true; termsVersion: string; consentedAt: string }> {
  const record = validateVaultContactInput(input);
  const { baseUrl, token } = resolveVaultEndpoint(env);
  const payload = {
    accountUserId: record.accountUserId,
    email: record.email,
    phoneNumber: record.phoneNumber,
    termsAccepted: true,
    termsVersion: record.termsVersion,
    displayName: record.displayName ?? "",
    ...(policyAcceptance ? { policyAcceptance } : {}),
  };
  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}/v1/tngo-vault/contacts`, {
      method: "POST",
      redirect: "manual",
      cache: "no-store",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new ExecutiveVaultError("VAULT_UNAVAILABLE", 503);
  }
  // Do not forward the bearer/contact payload, even for a Location on a 2xx response.
  if ((response.status >= 300 && response.status < 400) || response.headers.has("location")) {
    throw new ExecutiveVaultError("VAULT_UNAVAILABLE", 503);
  }
  // A signup requires the vault's completed write. Never retry without its policy evidence.
  if (!response.ok || (policyAcceptance && response.status !== 204)) {
    if (response.status === 400) throw new ExecutiveVaultError("VAULT_REJECTED", 400);
    throw new ExecutiveVaultError("VAULT_UNAVAILABLE", 503);
  }
  return { vaulted: true, termsVersion: record.termsVersion, consentedAt: record.consentedAt };
}

/** Permanently purges an account's vaulted contact record upon Apple 5.1.1(v) / Play deletion. */
export async function purgeExecutiveContact(
  env: ExecutiveVaultEnvironment,
  accountUserId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ purged: boolean }> {
  if (!ACCOUNT_ID_PATTERN.test(accountUserId)) {
    throw new ExecutiveVaultError("VAULT_INVALID_ACCOUNT", 400);
  }
  if (!(env.TNGO_VAULT_URL ?? "").trim()) {
    return { purged: false };
  }
  const { baseUrl, token } = resolveVaultEndpoint(env);
  let response: Response;
  try {
    response = await fetchImpl(
      `${baseUrl}/v1/tngo-vault/contacts/${encodeURIComponent(accountUserId)}`,
      {
        method: "DELETE",
        redirect: "manual",
        cache: "no-store",
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/json",
        },
      },
    );
  } catch {
    throw new ExecutiveVaultError("VAULT_UNAVAILABLE", 503);
  }
  if ((response.status >= 300 && response.status < 400) || response.headers.has("location")) {
    throw new ExecutiveVaultError("VAULT_UNAVAILABLE", 503);
  }
  if (response.status === 200 || response.status === 204 || response.status === 404) {
    return { purged: true };
  }
  throw new ExecutiveVaultError("VAULT_UNAVAILABLE", 503);
}

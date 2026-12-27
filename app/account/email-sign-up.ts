"use client";
import { useRef, useState } from "react";
import { safeAccountReturnTo } from "../../lib/auth/customer";
import type { PinnedSignUpPolicySelection } from "../legal/pinned-policies";
export const SIGNUP_COMMS_TERMS_VERSION = "2026-12-20";
export type SignUpContact = {
  phoneNumber: string;
  commsTermsAccepted: true;
  commsTermsVersion: typeof SIGNUP_COMMS_TERMS_VERSION;
};
export type EmailSignUpDetails = SignUpContact & {
  legalAccepted: true;
  policyAcceptance?: PinnedSignUpPolicySelection;
};

/** International contact format only; this does not verify ownership or deliverability. */
export function normalizeSignUpPhone(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const phone = value.trim().replace(/[\s().-]+/g, "");
  return /^\+[1-9][0-9]{6,14}$/.test(phone) ? phone : null;
}

export function signUpContactError(details: Partial<EmailSignUpDetails>): string | null {
  if (details.commsTermsAccepted !== true || details.legalAccepted !== true)
    return "Check the Terms of Use & Communications Consent box to continue.";
  if (!normalizeSignUpPhone(details.phoneNumber))
    return "Enter a valid contact phone number with + and your country code.";
  if (details.commsTermsVersion !== SIGNUP_COMMS_TERMS_VERSION)
    return "Reload the sign-up page to review the current consent wording.";
  return null;
}

/** Contact values stay in transient form memory and an encrypted, expiring server transaction.
 * The callback binds the vault write to the verified subject before creating a session. */
export function useEmailSignUp() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const inFlight = useRef(false);
  return {
    isLoaded: true,
    busy,
    error,
    reject: setError,
    start: async (details: EmailSignUpDetails, returnTo = "/account", csrfToken?: string) => {
      if (inFlight.current) return false;
      const invalid = signUpContactError(details);
      if (invalid) {
        setError(invalid);
        return false;
      }
      inFlight.current = true;
      setBusy(true);
      setError("");
      try {
        const headers: Record<string, string> = { "content-type": "application/json" };
        if (csrfToken) headers["x-tngo-csrf"] = csrfToken;
        const payload: Record<string, unknown> = {
          mode: "sign-up",
          returnTo: safeAccountReturnTo(returnTo),
          phoneNumber: normalizeSignUpPhone(details.phoneNumber),
          commsTermsAccepted: details.commsTermsAccepted,
          commsTermsVersion: details.commsTermsVersion,
        };
        if (details.policyAcceptance) payload.policyAcceptance = details.policyAcceptance;
        const response = await fetch("/api/auth/login", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
          headers,
          body: JSON.stringify(payload),
        });
        const result = (await response.json()) as { url?: string; error?: string };
        if (response.status === 409 && result?.error === "POLICY_VERSION_CHANGED") {
          setError("The Terms of Use or Privacy Policy changed. Reload to review and try again.");
          return false;
        }
        if (!response.ok || !result.url || new URL(result.url).protocol !== "https:")
          throw new Error("Signup unavailable");
        window.location.assign(result.url);
        return true;
      } catch {
        setError(
          "Account setup could not start. Your contact details have not been submitted as a completed account. Please retry.",
        );
        return false;
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
  };
}

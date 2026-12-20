"use client";
import { useSignUp } from "@clerk/react/legacy";
import { useClerk } from "@clerk/react";
import { useRef, useState } from "react";
import { accountSubjectScope } from "../../lib/domain/account-scope";

export const SIGNUP_COMMS_TERMS_VERSION = "2026-12-20";
export type SignUpContact = {
  emailAddress: string;
  phoneNumber: string;
  commsTermsAccepted: true;
  commsTermsVersion: typeof SIGNUP_COMMS_TERMS_VERSION;
};
export type EmailSignUpDetails = SignUpContact & {
  password: string;
  firstName: string;
  lastName: string;
  legalAccepted: true;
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

class SignUpError extends Error {}

/** The provider's field errors are displayed, never logged or persisted. */
function providerMessage(reason: unknown) {
  const errors = (reason as { errors?: Array<{ longMessage?: unknown; message?: unknown }> } | null)
    ?.errors;
  const first = Array.isArray(errors) ? errors[0] : undefined;
  const text = first?.longMessage ?? first?.message;
  return typeof text === "string" && text.length > 0 && text.length < 240 ? text : null;
}

/** Contact details stay in memory until the authenticated, account-scoped vault handoff.
 * They never enter provider metadata, browser storage, analytics or a client D1 write.
 * Vault acknowledgement is required before reporting sign-up completion. */
export function useEmailSignUp() {
  const { isLoaded, signUp } = useSignUp(),
    { setActive } = useClerk();
  const [busy, setBusy] = useState(false),
    [verify, setVerify] = useState(false),
    [completionPending, setCompletionPending] = useState(false),
    [error, setError] = useState("");
  const inFlight = useRef(false);
  const contact = useRef<SignUpContact | null>(null);
  const completed = useRef<{ sessionId: string; userId: string } | null>(null);

  async function step(run: () => Promise<boolean>, failure: string) {
    if (!isLoaded || !signUp || inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      return await run();
    } catch (reason) {
      setError(
        reason instanceof SignUpError ? reason.message : (providerMessage(reason) ?? failure),
      );
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function finish() {
    const pending = contact.current,
      account = completed.current;
    if (!pending || !account)
      throw new SignUpError("Your sign-up details are no longer available. Start again.");
    // Selecting the created session and binding the request to its subject prevents an account
    // switch from silently vaulting this contact against a different signed-in account.
    try {
      await setActive({ session: account.sessionId });
      const response = await fetch("/api/account/vault-contact", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        headers: {
          "content-type": "application/json",
          "x-tngo-account-scope": await accountSubjectScope(`clerk:${account.userId}`),
        },
        body: JSON.stringify({
          email: pending.emailAddress,
          phoneNumber: pending.phoneNumber,
          commsTermsAccepted: pending.commsTermsAccepted,
          commsTermsVersion: pending.commsTermsVersion,
          source: "web",
        }),
      });
      const result = (await response.json()) as { vaulted?: boolean; termsVersion?: string } | null;
      if (
        !response.ok ||
        result?.vaulted !== true ||
        result.termsVersion !== pending.commsTermsVersion
      )
        throw new Error("Unconfirmed contact handoff");
    } catch {
      throw new SignUpError(
        "Your email is verified, but contact setup is incomplete. Retry to continue.",
      );
    }
    contact.current = null;
    completed.current = null;
    setCompletionPending(false);
    return true;
  }

  return {
    isLoaded,
    busy,
    verify,
    completionPending,
    error,
    reject: (message: string) => setError(message),
    start: (details: EmailSignUpDetails) =>
      step(async () => {
        if (completed.current) throw new SignUpError("Finish contact setup before starting again.");
        contact.current = null;
        const invalid = signUpContactError(details);
        if (invalid) throw new SignUpError(invalid);
        const { firstName, lastName, emailAddress, password, legalAccepted } = details;
        // A contact phone is not a Clerk authentication factor. Only the vault adapter receives it.
        await signUp!.create({ firstName, lastName, emailAddress, password, legalAccepted });
        contact.current = {
          emailAddress,
          phoneNumber: normalizeSignUpPhone(details.phoneNumber)!,
          commsTermsAccepted: details.commsTermsAccepted,
          commsTermsVersion: details.commsTermsVersion,
        };
        setVerify(true);
        await signUp!.prepareEmailAddressVerification({ strategy: "email_code" });
        return true;
      }, "Check your account details."),
    resend: () =>
      step(async () => {
        if (!contact.current || completed.current) return false;
        await signUp!.prepareEmailAddressVerification({ strategy: "email_code" });
        return true;
      }, "The code could not be sent. Try again in a moment."),
    restart: () => {
      if (inFlight.current || completed.current) return;
      contact.current = null;
      setError("");
      setVerify(false);
    },
    confirm: (code: string) =>
      step(async () => {
        if (!contact.current)
          throw new SignUpError("Your sign-up details are no longer available. Start again.");
        if (!completed.current) {
          const result = await signUp!.attemptEmailAddressVerification({ code });
          if (result.status !== "complete" || !result.createdSessionId || !result.createdUserId)
            throw new SignUpError("Complete your account details.");
          completed.current = { sessionId: result.createdSessionId, userId: result.createdUserId };
          setCompletionPending(true);
        }
        return await finish();
      }, "Check your verification code."),
  };
}

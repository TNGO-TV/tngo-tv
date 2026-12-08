"use client";
import { useSignUp } from "@clerk/react/legacy";
import { useClerk } from "@clerk/react";
import { useState } from "react";

export type EmailSignUpDetails = {
  emailAddress: string;
  password: string;
  /** TNGO is a verified site: every account has a first and a last name (the account provider
   * requires both). */
  firstName: string;
  lastName: string;
  legalAccepted?: boolean;
};

class MissingDetails extends Error {
  constructor() {
    super("Complete your account details.");
  }
}

/** The account provider explains what is wrong with a field ("That email address is taken"). */
function providerMessage(reason: unknown) {
  const errors = (reason as { errors?: Array<{ longMessage?: unknown; message?: unknown }> } | null)
    ?.errors;
  const first = Array.isArray(errors) ? errors[0] : undefined;
  const text = first?.longMessage ?? first?.message;
  return typeof text === "string" && text.length > 0 && text.length < 240 ? text : null;
}

/** The one account-creation flow for TNGO's own sign-up frames (/sign-up, /academy/teach):
 * the account provider creates the account and emails a code; the code completes it and signs
 * the member in. Frames own their fields and where the member goes next. Call only where
 * account access is configured (the provider's hooks exist only then). */
export function useEmailSignUp() {
  const { isLoaded, signUp } = useSignUp(),
    { setActive } = useClerk();
  const [busy, setBusy] = useState(false),
    [verify, setVerify] = useState(false),
    [error, setError] = useState("");
  async function step(run: () => Promise<boolean>, failure: string) {
    if (!isLoaded || !signUp || busy) return false;
    setBusy(true);
    setError("");
    try {
      return await run();
    } catch (reason) {
      setError(
        reason instanceof MissingDetails ? reason.message : (providerMessage(reason) ?? failure),
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  return {
    isLoaded,
    busy,
    verify,
    error,
    /** A frame's own check failed before anything was sent (e.g. passwords differ). */
    reject: (message: string) => setError(message),
    /** Create the account and email the verification code. */
    start: (details: EmailSignUpDetails) =>
      step(async () => {
        await signUp!.create(details);
        await signUp!.prepareEmailAddressVerification({ strategy: "email_code" });
        setVerify(true);
        return true;
      }, "Check your account details."),
    /** Email a fresh verification code to the address being verified. */
    resend: () =>
      step(async () => {
        await signUp!.prepareEmailAddressVerification({ strategy: "email_code" });
        return true;
      }, "The code could not be sent. Try again in a moment."),
    /** Go back to the details step, for example to correct the email address. */
    restart: () => {
      setError("");
      setVerify(false);
    },
    /** Check the emailed code; on success the member is signed in. */
    confirm: (code: string) =>
      step(async () => {
        const result = await signUp!.attemptEmailAddressVerification({ code });
        // The code was right but the provider still lacks required details.
        if (result.status !== "complete" || !result.createdSessionId) throw new MissingDetails();
        await setActive({ session: result.createdSessionId });
        return true;
      }, "Check your verification code."),
  };
}

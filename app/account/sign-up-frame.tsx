"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useUser } from "./trigger-session";
import { useEmailSignUp, normalizeSignUpPhone, SIGNUP_COMMS_TERMS_VERSION } from "./email-sign-up";
import { safeAccountReturnTo } from "../../lib/auth/customer";
import { AccessCard, invitationSteps } from "../access-kit/access-shell";
export function SignUpFrame({ returnTo, enabled }: { returnTo: string; enabled: boolean }) {
  return enabled ? (
    <LiveSignUp returnTo={returnTo} />
  ) : (
    <SignUpView returnTo={returnTo} enabled={false} />
  );
}
function LiveSignUp({ returnTo }: { returnTo: string }) {
  const flow = useEmailSignUp(),
    { isSignedIn } = useUser();
  const [phone, setPhone] = useState(""),
    [consent, setConsent] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const phoneNumber = normalizeSignUpPhone(fields.get("phoneNumber"));
    const accepted = fields.get("terms") === "on";
    if (!accepted)
      return flow.reject("Check the Terms of Use & Communications Consent box to continue.");
    if (!phoneNumber)
      return flow.reject("Enter a valid contact phone number with + and your country code.");
    const firstName = String(fields.get("firstName") ?? "").trim(),
      lastName = String(fields.get("lastName") ?? "").trim();
    if (!firstName || !lastName) return flow.reject("Enter your first and last name.");
    const csrfToken = String(fields.get("csrf_token") ?? "").trim();
    await flow.start(
      {
        firstName,
        lastName,
        emailAddress: String(fields.get("email") ?? "").trim(),
        phoneNumber,
        legalAccepted: true,
        commsTermsAccepted: true,
        commsTermsVersion: SIGNUP_COMMS_TERMS_VERSION,
      },
      returnTo,
      csrfToken || undefined,
    );
  }
  return (
    <SignUpView
      returnTo={returnTo}
      enabled
      isLoaded
      isSignedIn={isSignedIn}
      busy={flow.busy}
      phone={phone}
      consent={consent}
      changePhone={setPhone}
      changeConsent={setConsent}
      error={flow.error}
      submit={submit}
    />
  );
}
export type SignUpViewProps = {
  returnTo: string;
  enabled: boolean;
  isLoaded?: boolean;
  isSignedIn?: boolean;
  busy?: boolean;
  phone?: string;
  consent?: boolean;
  changePhone?: (v: string) => void;
  changeConsent?: (v: boolean) => void;
  error?: string;
  submit?: (event: FormEvent<HTMLFormElement>) => void;
};
export function SignUpView({
  returnTo,
  enabled,
  isLoaded = false,
  isSignedIn = false,
  busy = false,
  phone = "",
  consent = false,
  changePhone,
  changeConsent,
  error,
  submit,
}: SignUpViewProps) {
  const destination = safeAccountReturnTo(returnTo),
    invited = destination === "/invite/accept";
  if (isSignedIn)
    return (
      <AccessCard heading="You're signed in" intro={<p>Continue with your account.</p>}>
        <Link className="ax-btn" href={destination}>
          Continue
        </Link>
      </AccessCard>
    );
  return (
    <AccessCard
      steps={invited ? invitationSteps(0) : undefined}
      heading="Create your TNGO account"
      intro={
        <p>
          Review your contact consent, then continue to Trigger to create and verify your sign-in
          securely.
        </p>
      }
    >
      <form className="ax-form" method="post" onSubmit={submit}>
        <input
          type="hidden"
          name="csrf_token"
          data-tngo-csrf="1"
          defaultValue=""
          suppressHydrationWarning
        />
        <div className="ax-row">
          <label className="ax-field">
            <span>First name</span>
            <input name="firstName" autoComplete="given-name" required maxLength={80} />
          </label>
          <label className="ax-field">
            <span>Last name</span>
            <input name="lastName" autoComplete="family-name" required maxLength={80} />
          </label>
        </div>
        <label className="ax-field">
          <span>Email address</span>
          <input name="email" type="email" autoComplete="email" required maxLength={254} />
        </label>
        <label className="ax-field">
          <span>Contact Phone Number</span>
          <input
            name="phoneNumber"
            type="tel"
            autoComplete="tel"
            required
            maxLength={40}
            value={phone}
            onChange={(e) => changePhone?.(e.target.value)}
            aria-describedby="signUpPhoneHelp"
            aria-invalid={Boolean(phone) && !normalizeSignUpPhone(phone)}
          />
          <span id="signUpPhoneHelp" className="signUpFrameHelp">
            Include + and your country code, for example +1 202 555 0123.
          </span>
        </label>
        <label className="ax-check">
          <input
            name="terms"
            type="checkbox"
            required
            aria-describedby="signUpConsentHelp"
            checked={consent}
            onChange={(e) => changeConsent?.(e.target.checked)}
          />
          <span>
            I agree to the <Link href="/legal/terms">TNGO Terms of Use</Link> and consent to my
            email address and phone number being securely vaulted and used by TNGO for product
            updates, news, security checks, and account communications.
          </span>
        </label>
        <p id="signUpConsentHelp" className="ax-note">
          <span>
            Terms of Use &amp; Communications Consent is required. Product updates and news remain
            subject to applicable separate consent and opt-out choices. This does not override
            marketing preferences. Read the <Link href="/legal/privacy">Privacy Policy</Link>.
          </span>
        </p>
        {error && (
          <p className="ax-alert" role="alert">
            {error}
          </p>
        )}
        {!enabled && (
          <p className="ax-alert" role="status">
            Account access is unavailable right now. Try again shortly.
          </p>
        )}
        <button
          className="ax-btn"
          type="submit"
          disabled={!enabled || !isLoaded || busy || !consent || !normalizeSignUpPhone(phone)}
        >
          {busy ? "Opening secure sign-up…" : "Continue to Trigger"}
        </button>
        <p className="ax-note">
          <span>
            Your password and verification are handled by Trigger. Contact details are never stored
            in this browser. <Link href="/legal/privacy">Privacy Policy</Link>
          </span>
        </p>
        <Link
          className="ax-textButton"
          href={`/sign-in?return_to=${encodeURIComponent(destination)}`}
        >
          Already a member? Sign in
        </Link>
      </form>
    </AccessCard>
  );
}

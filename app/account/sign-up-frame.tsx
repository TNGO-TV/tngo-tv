"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useUser } from "@clerk/react";
import {
  useEmailSignUp,
  normalizeSignUpPhone,
  signUpContactError,
  SIGNUP_COMMS_TERMS_VERSION,
} from "./email-sign-up";
import { safeAccountReturnTo } from "../../lib/auth/customer";
import { AccessCard, invitationSteps } from "../access-kit/access-shell";

const INVITATION_RETURN = "/invite/accept";

/** /sign-up: the account provider owns passwords and email verification; TNGO owns the form.
 * Every account has a first and a last name. After Create account the same card asks for the
 * emailed code. */
export function SignUpFrame({ returnTo, enabled }: { returnTo: string; enabled: boolean }) {
  // The account provider's hooks exist only when account access is configured.
  return enabled ? (
    <LiveSignUp returnTo={returnTo} />
  ) : (
    <SignUpView returnTo={returnTo} enabled={false} />
  );
}

function LiveSignUp({ returnTo }: { returnTo: string }) {
  const flow = useEmailSignUp(),
    { isSignedIn } = useUser(),
    [email, setEmail] = useState(""),
    [resent, setResent] = useState(false),
    [phone, setPhone] = useState(""),
    [consent, setConsent] = useState(false);
  const destination = safeAccountReturnTo(returnTo);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (flow.verify) {
      const code = String(fields.get("code") ?? "").replace(/\s+/g, "");
      if (await flow.confirm(code)) {
        try {
          sessionStorage.setItem("tngo_signup_completed", "1");
        } catch {
          // The non-personal completion marker is optional when browser storage is unavailable.
        }
        window.location.assign(destination);
      }
      return;
    }
    const password = String(fields.get("password") ?? "");
    if (password !== fields.get("confirm")) return flow.reject("Passwords must match.");
    const firstName = String(fields.get("firstName") ?? "").trim(),
      lastName = String(fields.get("lastName") ?? "").trim(),
      emailAddress = String(fields.get("email") ?? "").trim();
    if (!firstName || !lastName) return flow.reject("Enter your first and last name.");
    const phoneNumber = normalizeSignUpPhone(fields.get("phoneNumber"));
    const accepted = fields.get("terms") === "on";
    const invalid = signUpContactError({
      phoneNumber: phoneNumber ?? "",
      legalAccepted: accepted ? true : undefined,
      commsTermsAccepted: accepted ? true : undefined,
      commsTermsVersion: SIGNUP_COMMS_TERMS_VERSION,
    });
    if (invalid || !phoneNumber)
      return flow.reject(invalid ?? "Enter a valid contact phone number.");
    if (!accepted) return;
    setEmail(emailAddress);
    setResent(false);
    await flow.start({
      firstName,
      lastName,
      emailAddress,
      password,
      phoneNumber,
      legalAccepted: accepted,
      commsTermsAccepted: accepted,
      commsTermsVersion: SIGNUP_COMMS_TERMS_VERSION,
    });
  }
  return (
    <SignUpView
      returnTo={returnTo}
      enabled
      isLoaded={flow.isLoaded}
      isSignedIn={Boolean(isSignedIn) && !flow.verify}
      busy={flow.busy}
      verify={flow.verify}
      completionPending={flow.completionPending}
      phone={phone}
      consent={consent}
      changePhone={setPhone}
      changeConsent={setConsent}
      email={email}
      error={flow.error}
      resent={resent}
      submit={submit}
      resend={async () => {
        if (await flow.resend()) setResent(true);
      }}
      restart={() => {
        flow.restart();
        setEmail("");
        setPhone("");
        setConsent(false);
        setResent(false);
      }}
    />
  );
}

export type SignUpViewProps = {
  returnTo: string;
  enabled: boolean;
  isLoaded?: boolean;
  isSignedIn?: boolean;
  busy?: boolean;
  verify?: boolean;
  completionPending?: boolean;
  phone?: string;
  consent?: boolean;
  changePhone?: (value: string) => void;
  changeConsent?: (value: boolean) => void;
  email?: string;
  error?: string;
  resent?: boolean;
  submit?: (event: FormEvent<HTMLFormElement>) => void;
  resend?: () => void;
  restart?: () => void;
};

export function SignUpView({
  returnTo,
  enabled,
  isLoaded = false,
  isSignedIn = false,
  busy = false,
  verify = false,
  completionPending = false,
  phone = "",
  consent = false,
  changePhone,
  changeConsent,
  email = "",
  error = "",
  resent = false,
  submit = (event) => event.preventDefault(),
  resend,
  restart,
}: SignUpViewProps) {
  const destination = safeAccountReturnTo(returnTo);
  const invited = destination === INVITATION_RETURN;
  const signIn = `/sign-in?return_to=${encodeURIComponent(destination)}`;
  const steps = invited ? invitationSteps(verify ? 1 : 0) : undefined;
  const ready = enabled && isLoaded && !busy;

  if (isSignedIn)
    return (
      <AccessCard
        heading="You're signed in"
        intro={<p>Your account is ready. Carry on where you left off.</p>}
        steps={invited ? invitationSteps(2) : undefined}
      >
        <a className="ax-btn" href={destination}>
          Continue
        </a>
      </AccessCard>
    );

  if (verify)
    return (
      <AccessCard
        steps={steps}
        heading={completionPending ? "Finish contact setup" : "Check your email"}
        intro={
          completionPending ? (
            <p>Your email is verified. Retry contact setup to finish creating your account.</p>
          ) : (
            <p>
              We sent a six-digit code to {email ? <strong>{email}</strong> : "your email address"}.
              Enter it below to confirm the address is yours.
            </p>
          )
        }
      >
        <form className="ax-form" onSubmit={submit}>
          {!completionPending && (
            <label className="ax-field ax-code">
              <span>Verification code</span>
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 ]{6,7}"
                maxLength={7}
                placeholder="000000"
                required
                autoFocus
              />
            </label>
          )}
          {error && (
            <p className="ax-alert" role="alert">
              {error}
            </p>
          )}
          {resent && !error && (
            <p className="ax-note" role="status">
              A new code is on its way.
            </p>
          )}
          <button className="ax-btn" type="submit" disabled={!ready}>
            {busy ? "Checking…" : completionPending ? "Retry contact setup" : "Verify email"}
          </button>
          {!completionPending && (
            <div className="ax-inline">
              <button type="button" className="ax-textButton" disabled={!ready} onClick={resend}>
                Send a new code
              </button>
              <button type="button" className="ax-textButton" disabled={busy} onClick={restart}>
                Use a different email
              </button>
            </div>
          )}
        </form>
        <div id="clerk-captcha" className="signUpCaptcha" />
      </AccessCard>
    );

  return (
    <AccessCard
      steps={steps}
      heading={invited ? "Create your account" : "Create your TNGO account"}
      intro={
        <p>
          {invited
            ? "Your invitation is waiting. Create your account with the email address it was sent to, and we'll send a code to confirm it."
            : "Use your real name. Every TNGO member is a real, verified person."}
        </p>
      }
    >
      <form className="ax-form" onSubmit={submit}>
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
            onChange={(event) => changePhone?.(event.target.value)}
            aria-describedby="signUpPhoneHelp"
            aria-invalid={Boolean(phone) && !normalizeSignUpPhone(phone)}
          />
          <span id="signUpPhoneHelp" className="signUpFrameHelp">
            Include + and your country code, for example +1 202 555 0123.
          </span>
        </label>
        <div className="ax-row">
          <label className="ax-field">
            <span>Password</span>
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
            />
          </label>
          <label className="ax-field">
            <span>Confirm password</span>
            <input
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
            />
          </label>
        </div>
        <label className="ax-check">
          <input
            type="checkbox"
            name="terms"
            required
            checked={consent}
            onChange={(event) => changeConsent?.(event.target.checked)}
            aria-describedby="signUpConsentHelp"
          />
          <span>
            I agree to the{" "}
            <Link prefetch={false} href="/legal/terms">
              TNGO Terms of Use
            </Link>{" "}
            and consent to my email address and phone number being securely vaulted and used by TNGO
            for product updates, news, security checks, and account communications.
          </span>
        </label>
        <p id="signUpConsentHelp" className="ax-note">
          Terms of Use &amp; Communications Consent is required. Product updates and news remain
          subject to applicable separate consent and opt-out choices. This does not override
          marketing preferences. Read the{" "}
          <Link prefetch={false} href="/legal/privacy">
            Privacy Policy
          </Link>
          .
        </p>
        <div id="clerk-captcha" className="signUpCaptcha" />
        {(error || !enabled) && (
          <p className="ax-alert" role="alert">
            {enabled ? error : "Account access is unavailable right now. Try again shortly."}
          </p>
        )}
        <button
          className="ax-btn"
          type="submit"
          disabled={!ready || !consent || !normalizeSignUpPhone(phone)}
        >
          {busy ? "Creating your account…" : "Create account"}
          {!busy && <Arrow />}
        </button>
      </form>
      <p className="ax-alt">
        Already have an account? <a href={signIn}>Sign in</a>
      </p>
    </AccessCard>
  );
}

export function Arrow() {
  return (
    <svg
      viewBox="0 0 20 20"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M4 10h11M11 5.5 15.5 10 11 14.5" />
    </svg>
  );
}

"use client";
import { botCheckMessage, useTurnstile, TurnstileField } from "../../turnstile-field";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  CREATOR_BETA_STEPS,
  EMPTY_CREATOR_APPLICATION,
  normalizeCreatorApplication,
  validateCreatorApplication,
  type CreatorApplication,
  type CreatorApplicationErrors,
  type CreatorStep,
} from "../../../lib/domain/creator-onboarding";
const labels = { profile: "Profile", channel: "Channel", payouts: "Payouts", review: "Review" };
export function CreatorOnboarding({ initialStep }: { initialStep: CreatorStep }) {
  const verification = useTurnstile();
  const [step, setStep] = useState(initialStep);
  const [values, setValues] = useState<CreatorApplication>({ ...EMPTY_CREATOR_APPLICATION });
  const [errors, setErrors] = useState<CreatorApplicationErrors>({});
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [done, setDone] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const key = useRef("");
  const heading = useRef<HTMLHeadingElement>(null);
  const index = CREATOR_BETA_STEPS.indexOf(step);
  function go(next: CreatorStep) {
    setStep(next);
    setFailure("");
    requestAnimationFrame(() => heading.current?.focus());
  }
  function change(name: keyof CreatorApplication, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
    key.current = "";
  }
  function field(
    name: keyof CreatorApplication,
    label: string,
    maxLength: number,
    multiline = false,
  ) {
    const props = {
      name,
      maxLength,
      value: values[name],
      disabled: busy,
      "aria-invalid": Boolean(errors[name]),
      "aria-describedby": errors[name] ? `creator-${name}-error` : undefined,
      onChange: (event: { target: { value: string } }) => change(name, event.target.value),
    };
    return (
      <label className="creatorField">
        <span>{label}</span>
        {multiline ? (
          <textarea {...props} rows={3} />
        ) : (
          <input
            {...props}
            autoComplete={name === "bankAccount" || name === "taxInformation" ? "off" : undefined}
          />
        )}{" "}
        {errors[name] && <small id={`creator-${name}-error`}>{errors[name]}</small>}
      </label>
    );
  }
  async function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = normalizeCreatorApplication({ ...values });
    const found = validateCreatorApplication(value, step === "review" ? "all" : step);
    setErrors(found);
    if (Object.keys(found).length) {
      if (step === "review")
        go(
          found.displayName || found.handle || found.country
            ? "profile"
            : found.channelName || found.about || found.website
              ? "channel"
              : "payouts",
        );
      return;
    }
    if (step !== "review") {
      go(CREATOR_BETA_STEPS[index + 1]);
      return;
    }
    if (!consentConfirmed) {
      setFailure("Required");
      return;
    }
    if (!key.current) key.current = `creator-${crypto.randomUUID()}`;
    setBusy(true);
    setFailure("");
    setSignIn(false);
    try {
      const response = await fetch("/api/v1/creator-onboarding", {
        method: "POST",
        headers: {
          ...verification.headers(),
          "content-type": "application/json",
          "idempotency-key": key.current,
        },
        body: JSON.stringify({ ...value, consentConfirmed: true }),
      });
      const body = (await response.json()) as {
        error?: string;
        message?: string;
        fields?: CreatorApplicationErrors;
      };
      if (response.status === 401) {
        setSignIn(true);
        return;
      }
      if (!response.ok) {
        if (body.fields) setErrors(body.fields);
        throw new Error(botCheckMessage(body.error) ?? body.message ?? "Try again");
      }
      setValues({ ...EMPTY_CREATOR_APPLICATION });
      setDone(true);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Try again");
    } finally {
      verification.reset();
      setBusy(false);
    }
  }
  if (done)
    return (
      <section className="creatorOnboardingCard">
        <h1>Sent</h1>
        <Link className="creatorPrimary" href="/creators">
          Done
        </Link>
      </section>
    );
  return (
    <section className="creatorOnboardingCard creatorOnboarding">
      <h1 id="creator-onboarding-title" ref={heading} tabIndex={-1}>
        {labels[step]}
      </h1>
      <div className="creatorOnboardingLayout">
        <aside>
          <ol className="creatorStepList">
            <li>✓ 1 Account</li>
            {CREATOR_BETA_STEPS.map((item, position) => (
              <li key={item} aria-current={item === step ? "step" : undefined}>
                <button type="button" disabled={busy || position > index} onClick={() => go(item)}>
                  {position < index ? "✓ " : ""}
                  {position + 2} {labels[item]}
                </button>
              </li>
            ))}
          </ol>
          <div className="creatorPhoneProgress">
            <span>
              {index + 2} / 5 · {labels[step]}
            </span>
            <progress max={5} value={index + 2} />
          </div>
        </aside>
        <form
          onSubmit={(event) => void next(event)}
          noValidate
          aria-labelledby="creator-onboarding-title"
          className="creatorForm"
        >
          {step === "profile" && (
            <>
              {field("displayName", "Display name", 100)}
              {field("handle", "Username", 60)}
              {field("country", "Country", 100)}
            </>
          )}
          {step === "channel" && (
            <>
              {field("channelName", "Channel name", 100)}
              {field("about", "About", 600, true)}
              {field("website", "Website", 300)}
            </>
          )}
          {step === "payouts" && (
            <>
              {field("payoutCountry", "Country", 100)}
              {field("accountHolder", "Account holder", 160)}
              {field("bankAccount", "Bank account", 200)}
              {field("taxInformation", "Tax information", 500)}
            </>
          )}
          {step === "review" && (
            <>
              <dl className="creatorReview">
                <dt>Profile</dt>
                <dd>
                  {values.displayName} · {values.handle}
                  <button type="button" onClick={() => go("profile")}>
                    Edit
                  </button>
                </dd>
                <dt>Channel</dt>
                <dd>
                  {values.channelName}
                  <button type="button" onClick={() => go("channel")}>
                    Edit
                  </button>
                </dd>
                <dt>Payouts</dt>
                <dd>
                  {values.accountHolder || "—"}
                  <button type="button" onClick={() => go("payouts")}>
                    Edit
                  </button>
                </dd>
              </dl>
              <label className="creatorConsent">
                <input
                  type="checkbox"
                  checked={consentConfirmed}
                  onChange={(event) => setConsentConfirmed(event.target.checked)}
                />
                <span>I agree</span>
              </label>
            </>
          )}
          {failure && (
            <p role="alert" className="creatorError">
              {failure}
            </p>
          )}
          {signIn && <Link href="/creators/sign-up">Sign in</Link>}
          {step === "review" && (
            <TurnstileField action="creator_application" widget={verification.widget} />
          )}
          <div className="creatorActions">
            <button className="creatorPrimary" type="submit" disabled={busy}>
              {step === "review" ? "Submit" : "Continue"}
            </button>
            {index > 0 ? (
              <button
                className="creatorSecondary"
                type="button"
                disabled={busy}
                onClick={() => go(CREATOR_BETA_STEPS[index - 1])}
              >
                Back
              </button>
            ) : (
              <Link className="creatorSecondary" href="/creators/sign-up">
                Back
              </Link>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}

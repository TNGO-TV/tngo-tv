"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import {
  CREATOR_ONBOARDING_LIMITS,
  CREATOR_ONBOARDING_STEPS,
  CREATOR_SIGN_UP_PATH,
  normalizeCreatorHandle,
  normalizeCreatorOnboarding,
  validateCreatorOnboarding,
  type CreatorOnboardingErrors,
  type CreatorOnboardingInput,
  type CreatorOnboardingStep,
  type CreatorSignupMode,
} from "../../../lib/domain/creator-signup";

const STORAGE_KEY = "tngo.creatorOnboarding.v1";
const EMPTY: CreatorOnboardingInput = { channelName: "", handle: "", about: "", website: "", country: "" };
const TITLES: Record<CreatorOnboardingStep, string> = { channel: "Your channel", about: "About you", review: "Review" };

type Done = { reference: string; studioPath: string | null };

export function CreatorOnboarding({ mode, initialStep, consent }: { mode: CreatorSignupMode; initialStep: CreatorOnboardingStep; consent: string }) {
  const [step, setStep] = useState<CreatorOnboardingStep>(initialStep);
  const [values, setValues] = useState<CreatorOnboardingInput>(EMPTY);
  const [handleEdited, setHandleEdited] = useState(false);
  const [errors, setErrors] = useState<CreatorOnboardingErrors>({});
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [signIn, setSignIn] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const submissionKey = useRef("");
  const heading = useRef<HTMLHeadingElement>(null);
  const restored = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as Record<string, unknown> | null;
      if (saved && typeof saved === "object" && !Array.isArray(saved)) {
        // One-time restore of this tab's saved draft.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setValues({ ...normalizeCreatorOnboarding(saved), handle: normalizeCreatorHandle(saved.handle) });
        if (saved.handle) setHandleEdited(true);
      }
    } catch { /* start empty */ }
    restored.current = true;
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(values)); } catch { /* storage unavailable */ }
  }, [values]);

  function update(field: keyof CreatorOnboardingInput, value: string) {
    setValues(current => {
      const next = { ...current, [field]: value };
      if (field === "channelName" && !handleEdited) next.handle = normalizeCreatorHandle(value);
      if (field === "handle") next.handle = normalizeCreatorHandle(value);
      return next;
    });
    setErrors(current => ({ ...current, [field]: undefined }));
    submissionKey.current = "";
  }

  function go(next: CreatorOnboardingStep) {
    setStep(next);
    setFailure("");
    const url = new URL(window.location.href);
    url.searchParams.set("step", next);
    window.history.replaceState(null, "", url);
    requestAnimationFrame(() => heading.current?.focus());
  }

  async function submit() {
    const value = normalizeCreatorOnboarding({ ...values });
    const found = validateCreatorOnboarding(value);
    if (Object.keys(found).length) { setErrors(found); go(found.channelName || found.handle ? "channel" : "about"); return; }
    if (!consentConfirmed) { setFailure("Confirm to continue."); return; }
    if (!submissionKey.current) submissionKey.current = `creator-${crypto.randomUUID()}`;
    setBusy(true); setFailure(""); setSignIn(false);
    try {
      const response = await fetch("/api/v1/creator-onboarding", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": submissionKey.current },
        body: JSON.stringify({ ...value, consentConfirmed: true }),
      });
      const body = await response.json().catch(() => ({})) as { reference?: string; studioPath?: string | null; message?: string; fields?: CreatorOnboardingErrors };
      if (response.status === 401) { setSignIn(true); return; }
      if (!response.ok) {
        if (body.fields) setErrors(body.fields);
        setFailure(body.message || "Could not save. Try again.");
        return;
      }
      try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
      setDone({ reference: body.reference ?? "", studioPath: body.studioPath ?? null });
      requestAnimationFrame(() => heading.current?.focus());
    } catch {
      setFailure("Could not save. Try again.");
    } finally { setBusy(false); }
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === "review") { void submit(); return; }
    const found = validateCreatorOnboarding(normalizeCreatorOnboarding({ ...values }), step);
    setErrors(found);
    if (Object.keys(found).length) return;
    go(CREATOR_ONBOARDING_STEPS[CREATOR_ONBOARDING_STEPS.indexOf(step) + 1]);
  }

  if (done) {
    return <section className="creatorOnboardingCard" aria-labelledby="creator-onboarding-title">
      <h1 id="creator-onboarding-title" ref={heading} tabIndex={-1}>{mode === "self-serve" && done.studioPath ? "Channel created." : "Application sent."}</h1>
      {done.reference ? <p className="creatorReference">{done.reference}</p> : null}
      <div className="creatorActions">
        {done.studioPath ? <a className="creatorPrimary" href={done.studioPath}>Open Studio</a> : <Link prefetch={false} className="creatorPrimary" href="/creators">Done</Link>}
      </div>
    </section>;
  }

  const index = CREATOR_ONBOARDING_STEPS.indexOf(step);
  const described = (name: keyof CreatorOnboardingInput) => errors[name] ? { "aria-invalid": true, "aria-describedby": `creator-${name}-error` } : {};
  const field = (name: keyof CreatorOnboardingInput, label: string, input: ReactNode) => (
    <label className="creatorField" data-invalid={errors[name] ? "true" : undefined}>
      <span>{label}</span>
      {input}
      {errors[name] ? <small id={`creator-${name}-error`}>{errors[name]}</small> : null}
    </label>
  );

  return <form className="creatorOnboardingCard" onSubmit={next} noValidate aria-labelledby="creator-onboarding-title">
    <ol className="creatorSteps" aria-label={`Step ${index + 1} of ${CREATOR_ONBOARDING_STEPS.length}`}>
      {CREATOR_ONBOARDING_STEPS.map((item, position) => <li key={item} data-done={position <= index ? "true" : undefined} />)}
    </ol>
    <h1 id="creator-onboarding-title" ref={heading} tabIndex={-1}>{TITLES[step]}</h1>
    {step === "channel" && <>
      {field("channelName", "Channel name", <input name="channelName" autoComplete="organization" maxLength={CREATOR_ONBOARDING_LIMITS.channelName} value={values.channelName} onChange={event => update("channelName", event.target.value)} {...described("channelName")} />)}
      {field("handle", "Handle", <span className="creatorHandle"><b aria-hidden="true">@</b><input name="handle" autoCapitalize="none" spellCheck={false} maxLength={CREATOR_ONBOARDING_LIMITS.handle} value={values.handle} onChange={event => { setHandleEdited(true); update("handle", event.target.value); }} {...described("handle")} /></span>)}
    </>}
    {step === "about" && <>
      {field("about", "About", <textarea name="about" maxLength={CREATOR_ONBOARDING_LIMITS.about} value={values.about} onChange={event => update("about", event.target.value)} {...described("about")} />)}
      {field("website", "Website", <input name="website" type="url" inputMode="url" autoComplete="url" maxLength={CREATOR_ONBOARDING_LIMITS.website} value={values.website} onChange={event => update("website", event.target.value)} {...described("website")} />)}
      {field("country", "Country", <input name="country" autoComplete="country-name" maxLength={CREATOR_ONBOARDING_LIMITS.country} value={values.country} onChange={event => update("country", event.target.value)} {...described("country")} />)}
    </>}
    {step === "review" && <>
      <dl className="creatorReview">
        <dt>Channel</dt><dd>{values.channelName}</dd>
        <dt>Handle</dt><dd>{values.handle ? `@${values.handle}` : ""}</dd>
        <dt>About</dt><dd>{values.about}</dd>
        {values.website ? <><dt>Website</dt><dd>{values.website}</dd></> : null}
        {values.country ? <><dt>Country</dt><dd>{values.country}</dd></> : null}
      </dl>
      {consent ? <label className="creatorConsent"><input type="checkbox" checked={consentConfirmed} onChange={event => { setConsentConfirmed(event.target.checked); setFailure(""); }} /><span>{consent}</span></label> : null}
    </>}
    {failure ? <p className="creatorError" role="alert">{failure}</p> : null}
    {signIn ? <p className="creatorError" role="alert"><a href={CREATOR_SIGN_UP_PATH}>Sign in</a></p> : null}
    <div className="creatorActions">
      <button className="creatorPrimary" type="submit" disabled={busy}>{step === "review" ? (mode === "self-serve" ? "Create channel" : "Apply") : "Next"}</button>
      {index > 0 ? <button className="creatorSecondary" type="button" onClick={() => go(CREATOR_ONBOARDING_STEPS[index - 1])}>Back</button> : null}
    </div>
  </form>;
}

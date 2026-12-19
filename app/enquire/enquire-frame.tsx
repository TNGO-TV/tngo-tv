"use client";

import { fieldValidation } from "../../lib/domain/form-validation";
import { botCheckMessage, useTurnstile, TurnstileField } from "../turnstile-field";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  TNGO_ENQUIRY_ROUTES,
  resolveTngoEnquiryRoute,
  type TngoEnquiryIntent,
} from "../../lib/domain/tngo-enquiries";

const FORM_ID = "tngo-enquiry";

const PROCESS_STEPS = [
  {
    code: "01",
    title: "Share Your Details",
    body: "Tell us what you want to make: your idea, audience, experience, and a public viewing link if you have one.",
  },
  {
    code: "02",
    title: "Keep Your Reference",
    body: "Keep your reference. It does not confirm delivery, a booking, or a publishing agreement.",
  },
  {
    code: "03",
    title: "Agree the Details Together",
    body: "Rights, commercial terms, and publication are reviewed separately with the responsible TNGO desk.",
  },
] as const;

function fields(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

type EnquireProps = { initialIntent: TngoEnquiryIntent };

export function EnquireFrame(props: EnquireProps) {
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? (
    <VerifiedEnquiry {...props} />
  ) : (
    <EnquiryForm {...props} />
  );
}

function VerifiedEnquiry(props: EnquireProps) {
  const verification = useTurnstile();
  return <EnquiryForm {...props} verification={verification} />;
}

function EnquiryForm({
  initialIntent,
  verification,
}: EnquireProps & { verification?: ReturnType<typeof useTurnstile> }) {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [intent, setIntent] = useState<TngoEnquiryIntent>(initialIntent);
  const [availability, setAvailability] = useState<Partial<
    Record<TngoEnquiryIntent, boolean>
  > | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reference, setReference] = useState("");
  const retry = useRef<{ fingerprint: string; key: string } | null>(null);
  const route = resolveTngoEnquiryRoute(intent) ?? TNGO_ENQUIRY_ROUTES[2];
  const available = availability?.[route.intent] === true;

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/tngo-enquiries", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = fields(await response.json());
        const next: Partial<Record<TngoEnquiryIntent, boolean>> = {};
        if (response.ok && body && Array.isArray(body.routes))
          for (const candidate of body.routes) {
            const known = resolveTngoEnquiryRoute(fields(candidate)?.intent);
            if (known) next[known.intent] = fields(candidate)?.available === true;
          }
        if (!controller.signal.aborted) setAvailability(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAvailability({});
      });
    return () => controller.abort();
  }, []);

  function selectIntent(nextIntent: TngoEnquiryIntent) {
    setIntent(nextIntent);
    setConsent(false);
    setMessage("");
    setReference("");
    retry.current = null;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !available) return;
    if (!consent) {
      setMessage("Tick the consent box so TNGO may store and route this enquiry.");
      return;
    }
    const form = event.currentTarget;
    const values = new FormData(form);
    const link = String(values.get("link") ?? "").trim();
    const payload = {
      intent: route.intent,
      name: String(values.get("name") ?? ""),
      replyEmail: String(values.get("replyEmail") ?? ""),
      country: "",
      subject: route.label,
      message:
        String(values.get("message") ?? "") + (link ? `\n\nPublic viewing link: ${link}` : ""),
      consentConfirmed: true,
      website: String(values.get("website") ?? ""),
    };
    const fingerprint = JSON.stringify(payload);
    const key =
      retry.current?.fingerprint === fingerprint ? retry.current.key : crypto.randomUUID();
    retry.current = { fingerprint, key };
    setBusy(true);
    setMessage("");
    setReference("");
    try {
      const response = await fetch("/api/v1/tngo-enquiries", {
        method: "POST",
        headers: {
          ...verification?.headers(),
          "content-type": "application/json",
          "idempotency-key": key,
        },
        body: fingerprint,
      });
      const body = fields(await response.json());
      if (
        !response.ok ||
        body?.accepted !== true ||
        typeof body.reference !== "string" ||
        !/^TNGO-[A-Z0-9-]{8,32}$/.test(body.reference)
      ) {
        throw new Error(
          botCheckMessage(body?.error) ??
            (response.status === 429
              ? "Please wait before sending another enquiry."
              : "Your enquiry could not be saved. Your entries are still here; please try again."),
        );
      }
      setReference(body.reference);
      retry.current = null;
      form.reset();
      setConsent(false);
    } catch (reason) {
      setMessage(
        reason instanceof Error
          ? reason.message
          : "Your enquiry could not be saved. Your entries are still here; please try again.",
      );
    } finally {
      verification?.reset();
      setBusy(false);
    }
  }

  const status = reference
    ? `Enquiry saved. Keep your reference: ${reference}`
    : message ||
      (availability === null
        ? ""
        : available
          ? ""
          : `Enquiries for ${route.label} are unavailable right now. Please try again later.`);

  return (
    <div className="tv-surface tv-surface-light">
      <form id={FORM_ID} onSubmit={submit} hidden>
        <input name="website" tabIndex={-1} autoComplete="off" />
      </form>

      <main id="main-content" className="py-10 lg:py-16">
        <div className="tv-container">
          <div className="border-b border-tv-line pb-6">
            <div className="tv-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-tv-lime">
              <span className="h-2 w-2 rounded-full bg-tv-lime" aria-hidden="true" />
              <span>TNGO DESK ROUTING · CONTACT</span>
            </div>
            <h1 className="mt-2 text-3xl font-bold text-white sm:text-5xl">
              Contact the TNGO Team
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-tv-muted sm:text-base">
              Select the right TNGO desk for advertising, official brand channels, creator films, or
              Academy teaching. Every enquiry receives a reference number.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            {/* Left: Live Enquiry Form */}
            <section
              aria-label="Enquiry form"
              className="border border-tv-line bg-tv-panel p-6 sm:p-8 lg:col-span-7"
            >
              {status ? (
                <div
                  role={reference ? "status" : "alert"}
                  className={`mb-6 border px-4 py-3 text-sm font-medium ${
                    reference
                      ? "border-tv-lime bg-tv-raised text-tv-lime"
                      : "border-[#fecaca] bg-[#fef2f2] text-[#991b1b]"
                  }`}
                >
                  {status}
                </div>
              ) : null}

              <div className="flex flex-col gap-5">
                <div className="enq-field">
                  <label htmlFor="enq-intent" className="enq-label">
                    Enquiry type
                  </label>
                  <select
                    id="enq-intent"
                    className="enq-select"
                    form={FORM_ID}
                    name="intent"
                    aria-label="Enquiry type"
                    value={intent}
                    disabled={busy}
                    onChange={(event) => {
                      const next = resolveTngoEnquiryRoute(event.target.value);
                      if (next) selectIntent(next.intent);
                    }}
                  >
                    {TNGO_ENQUIRY_ROUTES.map((option) => (
                      <option key={option.intent} value={option.intent}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div className="enq-field">
                    <label htmlFor="enq-name" className="enq-label">
                      Name
                    </label>
                    <input
                      {...fieldValidation("enq-name", fieldErrors["enq-name"])}
                      onInvalid={(event) => {
                        const message = event.currentTarget.validationMessage;
                        setFieldErrors((current) => ({ ...current, "enq-name": message }));
                      }}
                      onInput={() => setFieldErrors((current) => ({ ...current, "enq-name": "" }))}
                      type="text"
                      form={FORM_ID}
                      name="name"
                      autoComplete="name"
                      required
                      disabled={busy}
                      placeholder="Your full name"
                      className="enq-input"
                    />
                    {fieldErrors["enq-name"] && (
                      <p id="enq-name-error" role="alert">
                        {fieldErrors["enq-name"]}
                      </p>
                    )}
                  </div>
                  <div className="enq-field">
                    <label htmlFor="enq-email" className="enq-label">
                      Email
                    </label>
                    <input
                      {...fieldValidation("enq-email", fieldErrors["enq-email"])}
                      onInvalid={(event) => {
                        const message = event.currentTarget.validationMessage;
                        setFieldErrors((current) => ({ ...current, "enq-email": message }));
                      }}
                      onInput={() => setFieldErrors((current) => ({ ...current, "enq-email": "" }))}
                      type="email"
                      form={FORM_ID}
                      name="replyEmail"
                      autoComplete="email"
                      required
                      disabled={busy}
                      placeholder="you@company.com"
                      className="enq-input"
                    />
                    {fieldErrors["enq-email"] && (
                      <p id="enq-email-error" role="alert">
                        {fieldErrors["enq-email"]}
                      </p>
                    )}
                  </div>
                </div>

                <div className="enq-field">
                  <label htmlFor="enq-message" className="enq-label">
                    Your idea
                  </label>
                  <textarea
                    {...fieldValidation("enq-message", fieldErrors["enq-message"])}
                    onInvalid={(event) => {
                      const message = event.currentTarget.validationMessage;
                      setFieldErrors((current) => ({ ...current, "enq-message": message }));
                    }}
                    onInput={() => setFieldErrors((current) => ({ ...current, "enq-message": "" }))}
                    form={FORM_ID}
                    name="message"
                    required
                    disabled={busy}
                    placeholder="Tell us about your campaign, official channel, film, or course."
                    className="enq-textarea"
                  />
                  {fieldErrors["enq-message"] && (
                    <p id="enq-message-error" role="alert">
                      {fieldErrors["enq-message"]}
                    </p>
                  )}
                </div>

                <div className="enq-field">
                  <label htmlFor="enq-link" className="enq-label">
                    Public viewing link (optional)
                  </label>
                  <input
                    id="enq-link"
                    type="url"
                    form={FORM_ID}
                    name="link"
                    autoComplete="url"
                    disabled={busy}
                    placeholder="https://"
                    className="enq-input"
                  />
                </div>

                {verification && <TurnstileField action="enquire" widget={verification.widget} />}

                <label className="enq-consent">
                  <input
                    type="checkbox"
                    form={FORM_ID}
                    required
                    name="consentConfirmed"
                    value="yes"
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                  />
                  <span>{route.consent}</span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-tv-line pt-5">
                  <span className="tv-mono text-xs text-tv-muted">
                    DESK: {route.label.toUpperCase()}
                  </span>
                  <button
                    type="submit"
                    form={FORM_ID}
                    className="tv-btn-lime"
                    disabled={busy || !available}
                  >
                    {busy ? "Sending…" : "Send enquiry"}
                  </button>
                </div>
              </div>
            </section>

            {/* Right: Operational Desks & 3-Step Process */}
            <aside className="flex flex-col gap-6 lg:col-span-5">
              <div className="border border-tv-line bg-tv-panel p-6">
                <p className="tv-mono text-xs font-semibold tracking-wider text-tv-lime">
                  OPERATIONAL DESKS
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  {TNGO_ENQUIRY_ROUTES.map((option) => {
                    const active = option.intent === route.intent;
                    return (
                      <button
                        key={option.intent}
                        type="button"
                        disabled={busy}
                        onClick={() => selectIntent(option.intent)}
                        className={`flex items-center justify-between border px-4 py-3 text-left text-sm font-semibold transition-colors ${
                          active
                            ? "border-tv-lime bg-tv-ink text-white"
                            : "border-tv-line bg-tv-ink/60 text-tv-muted hover:border-[#4B5563] hover:text-white"
                        }`}
                      >
                        <span>{option.label}</span>
                        <span className="tv-mono text-[11px] text-tv-lime">
                          {active ? "SELECTED" : "SELECT"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border border-tv-line bg-tv-panel p-6">
                <p className="tv-mono text-xs font-semibold tracking-wider text-tv-lime">
                  WHAT HAPPENS NEXT
                </p>
                <div className="mt-4 flex flex-col gap-4">
                  {PROCESS_STEPS.map((step) => (
                    <div
                      key={step.code}
                      className="border-t border-tv-line pt-4 first:border-t-0 first:pt-0"
                    >
                      <span className="tv-mono text-xs font-semibold text-tv-lime">
                        {step.code}
                      </span>
                      <h2 className="mt-1 text-base font-bold text-white">{step.title}</h2>
                      <p className="mt-1 text-xs leading-relaxed text-tv-muted">{step.body}</p>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}

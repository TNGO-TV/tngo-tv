"use client";

import { fieldValidation } from "../../lib/domain/form-validation";
import { botCheckMessage, useTurnstile, TurnstileField } from "../turnstile-field";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  TNGO_ENQUIRY_ROUTES,
  resolveTngoEnquiryRoute,
  type TngoEnquiryIntent,
} from "../../lib/domain/tngo-enquiries";
import { Facts, PhotoHero } from "../ui/photo-page";

const FORM_ID = "tngo-enquiry";

const PROCESS_STEPS = [
  {
    title: "Send your message",
    body: "Tell us what you want to do. If you have a film or a website to show us, add the link.",
  },
  {
    title: "Keep your reference number",
    body: "You get it as soon as your message is saved. It shows we have your message. It is not a booking.",
  },
  {
    title: "Settle the terms with us",
    body: "If we go ahead, we agree the price, rights and dates with you before any work starts.",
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

      <main id="main-content">
        <PhotoHero
          title="Contact TNGO"
          lede="Choose what you are writing about and tell us what you have in mind. We reply by email."
        />
        <div className="tv-container photoSection">
          <div className="enq-layout">
            <section aria-label="Enquiry form">
              {status ? (
                <div
                  role={reference ? "status" : "alert"}
                  className={`mb-6 border px-4 py-3 text-sm font-medium ${
                    reference ? "border-current" : "border-[#fecaca] bg-[#fef2f2] text-[#991b1b]"
                  }`}
                >
                  {status}
                </div>
              ) : null}

              <div className="flex flex-col gap-5">
                <div className="enq-field">
                  <label htmlFor="enq-intent" className="enq-label">
                    What is this about?
                  </label>
                  <select
                    id="enq-intent"
                    className="enq-select"
                    form={FORM_ID}
                    name="intent"
                    aria-label="What is this about?"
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
                    Your message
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
                    placeholder="What do you want to do with TNGO?"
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

                <div>
                  <button
                    type="submit"
                    form={FORM_ID}
                    className="tv-btn-lime"
                    disabled={busy || !available}
                  >
                    {busy ? "Sending…" : "Send message"}
                  </button>
                </div>
              </div>
            </section>

            <aside className="enq-next">
              <h2>What happens next</h2>
              <Facts items={PROCESS_STEPS} numbered stacked />
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}

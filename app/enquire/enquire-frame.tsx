"use client";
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

const NAV_ITEMS = [
  { label: "Home", href: "/" },
  { label: "Watch", href: "/watch" },
  { label: "Brands", href: "/brands" },
  { label: "Academy", href: "/academy" },
  { label: "Creators", href: "/creators" },
  { label: "News", href: "/news" },
  { label: "Advertise", href: "/advertise" },
  { label: "Contact", href: "/enquire" },
] as const;

function fields(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

type EnquireProps = { layouts?: unknown; initialIntent: TngoEnquiryIntent };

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
    <div className="tngo-enq-r1">
      <form id={FORM_ID} onSubmit={submit} hidden>
        <input name="website" tabIndex={-1} autoComplete="off" />
      </form>

      <header className="enq-header">
        <div className="enq-container enq-header-inner">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" aria-label="TNGO.TV home" className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/branding/tngo-white-380.webp"
              srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
              sizes="96px"
              alt="TNGO"
              width={96}
              height={38}
              className="h-7 w-auto"
            />
            <span className="enq-mono border border-[#262A30] bg-[#141619] px-1.5 py-0.5 text-[10px] font-bold text-[#C8E600]">
              TV
            </span>
          </a>

          <nav className="enq-nav-links" aria-label="Primary">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="enq-nav-link"
                aria-current={item.href === "/enquire" ? "page" : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <a href="/sign-in" className="enq-btn-ghost !min-h-[38px] !px-3.5">
              Sign in
            </a>
            <a href="/sign-up" className="enq-btn-lime !min-h-[38px] !px-4">
              Join TNGO
            </a>
          </div>
        </div>
      </header>

      <main id="main-content" className="py-10 lg:py-16">
        <div className="enq-container">
          <div className="border-b border-[#262A30] pb-6">
            <div className="enq-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
              <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
              <span>TNGO DESK ROUTING · CONTACT</span>
            </div>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-5xl">
              Contact the TNGO Team
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#9CA3AF] sm:text-base">
              Select the right TNGO desk for advertising, official brand channels, creator films, or
              Academy teaching. Every enquiry receives a reference number.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            {/* Left: Live Enquiry Form */}
            <section
              aria-label="Enquiry form"
              className="border border-[#262A30] bg-[#141619] p-6 sm:p-8 lg:col-span-7"
            >
              {status ? (
                <div
                  role={reference ? "status" : "alert"}
                  className={`mb-6 border px-4 py-3 text-sm font-medium ${
                    reference
                      ? "border-[#C8E600] bg-[#0B0C0E] text-[#C8E600]"
                      : "border-[#7F1D1D] bg-[#1F1214] text-[#FCA5A5]"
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
                      id="enq-name"
                      type="text"
                      form={FORM_ID}
                      name="name"
                      autoComplete="name"
                      required
                      disabled={busy}
                      placeholder="Your full name"
                      className="enq-input"
                    />
                  </div>
                  <div className="enq-field">
                    <label htmlFor="enq-email" className="enq-label">
                      Email
                    </label>
                    <input
                      id="enq-email"
                      type="email"
                      form={FORM_ID}
                      name="replyEmail"
                      autoComplete="email"
                      required
                      disabled={busy}
                      placeholder="you@company.com"
                      className="enq-input"
                    />
                  </div>
                </div>

                <div className="enq-field">
                  <label htmlFor="enq-message" className="enq-label">
                    Your idea
                  </label>
                  <textarea
                    id="enq-message"
                    form={FORM_ID}
                    name="message"
                    required
                    disabled={busy}
                    placeholder="Tell us about your campaign, official channel, film, or course."
                    className="enq-textarea"
                  />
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

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#262A30] pt-5">
                  <span className="enq-mono text-xs text-[#9CA3AF]">
                    DESK: {route.label.toUpperCase()}
                  </span>
                  <button
                    type="submit"
                    form={FORM_ID}
                    className="enq-btn-lime"
                    disabled={busy || !available}
                  >
                    {busy ? "Sending…" : "Send enquiry"}
                  </button>
                </div>
              </div>
            </section>

            {/* Right: Operational Desks & 3-Step Process */}
            <aside className="flex flex-col gap-6 lg:col-span-5">
              <div className="border border-[#262A30] bg-[#141619] p-6">
                <p className="enq-mono text-xs font-semibold tracking-wider text-[#C8E600]">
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
                            ? "border-[#C8E600] bg-[#0B0C0E] text-white"
                            : "border-[#262A30] bg-[#0B0C0E]/60 text-[#9CA3AF] hover:border-[#4B5563] hover:text-white"
                        }`}
                      >
                        <span>{option.label}</span>
                        <span className="enq-mono text-[11px] text-[#C8E600]">
                          {active ? "SELECTED" : "SELECT"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border border-[#262A30] bg-[#141619] p-6">
                <p className="enq-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                  WHAT HAPPENS NEXT
                </p>
                <div className="mt-4 flex flex-col gap-4">
                  {PROCESS_STEPS.map((step) => (
                    <div
                      key={step.code}
                      className="border-t border-[#262A30] pt-4 first:border-t-0 first:pt-0"
                    >
                      <span className="enq-mono text-xs font-semibold text-[#C8E600]">
                        {step.code}
                      </span>
                      <h2 className="mt-1 text-base font-bold text-white">{step.title}</h2>
                      <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">{step.body}</p>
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

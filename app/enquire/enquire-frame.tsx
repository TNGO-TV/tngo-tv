"use client";
import { botCheckMessage, useTurnstile, TurnstileField } from "../turnstile-field";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  FigmaLayoutView,
  type LayoutNode,
  type RouteLayouts,
} from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../figma-layouts/footer";
import {
  TNGO_ENQUIRY_ROUTES,
  resolveTngoEnquiryRoute,
  type TngoEnquiryIntent,
} from "../../lib/domain/tngo-enquiries";

const FORM_ID = "tngo-enquiry";
const STEPS =
  "1. Tell us what you want to make: your idea, audience, experience and a public viewing link if you have one.\n2. Keep your reference. It does not confirm delivery, a booking or a publishing agreement.\n3. Agree the details together. Rights, commercial terms and publication are reviewed separately.";

function fields(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** /enquire (frames 356:1302 family). The frame's five fields are the live form; the enquiry
 * type is its subject and a viewing link joins the message. The consent the team handling the
 * enquiry needs (required by law) sits above Send enquiry; layers below move down by its height. */
type EnquireProps = { layouts: RouteLayouts; initialIntent: TngoEnquiryIntent };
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
  layouts,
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

  const bindings = bindDevices(layouts, (tree, set) => {
    set(
      tree.descendants(tree.root).find((node) => node.text?.startsWith("Process copy")),
      { text: STEPS, grow: true },
    );
    const card = tree.section("Enquiry");
    if (card) {
      const inputs = tree.children(card).filter((node: LayoutNode) => tree.base(node) === "Input");
      const [type, name, email, idea, link] = inputs;
      set(type, {
        element: (
          <select
            className="figmaBoundInput enquireSelect"
            form={FORM_ID}
            name="intent"
            aria-label="Enquiry type"
            value={intent}
            disabled={busy}
            onChange={(event) => {
              const next = resolveTngoEnquiryRoute(event.target.value);
              if (next) {
                setIntent(next.intent);
                setConsent(false);
                setMessage("");
                setReference("");
                retry.current = null;
              }
            }}
          >
            {TNGO_ENQUIRY_ROUTES.map((option) => (
              <option key={option.intent} value={option.intent}>
                {option.label}
              </option>
            ))}
          </select>
        ),
      });
      set(name, {
        input: { form: FORM_ID, name: "name", label: "Name", autoComplete: "name", required: true },
      });
      set(email, {
        input: {
          form: FORM_ID,
          name: "replyEmail",
          type: "email",
          label: "Email",
          autoComplete: "email",
          required: true,
        },
      });
      set(idea, {
        input: {
          form: FORM_ID,
          name: "message",
          label: "Your idea",
          multiline: true,
          required: true,
        },
      });
      set(link, {
        input: {
          form: FORM_ID,
          name: "link",
          type: "url",
          label: "Public viewing link",
          autoComplete: "url",
        },
      });
    }
    // The form's Actions row: the parent of the frame's "Send enquiry" button (the header has its own Actions).
    const send = tree
      .find(tree.root, "Button")
      .find((node) => tree.textIn(node)?.text === "Send enquiry");
    const actions = send?.parent ? tree.byId.get(send.parent) : undefined;
    // The frame's desktop Actions row is only as wide as its button; the consent line (not drawn in
    // the frame) uses the empty card space beside it instead of being clipped. Same width as .enquireActions.
    set(actions, {
      grow: true,
      widen: 560,
      element: (
        <div className="enquireActions">
          <label className="enquireConsent">
            <input
              type="checkbox"
              form={FORM_ID}
              name="consentConfirmed"
              value="yes"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              required
            />
            <span>{route.consent}</span>
          </label>
          <button
            type="submit"
            form={FORM_ID}
            className="enquireSend"
            disabled={busy || !available}
          >
            {busy ? "Sending…" : "Send enquiry"}
          </button>
        </div>
      ),
    });
    bindFooter(tree, set);
  });

  const status = reference
    ? `Enquiry saved. Keep your reference: ${reference}`
    : message ||
      (availability === null
        ? ""
        : available
          ? ""
          : `Enquiries for ${route.label} are unavailable right now. Please try again later.`);
  return (
    <>
      <form id={FORM_ID} onSubmit={submit} hidden>
        <input name="website" tabIndex={-1} autoComplete="off" />
      </form>
      {verification && <TurnstileField action="enquire" widget={verification.widget} />}
      {status ? (
        <div className="figmaExactStatus" role={reference ? "status" : "alert"}>
          {status}
        </div>
      ) : null}
      <FigmaLayoutView layouts={layouts} bindings={bindings} />
    </>
  );
}

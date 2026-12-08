"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  loadStripe,
  type Stripe,
  type StripeCheckoutPaymentElementOptions,
} from "@stripe/stripe-js";

export type Order = {
  id: string;
  name: string;
  amount: number;
  subtotal: number;
  tax: number;
  currency: string;
};
type Checkout = {
  email: string;
  publishableKey: string;
  clientSecret: string;
  sessionId: string;
  adaptivePricingAllowed?: boolean;
  order: Order;
};
type Confirmation = {
  order: Order;
  course: { id: string; title: string; slug: string };
  enrolled: boolean;
};
export const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount / 100);
async function post<T>(body: object, requestKey?: string) {
  const response = await fetch("/api/academy/payment", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(requestKey ? { "idempotency-key": requestKey } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const result = (await response.json()) as T & { message?: string };
  if (!response.ok) throw new Error(result.message || "Checkout unavailable");
  return result;
}

type CheckoutSdk = {
  createPaymentElement: (options: StripeCheckoutPaymentElementOptions) => {
    mount: (el: HTMLElement) => void;
    destroy: () => void;
    on: (event: string, fn: () => void) => void;
  };
  createCurrencySelectorElement?: () => { mount: (el: HTMLElement) => void; destroy: () => void };
  loadActions: () => Promise<{
    type: string;
    actions?: {
      confirm: (opts?: {
        redirect?: string;
        returnUrl?: string;
      }) => Promise<{ error?: { message?: string } }>;
    };
    error?: { message?: string };
  }>;
};

export function EmbeddedPayment({
  courseId,
  onOrder,
}: {
  courseId: string;
  onOrder: (order: Order) => void;
}) {
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [ready, setReady] = useState(false);
  const [returnedId, setReturnedId] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const mount = useRef<HTMLDivElement>(null);
  const currencyMount = useRef<HTMLDivElement>(null);
  const stripe = useRef<Stripe | null>(null);
  const checkoutSdk = useRef<CheckoutSdk | null>(null);
  const destroyers = useRef<Array<() => void>>([]);
  const key = useRef("");
  useEffect(() => {
    if (!checkout) return;
    let closed = false;
    void loadStripe(checkout.publishableKey, { developerTools: { assistant: { enabled: false } } })
      .then((client) => {
        if (closed || !mount.current) return;
        if (!client) throw new Error("Payment form unavailable");
        stripe.current = client;
        const tokens = getComputedStyle(mount.current);
        const init = (
          client as Stripe & { initCheckoutElementsSdk?: (opts: object) => CheckoutSdk }
        ).initCheckoutElementsSdk;
        if (typeof init !== "function") {
          setError("Payment form unavailable");
          return;
        }
        const sdk = init.call(client, {
          clientSecret: checkout.clientSecret,
          adaptivePricing: { allowed: Boolean(checkout.adaptivePricingAllowed) },
          elementsOptions: {
            appearance: {
              theme: "night",
              variables: {
                spacingUnit: "3px",
                colorPrimary: tokens.getPropertyValue("--color-tv-lime").trim(),
                colorBackground: tokens.getPropertyValue("--color-tv-raised").trim(),
                colorText: "#ffffff",
                fontFamily: "Plus Jakarta Sans, sans-serif",
                borderRadius: "0px",
              },
            },
            fonts: [
              {
                family: "Plus Jakarta Sans",
                src: `url(${window.location.origin}/fonts/PlusJakartaSans-Variable.ttf)`,
                weight: "200 800",
              },
            ],
          },
        });
        checkoutSdk.current = sdk;
        if (
          checkout.adaptivePricingAllowed &&
          currencyMount.current &&
          typeof sdk.createCurrencySelectorElement === "function"
        ) {
          const selector = sdk.createCurrencySelectorElement();
          selector.mount(currencyMount.current);
          destroyers.current.push(() => selector.destroy());
        }
        const payment = sdk.createPaymentElement({
          layout: "tabs",
          paymentMethodOrder: ["card"],
          wallets: { link: "never" },
        });
        payment.on("ready", () => setReady(true));
        payment.on("loaderror", () => {
          if (closed) return;
          setReady(false);
          setError("Payment form unavailable");
        });
        payment.mount(mount.current);
        destroyers.current.push(() => payment.destroy());
      })
      .catch(() => {
        if (!closed) setError("Payment form unavailable");
      });
    return () => {
      closed = true;
      for (const destroy of destroyers.current.splice(0)) destroy();
      stripe.current = null;
      checkoutSdk.current = null;
    };
  }, [checkout]);
  useEffect(() => {
    const url = new URL(window.location.href);
    const sessionId = url.searchParams.get("session_id");
    const intentId = url.searchParams.get("payment_intent");
    const id = sessionId || intentId;
    let active = true;
    // Defer initialization until this mount survives React's effect cleanup.
    queueMicrotask(async () => {
      if (!active) return;
      setWorking(true);
      setError("");
      try {
        if (id) {
          setReturnedId(id);
          for (const name of [
            "session_id",
            "payment_intent",
            "payment_intent_client_secret",
            "redirect_status",
          ])
            url.searchParams.delete(name);
          window.history.replaceState(null, "", url);
          const result = await post<Confirmation>({
            sessionId: sessionId || undefined,
            paymentIntentId: intentId || undefined,
          });
          if (active) {
            setConfirmation(result);
            onOrder(result.order);
          }
        } else {
          key.current ||= crypto.randomUUID();
          const session = await post<Checkout>({ courseId }, key.current);
          if (active) {
            setCheckout(session);
            onOrder(session.order);
          }
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Payment unavailable");
      } finally {
        if (active) setWorking(false);
      }
    });
    return () => {
      active = false;
    };
  }, [attempt, courseId, onOrder]);
  const retry = () => {
    setCheckout(null);
    setReady(false);
    setError("");
    setAttempt((value) => value + 1);
  };
  const pay = async () => {
    if (!checkoutSdk.current || !checkout) return;
    setWorking(true);
    setError("");
    try {
      const loaded = await checkoutSdk.current.loadActions();
      if (loaded.type !== "success" || !loaded.actions)
        throw new Error(loaded.error?.message || "Payment unavailable");
      const payment = await loaded.actions.confirm({ redirect: "if_required" });
      if (payment.error) throw new Error(payment.error.message || "Payment failed");
      setSubmitted(true);
      const result = await post<Confirmation>({ sessionId: checkout.sessionId });
      setConfirmation(result);
      onOrder(result.order);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Payment unavailable");
    } finally {
      setWorking(false);
    }
  };
  const recover = async () => {
    const id = returnedId || checkout?.sessionId;
    if (!id) return;
    setWorking(true);
    setError("");
    try {
      const result = await post<Confirmation>(
        id.startsWith("cs_") ? { sessionId: id } : { paymentIntentId: id },
      );
      setConfirmation(result);
      onOrder(result.order);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Payment unavailable");
    } finally {
      setWorking(false);
    }
  };
  if (confirmation?.enrolled)
    return (
      <section className="tv-panel grid gap-4" aria-live="polite">
        <h2 className="tv-h2">Payment confirmed</h2>
        <p className="text-sm text-tv-muted">{confirmation.order.name}</p>
        <strong className="text-2xl text-white">
          {money(confirmation.order.amount, confirmation.order.currency)}
        </strong>
        <div className="tv-actions">
          <Link
            className="tv-btn-lime"
            href={`/academy/learn/${encodeURIComponent(confirmation.course.id)}`}
          >
            Start course
          </Link>
          <Link className="tv-btn-ghost" href="/academy/library">
            My learning
          </Link>
        </div>
      </section>
    );
  return (
    <section className="tv-panel grid gap-5" aria-labelledby="payment-title">
      <h2 id="payment-title" className="tv-eyebrow">
        Payment
      </h2>
      {checkout && (
        <label className="tv-field">
          Email
          <input className="tv-input" type="email" readOnly value={checkout.email} />
        </label>
      )}
      <div ref={currencyMount} />
      <div ref={mount} />
      {returnedId || submitted ? null : error && !ready ? (
        <button className="tv-btn-ghost" disabled={working} onClick={retry}>
          Retry payment form
        </button>
      ) : checkout ? (
        <button className="tv-btn-lime" disabled={!ready || working} onClick={() => void pay()}>
          Pay {money(checkout.order.amount, checkout.order.currency)}
        </button>
      ) : (
        <p className="tv-status" role="status">
          Loading payment form…
        </p>
      )}
      {(returnedId || submitted) && (
        <button className="tv-btn-ghost" disabled={working} onClick={() => void recover()}>
          Check payment
        </button>
      )}
      {error && (
        <p className="tv-status" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

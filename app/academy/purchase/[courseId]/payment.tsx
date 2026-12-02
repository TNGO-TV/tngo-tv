"use client";
import Link from "next/link";
import "../../_ui/tiles.css";
import { useEffect, useRef, useState } from "react";
import { loadStripe, type Stripe } from "@stripe/stripe-js";

export type Order = {
  id: string;
  name: string;
  amount: number;
  subtotal: number;
  tax: number;
  currency: string;
};
type Checkout = {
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
  createPaymentElement: () => {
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
  const mount = useRef<HTMLDivElement>(null);
  const currencyMount = useRef<HTMLDivElement>(null);
  const stripe = useRef<Stripe | null>(null);
  const checkoutSdk = useRef<CheckoutSdk | null>(null);
  const destroyers = useRef<Array<() => void>>([]);
  const key = useRef("");
  useEffect(() => {
    if (!checkout) return;
    let closed = false;
    void loadStripe(checkout.publishableKey)
      .then((client) => {
        if (closed || !client || !mount.current) return;
        stripe.current = client;
        const tokens = getComputedStyle(mount.current.closest(".acLight") || mount.current);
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
              theme: "stripe",
              variables: {
                colorPrimary: tokens.getPropertyValue("--accent").trim(),
                colorBackground: tokens.getPropertyValue("--paper").trim(),
                colorText: tokens.getPropertyValue("--ink").trim(),
                fontFamily: "Plus Jakarta Sans, sans-serif",
                borderRadius: "8px",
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
        const payment = sdk.createPaymentElement();
        payment.on("ready", () => setReady(true));
        payment.on("loaderror", () => setError("Payment form unavailable"));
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
    if (!id) return;
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setReturnedId(id);
        setWorking(true);
      }
    });
    for (const name of [
      "session_id",
      "payment_intent",
      "payment_intent_client_secret",
      "redirect_status",
    ])
      url.searchParams.delete(name);
    window.history.replaceState(null, "", url);
    void post<Confirmation>({
      sessionId: sessionId || undefined,
      paymentIntentId: intentId || undefined,
    })
      .then((result) => {
        if (active) {
          setConfirmation(result);
          onOrder(result.order);
        }
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Payment unavailable");
      })
      .finally(() => {
        if (active) setWorking(false);
      });
    return () => {
      active = false;
    };
  }, [onOrder]);
  const begin = async () => {
    setWorking(true);
    setError("");
    key.current ||= crypto.randomUUID();
    try {
      const session = await post<Checkout>({ courseId }, key.current);
      setCheckout(session);
      onOrder(session.order);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Checkout unavailable");
    } finally {
      setWorking(false);
    }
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
      <section className="acCheckoutPanel" aria-live="polite">
        <h2>Payment confirmed</h2>
        <p>{confirmation.order.name}</p>
        <strong>{money(confirmation.order.amount, confirmation.order.currency)}</strong>
        <Link
          className="taBtn"
          href={`/academy/learn/${encodeURIComponent(confirmation.course.id)}`}
        >
          Start course
        </Link>
        <Link className="taMore" href="/academy/library">
          My learning
        </Link>
      </section>
    );
  return (
    <section className="acCheckoutPanel">
      <h2>Stripe</h2>
      <div ref={currencyMount} />
      <div ref={mount} />
      {returnedId ? null : !checkout ? (
        <button className="taBtn" disabled={working} onClick={() => void begin()}>
          Continue to payment
        </button>
      ) : (
        <button className="taBtn" disabled={!ready || working} onClick={() => void pay()}>
          Pay {money(checkout.order.amount, checkout.order.currency)}
        </button>
      )}
      {(returnedId || checkout) && (
        <button className="taBtn isGhost" disabled={working} onClick={() => void recover()}>
          Check payment
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

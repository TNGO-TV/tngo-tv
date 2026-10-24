"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { loadStripe, type Stripe, type StripeElements } from "@stripe/stripe-js";

type Order = { id: number; name: string; amount: number; subtotal: number; tax: number; currency: string };
type Checkout = { publishableKey: string; clientSecret: string; paymentIntentId: string; order: Order };
type Confirmation = { order: Order; course: { id: string; title: string; slug: string }; enrolled: boolean };
const money = (amount: number, currency: string) => new Intl.NumberFormat("en", { style: "currency", currency }).format(amount / 100);
async function post<T>(body: object, requestKey?: string) {
  const response = await fetch("/api/academy/payment", { method: "POST", headers: { "content-type": "application/json", ...(requestKey ? { "idempotency-key": requestKey } : {}) }, body: JSON.stringify(body), cache: "no-store" });
  const result = await response.json() as T & { message?: string };
  if (!response.ok) throw new Error(result.message || "Checkout unavailable");
  return result;
}
export function EmbeddedPayment({ courseId }: { courseId: string }) {
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [ready, setReady] = useState(false);
  const [returnedIntent, setReturnedIntent] = useState("");
  const mount = useRef<HTMLDivElement>(null);
  const stripe = useRef<Stripe | null>(null);
  const elements = useRef<StripeElements | null>(null);
  const key = useRef("");
  useEffect(() => {
    if (!checkout) return;
    let closed = false;
    let destroy: (() => void) | undefined;
    void loadStripe(checkout.publishableKey).then((client) => {
      if (closed || !client || !mount.current) return;
      stripe.current = client;
      const tokens = getComputedStyle(mount.current.closest(".acLight") || mount.current);
      elements.current = client.elements({ clientSecret: checkout.clientSecret, appearance: { theme: "stripe", variables: { colorPrimary: tokens.getPropertyValue("--accent").trim(), colorBackground: tokens.getPropertyValue("--paper").trim(), colorText: tokens.getPropertyValue("--ink").trim(), fontFamily: "Plus Jakarta Sans, sans-serif", borderRadius: "8px" } }, fonts: [{ family: "Plus Jakarta Sans", src: `url(${window.location.origin}/fonts/PlusJakartaSans-Variable.ttf)`, weight: "200 800" }] });
      const payment = elements.current.create("payment");
      payment.on("ready", () => setReady(true));
      payment.on("loaderror", () => setError("Payment form unavailable"));
      payment.mount(mount.current);
      destroy = () => payment.destroy();
    }).catch(() => { if (!closed) setError("Payment form unavailable"); });
    return () => { closed = true; destroy?.(); stripe.current = null; elements.current = null; };
  }, [checkout]);
  useEffect(() => {
    const url = new URL(window.location.href);
    const intentId = url.searchParams.get("payment_intent");
    if (!intentId) return;
    let active = true;
    queueMicrotask(() => { if (active) { setReturnedIntent(intentId); setWorking(true); } });
    for (const name of ["payment_intent", "payment_intent_client_secret", "redirect_status"]) url.searchParams.delete(name);
    window.history.replaceState(null, "", url);
    void post<Confirmation>({ paymentIntentId: intentId }).then((result) => { if (active) setConfirmation(result); }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Payment unavailable"); }).finally(() => { if (active) setWorking(false); });
    return () => { active = false; };
  }, []);
  const begin = async () => {
    setWorking(true); setError("");
    key.current ||= crypto.randomUUID();
    try { setCheckout(await post<Checkout>({ courseId }, key.current)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Checkout unavailable"); }
    finally { setWorking(false); }
  };
  const pay = async () => {
    if (!stripe.current || !elements.current || !checkout) return;
    setWorking(true); setError("");
    try {
      const result = await stripe.current.confirmPayment({ elements: elements.current, redirect: "if_required", confirmParams: { return_url: `${window.location.origin}/academy/purchase/${encodeURIComponent(courseId)}` } });
      if (result.error) throw new Error(result.error.message || "Payment failed");
      if (!result.paymentIntent || result.paymentIntent.status !== "succeeded") throw new Error("Payment pending");
      setConfirmation(await post<Confirmation>({ paymentIntentId: result.paymentIntent.id }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Payment unavailable"); }
    finally { setWorking(false); }
  };
  const recover = async () => {
    const intentId = returnedIntent || checkout?.paymentIntentId;
    if (!intentId) return;
    setWorking(true); setError("");
    try { setConfirmation(await post<Confirmation>({ paymentIntentId: intentId })); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Payment unavailable"); }
    finally { setWorking(false); }
  };
  if (confirmation?.enrolled) return <section className="acCheckoutPanel" aria-live="polite"><h2>Payment confirmed</h2><p>{confirmation.order.name}</p><strong>{money(confirmation.order.amount, confirmation.order.currency)}</strong><Link className="taBtn" href={`/academy/learn/${encodeURIComponent(confirmation.course.id)}`}>Start course</Link><Link className="taMore" href="/academy/library">My learning</Link></section>;
  return <section className="acCheckoutPanel"><h2>Payment</h2>{checkout && <dl className="acOrderTotals"><div><dt>Subtotal</dt><dd>{money(checkout.order.subtotal, checkout.order.currency)}</dd></div><div><dt>Tax</dt><dd>{money(checkout.order.tax, checkout.order.currency)}</dd></div><div><dt>Total</dt><dd>{money(checkout.order.amount, checkout.order.currency)}</dd></div></dl>}<div ref={mount} />
    {returnedIntent ? null : !checkout ? <button className="taBtn" disabled={working} onClick={() => void begin()}>Continue to payment</button> : <button className="taBtn" disabled={!ready || working} onClick={() => void pay()}>Pay {money(checkout.order.amount, checkout.order.currency)}</button>}
    {(returnedIntent || checkout) && <button className="taBtn isGhost" disabled={working} onClick={() => void recover()}>Check payment</button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

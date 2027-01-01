"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import MembershipPanel from "./membership-panel";
import { useAuth } from "../trigger-session";
import { useCustomerSessionEnabled } from "../account-panel";
import type { CreatorSubscriptionBilling } from "../../../lib/server/creator-subscriptions";
const money = (amount: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount / 100);
const date = (seconds: number | null) =>
  seconds
    ? new Date(seconds * 1000).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "Awaiting confirmation";
const labels: Record<string, string> = {
  creating: "Checkout confirmation pending",
  checkout_open: "Checkout open",
  checkout_expired: "Checkout expired",
  incomplete: "Payment incomplete",
  active: "Active",
  past_due: "Payment overdue",
  unpaid: "Unpaid",
  canceled: "Canceled",
  incomplete_expired: "Payment window expired",
  paused: "Paused",
  payment_pending: "Payment confirmation pending",
  payment_disputed: "Payment under review",
  payment_refunded: "Payment refunded",
  period_ended: "Billing period ended",
  period_not_started: "Billing period has not started",
  paid: "Paid",
  draft: "Draft",
  open: "Awaiting payment",
  void: "Voided",
  uncollectible: "Uncollectible",
  partially_refunded: "Partially refunded",
  refunded: "Refunded",
  disputed: "Under review",
};
export default function CreatorSubscriptionPanel() {
  const enabled = useCustomerSessionEnabled();
  return enabled ? <SignedInSubscriptionPanel /> : <AccountSubscriptions />;
}
function SignedInSubscriptionPanel() {
  const { isLoaded, isSignedIn, userId, sessionId } = useAuth();
  if (!isLoaded) return <p role="status">Checking your subscription account…</p>;
  if (!isSignedIn || !userId || !sessionId) return <p>Sign in to view your subscription.</p>;
  return <AccountSubscriptions key={JSON.stringify([userId, sessionId])} />;
}
function AccountSubscriptions() {
  return (
    <>
      <MembershipPanel />
      <CreatorSubscriptionWorkspace />
    </>
  );
}
export function CreatorSubscriptionWorkspace() {
  const [data, setData] = useState<CreatorSubscriptionBilling | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [consent, setConsent] = useState(false);
  const active = useRef<AbortController | null>(null);
  const mutation = useRef<AbortController | null>(null);
  const retry = useRef<string | null>(null);
  const load = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setData(null);
    try {
      const response = await fetch("/api/account/subscription", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const value = (await response.json()) as CreatorSubscriptionBilling;
      if (active.current === controller && !controller.signal.aborted) setData(value);
    } catch {
      if (active.current === controller)
        setError("Your subscription could not be loaded. Refresh to try again.");
    } finally {
      clearTimeout(timer);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => {
      active.current?.abort();
      active.current = null;
      mutation.current?.abort();
      mutation.current = null;
    };
  }, [load]);
  async function act(action: "start" | "refresh" | "cancel", id?: string) {
    if (!data || mutation.current) return;
    const resuming = data.subscriptions.some((s) => s.checkoutAvailable);
    if (action === "start" && !resuming && !consent) return;
    const controller = new AbortController();
    mutation.current = controller;
    const timer = setTimeout(() => controller.abort(), 30000);
    setBusy(true);
    setError("");
    setNotice("");
    retry.current ??= crypto.randomUUID();
    const payload =
      action === "start"
        ? { action, acceptedTerms: data.planId, requestId: retry.current }
        : { action, subscriptionId: id };
    try {
      const response = await fetch("/api/account/subscription", {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error();
      const result = (await response.json()) as { checkoutUrl?: string | null };
      if (mutation.current !== controller) return;
      if (action === "start" && result.checkoutUrl) {
        const url = new URL(result.checkoutUrl);
        if (url.origin !== "https://checkout.stripe.com" || url.username || url.password)
          throw new Error();
        window.location.assign(url.toString());
        return;
      }
      setNotice(
        action === "cancel"
          ? "Cancellation is confirmed. Your billing status is shown below."
          : "Billing status refreshed.",
      );
      await load();
    } catch {
      if (mutation.current === controller) {
        setError(
          action === "cancel"
            ? "Cancellation could not yet be confirmed. The saved request can be retried safely."
            : "The update could not be confirmed. Refresh before trying again.",
        );
        await load();
      }
    } finally {
      clearTimeout(timer);
      if (mutation.current === controller) {
        mutation.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <section className="creatorBilling" aria-labelledby="creator-billing-heading">
      <div className="creatorBillingHeading">
        <h2 id="creator-billing-heading">Creator subscription</h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setError("");
            setNotice("");
            void load();
          }}
        >
          Refresh billing
        </button>
      </div>
      {error && (
        <p role="alert" className="billingNotice">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="billingNotice">
          {notice}
        </p>
      )}
      {!data && !error && <p role="status">Loading your subscription…</p>}
      {data && (
        <>
          <p>
            <strong>{money(data.priceMinor)} USD / month</strong>
          </p>
          <p>
            Instructor accounts have no monthly fee. Data charges apply per booking, and their rates
            have not been set yet.
          </p>
          {!data.checkoutConfigured && (
            <p className="billingNotice">
              You cannot start a Creator subscription online yet. Any subscription you already have
              is shown below.
            </p>
          )}
          {!data.subscriptions.length && (
            <p>No Creator subscription is recorded for this account.</p>
          )}
          {data.canStart && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void act("start");
              }}
            >
              <label className="creatorBillingConsent">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                  required
                />
                <span>
                  I agree to the Creator plan at {money(data.priceMinor)} USD per month, renewing
                  until canceled.
                </span>
              </label>
              <button type="submit" disabled={busy || !consent}>
                {busy ? "Opening…" : "Start subscription"}
              </button>
            </form>
          )}
          {data.subscriptions.map((sub) => (
            <article className="creatorBillingRecord" key={sub.id}>
              <header>
                <h3>{labels[sub.status] ?? "Status unavailable"}</h3>
                <span>{money(sub.priceMinor)} USD / month</span>
              </header>
              {sub.periodEnd && (
                <p>
                  Billing period: {date(sub.periodStart)} – {date(sub.periodEnd)}.
                </p>
              )}
              {sub.cancelAtPeriodEnd && sub.status !== "canceled" && (
                <p className="billingNotice">
                  Cancellation scheduled for {date(sub.periodEnd)}. This plan will not renew after
                  that period.
                </p>
              )}
              {sub.cancellation === "pending" && (
                <p className="billingNotice">
                  We have your cancellation request and are waiting for the payment service to
                  confirm it.
                </p>
              )}
              <div className="creatorBillingActions">
                {sub.checkoutAvailable && data.eligible && data.checkoutConfigured && (
                  <button type="button" disabled={busy} onClick={() => void act("start")}>
                    Resume checkout
                  </button>
                )}
                {sub.providerStatus !== "creating" && (
                  <button type="button" disabled={busy} onClick={() => void act("refresh", sub.id)}>
                    Refresh payment status
                  </button>
                )}
                {["active", "past_due", "unpaid", "incomplete", "paused"].includes(
                  sub.providerStatus,
                ) &&
                  !sub.cancelAtPeriodEnd && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act("cancel", sub.id)}
                    >
                      {sub.cancellation === "pending"
                        ? "Retry cancellation"
                        : "Cancel at period end"}
                    </button>
                  )}
              </div>
              <h4>Subscription invoices</h4>
              {!sub.invoices.length ? (
                <p>No verified subscription invoices are available yet.</p>
              ) : (
                <ul>
                  {sub.invoices.map((invoice) => (
                    <li key={invoice.id}>
                      <div>
                        <strong>{labels[invoice.status] ?? "Status unavailable"}</strong>
                        <span>
                          {date(invoice.periodStart)} – {date(invoice.periodEnd)}
                        </span>
                      </div>
                      <div>
                        <strong>{money(invoice.totalMinor)} USD</strong>
                        <span>
                          Paid: {money(invoice.paidMinor)}
                          {invoice.refundedMinor > 0
                            ? ` · Refunded: ${money(invoice.refundedMinor)}`
                            : ""}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
          {data.hasMore && <p>Showing your latest ten subscription records.</p>}
          <p>
            These are your confirmed subscription records. Invoices appear with each subscription
            once payment is confirmed. Account balances are not shown here.
          </p>
        </>
      )}
    </section>
  );
}

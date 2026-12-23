"use client";
import { useState, useSyncExternalStore } from "react";
import {
  INVITATION_REQUIRED_MESSAGE,
  MEMBERSHIP_PLANS,
  type MembershipInterval,
} from "../../lib/domain/membership-plans";

const PLAN_COPY: Record<
  MembershipInterval,
  { name: string; price: string; per: string; note: string }
> = {
  month: {
    name: "Monthly",
    price: "$4.99",
    per: "a month",
    note: "Billed monthly. Cancel at the end of any month.",
  },
  year: {
    name: "Annual",
    price: "$49.99",
    per: "a year",
    note: "Paid upfront for the year. Saves $9.89 against monthly.",
  },
};

const unchanging = () => () => {};

/** The two membership plans. Choosing one opens Stripe checkout, which returns here. */
export function PlanChoice({ returnTo = "/welcome" }: { returnTo?: string } = {}) {
  const [busy, setBusy] = useState<MembershipInterval | null>(null),
    [message, setMessage] = useState("");
  // Until the page's scripts have started, a press would be lost without a word.
  const ready = useSyncExternalStore(
    unchanging,
    () => true,
    () => false,
  );
  async function choose(plan: MembershipInterval) {
    if (busy) return;
    setBusy(plan);
    setMessage("");
    try {
      const response = await fetch("/api/account/subscription/membership", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan, returnTo }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        url?: unknown;
        message?: unknown;
        code?: unknown;
      };
      if (response.ok && typeof result.url === "string") {
        const url = new URL(result.url);
        if (url.origin !== "https://checkout.stripe.com") throw Error();
        window.location.assign(url.href);
        return;
      }
      if (result.code === "MEMBERSHIP_ALREADY_EXISTS") {
        window.location.reload();
        return;
      }
      setMessage(
        result.message === INVITATION_REQUIRED_MESSAGE ||
          result.message === "Membership opens soon."
          ? result.message
          : "Checkout couldn't open. Try again in a moment.",
      );
    } catch {
      setMessage("Checkout couldn't open. Try again in a moment.");
    } finally {
      setBusy(null);
    }
  }
  return (
    <>
      <div className="wl-plans">
        {(Object.keys(MEMBERSHIP_PLANS) as MembershipInterval[]).map((plan) => {
          const copy = PLAN_COPY[plan];
          return (
            <article key={plan} className="wl-plan" data-plan={plan}>
              <header>
                <h4>{copy.name}</h4>
                {plan === "year" && <span className="wl-badge">Best value</span>}
              </header>
              <p className="wl-price">
                <strong>{copy.price}</strong> <span>{copy.per}</span>
              </p>
              <p className="wl-planNote">{copy.note}</p>
              <button
                type="button"
                className={plan === "year" ? "wl-btn" : "wl-btn wl-btnGhost"}
                disabled={!ready || busy !== null}
                onClick={() => void choose(plan)}
              >
                {busy === plan ? "Opening checkout…" : `Choose ${copy.name.toLowerCase()}`}
              </button>
            </article>
          );
        })}
      </div>
      {message && (
        <p className="wl-alert" role="alert">
          {message}
        </p>
      )}
      <p className="wl-fine">Secure payment by Stripe. Prices in US dollars.</p>
    </>
  );
}

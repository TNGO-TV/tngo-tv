"use client";
import { useState } from "react";
import {
  INVITATION_REQUIRED_MESSAGE,
  MEMBERSHIP_INTERVALS,
  MEMBERSHIP_PLANS,
  type MembershipInterval,
} from "../../lib/domain/membership-plans";

export function CheckoutButton({ destination, resume }: { destination: string; resume: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function start(plan: MembershipInterval) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        "/sign-up/checkout?" + new URLSearchParams({ return_to: destination, plan }),
        { method: "POST" },
      );
      if (response.status === 401) {
        window.location.assign(resume);
        return;
      }
      const result = (await response.json()) as { url?: unknown; message?: unknown };
      if (response.ok && typeof result.url === "string") window.location.assign(result.url);
      else
        setMessage(
          result.message === "Membership opens soon." ||
            result.message === INVITATION_REQUIRED_MESSAGE
            ? result.message
            : "Something went wrong on our side. Try again in a moment.",
        );
    } catch {
      setMessage("Something went wrong on our side. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {MEMBERSHIP_INTERVALS.map((plan) => (
        <button
          key={plan}
          className="invitationButton"
          type="button"
          onClick={() => start(plan)}
          disabled={busy}
        >
          {MEMBERSHIP_PLANS[plan].label}
        </button>
      ))}
      {message && <p role="alert">{message}</p>}
    </>
  );
}

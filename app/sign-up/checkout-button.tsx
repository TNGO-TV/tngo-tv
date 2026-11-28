"use client";
import { useState } from "react";

export function CheckoutButton({ destination, resume }: { destination: string; resume: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function start() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        "/sign-up/checkout?" + new URLSearchParams({ return_to: destination }),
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
          result.message === "Membership opens soon."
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
      <button className="invitationButton" type="button" onClick={start} disabled={busy}>
        Checkout
      </button>
      {message && <p role="alert">{message}</p>}
    </>
  );
}

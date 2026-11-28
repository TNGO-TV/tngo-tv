"use client";
import { useEffect, useState } from "react";
export function InviteClient() {
  const [error, setError] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1)),
      token = params.get("invite");
    window.history.replaceState(null, "", "/invite");
    const controller = new AbortController();
    if (!token) {
      const frame = requestAnimationFrame(() => setError("This invitation is unavailable."));
      return () => cancelAnimationFrame(frame);
    }
    void fetch("/api/invitations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = (await response.json()) as {
          message?: string;
          next: string;
          sent?: boolean;
          acceptanceLink?: string;
        };
        if (!response.ok) throw Error(result.message ?? "This invitation is unavailable.");
        if (!["/invite/accept", "/sign-up?return_to=%2Finvite%2Faccept"].includes(result.next))
          throw Error("This invitation is unavailable.");
        window.location.replace(result.next);
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setError(reason instanceof Error ? reason.message : "Please try again.");
      });
    return () => controller.abort();
  }, []);
  return error ? <p role="alert">{error}</p> : <p role="status">Opening invitation…</p>;
}

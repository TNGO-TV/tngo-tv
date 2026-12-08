"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AccessCard } from "../access-kit/access-shell";

/** Opens the emailed invitation link: the token travels in the URL fragment, never to logs. */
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
  if (error)
    return (
      <AccessCard
        heading="This link can't be used"
        intro={
          <p>
            Invitation links work once and expire after 14 days. If you already accepted yours, sign
            in. Otherwise ask the person who invited you to send a new one.
          </p>
        }
      >
        <p className="ax-alert" role="alert">
          {error}
        </p>
        <div className="ax-actions ax-actionsTop">
          <a className="ax-btn" href="/sign-in?return_to=%2Fwelcome">
            Sign in
          </a>
          <Link prefetch={false} className="ax-btn ax-btnGhost" href="/">
            Explore TNGO TV
          </Link>
        </div>
      </AccessCard>
    );
  return (
    <AccessCard heading="Opening your invitation" intro={<p>Checking your link. One moment.</p>}>
      <div className="ax-working" role="status">
        <div className="ax-progress" />
      </div>
    </AccessCard>
  );
}

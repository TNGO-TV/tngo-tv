"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { PageHead } from "../ui/page-head";

const storageKey = "tngo:brand-access:invitation";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
type AcceptedMembership = {
  channelName: string;
  channelSlug: string;
  role: "brand_admin" | "brand_editor" | "brand_viewer";
};
const roleLabels = {
  brand_admin: "Channel administrator",
  brand_editor: "Channel editor",
  brand_viewer: "Channel viewer",
} as const;

/** Channel invitations (/brand-access, /channel-access): the invitation code (from the secure
 * link fragment or pasted), Accept invitation, Sign in, and the channel access it grants. */
export function ChannelAccess({ returnTo }: { returnTo: string }) {
  const [token, setToken] = useState("");
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [membership, setMembership] = useState<AcceptedMembership | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const fragmentToken = fragment.get("invite")?.trim() ?? "";
      if (fragmentToken) {
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}`,
        );
        if (tokenPattern.test(fragmentToken)) sessionStorage.setItem(storageKey, fragmentToken);
      }
      const stored = sessionStorage.getItem(storageKey)?.trim() ?? "";
      if (tokenPattern.test(stored)) setToken(stored);
      else sessionStorage.removeItem(storageKey);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A pasted code wins; otherwise the code saved from the secure link fragment (never rendered).
    const value = String(new FormData(event.currentTarget).get("token") ?? "").trim() || token;
    if (!tokenPattern.test(value)) {
      setMessage("Enter the full invitation code.");
      return;
    }
    setWorking(true);
    setMessage("");
    try {
      const response = await fetch("/api/brand-studio/invitations/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: value }),
      });
      const payload = (await response.json()) as {
        message?: string;
        error?: string;
        membership?: AcceptedMembership;
      };
      if (!response.ok || !payload.membership) {
        if (new Set([404, 409, 410]).has(response.status)) {
          sessionStorage.removeItem(storageKey);
          setToken("");
        }
        throw new Error(
          response.status === 401
            ? "Sign in to accept this invitation."
            : payload.error === "INVITATION_EMAIL_MISMATCH"
              ? "Sign in with the invited email address."
              : (payload.message ?? "The invitation could not be accepted."),
        );
      }
      sessionStorage.removeItem(storageKey);
      setToken("");
      setMembership(payload.membership);
    } catch (reason) {
      setMessage(
        reason instanceof Error ? reason.message : "The invitation could not be accepted.",
      );
    } finally {
      setWorking(false);
    }
  }

  return (
    <main id="main-content" className="tv-surface">
      <PageHead
        narrow
        eyebrow="TNGO TV"
        title="Your official channel starts here."
        lede="Accept the invitation your channel sent you. Sign in with the invited email address first."
      />
      <section className="tv-section">
        <div className="tv-container tv-container--narrow grid gap-6">
          {membership ? (
            <div className="tv-panel" role="status">
              <h2 className="mb-2 text-xl font-bold">Channel access</h2>
              <p className="mb-4">
                {membership.channelName} · {roleLabels[membership.role]}
              </p>
              <Link
                className="tv-btn-lime"
                href={`/channel-studio?channel=${encodeURIComponent(membership.channelSlug)}`}
              >
                Open Channel Studio
              </Link>
            </div>
          ) : (
            <form className="tv-panel tv-form" onSubmit={accept}>
              <h2 className="text-xl font-bold">Channel invitation</h2>
              <label className="tv-field">
                Invitation code
                <input
                  className="tv-input"
                  name="token"
                  autoComplete="off"
                  placeholder={token ? "Saved from your invitation link" : undefined}
                />
              </label>
              <div className="tv-actions">
                <button type="submit" className="tv-btn-lime" disabled={working}>
                  Accept invitation
                </button>
                <Link
                  className="tv-btn-ghost"
                  href={`/sign-in?return_to=${encodeURIComponent(returnTo)}`}
                >
                  Sign in
                </Link>
              </div>
            </form>
          )}
          {message ? (
            <p className="tv-status" role="alert">
              {message}
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}

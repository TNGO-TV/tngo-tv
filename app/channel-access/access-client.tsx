"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AccessCard, AccessShell, type AccessPillar } from "../access-kit/access-shell";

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

/** What a channel's own team does in Channel Studio. */
const CHANNEL_WORK: ReadonlyArray<AccessPillar> = [
  {
    key: "publish",
    title: "Films, artwork and photo posts",
    text: "Upload them yourself. TNGO reviews each one before it goes live.",
    icon: (
      <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM10 9.5v5l4.5-2.5z" />
    ),
  },
  {
    key: "embed",
    title: "Your films on your own site",
    text: "Put the TNGO player on your product pages and see how often each film is played.",
    icon: <path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13" />,
  },
  {
    key: "team",
    title: "Your team",
    text: "Each person signs in with their own account, as an administrator, editor or viewer.",
    icon: (
      <path d="M9 11.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 18.5c.5-3 2.7-4.5 5.5-4.5s5 1.5 5.5 4.5M15.5 6a2.8 2.8 0 0 1 0 5.3M17.5 14.3c1.7.6 2.7 2 3 4.2" />
    ),
  },
];

/** Channel invitations (/channel-access): the invitation code (from the secure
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
              ? "Sign in with the account this invitation was made for."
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
    <AccessShell
      title="Run your channel on TNGO"
      lead="Accept your invitation to open Channel Studio."
      pillars={CHANNEL_WORK}
    >
      {membership ? (
        <AccessCard heading="Channel access">
          <p className="ax-cardIntro" role="status">
            {membership.channelName} · {roleLabels[membership.role]}
          </p>
          <Link
            className="ax-btn"
            href={`/channel-studio?channel=${encodeURIComponent(membership.channelSlug)}`}
          >
            Open Channel Studio
          </Link>
        </AccessCard>
      ) : (
        <AccessCard
          heading="Channel invitation"
          intro="Sign in first, with the TNGO account the invitation was made for."
        >
          <form className="ax-form" onSubmit={accept}>
            <label className="ax-field">
              <span>Invitation code</span>
              <input
                name="token"
                autoComplete="off"
                placeholder={token ? "Saved from your invitation link" : undefined}
              />
            </label>
            {message ? (
              <p className="ax-alert" role="alert">
                {message}
              </p>
            ) : null}
            <div className="ax-actions">
              <button type="submit" className="ax-btn" disabled={working}>
                Accept invitation
              </button>
              <Link
                className="ax-btn ax-btnGhost"
                href={`/sign-in?return_to=${encodeURIComponent(returnTo)}`}
              >
                Sign in
              </Link>
            </div>
          </form>
        </AccessCard>
      )}
    </AccessShell>
  );
}

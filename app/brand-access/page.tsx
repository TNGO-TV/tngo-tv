"use client";

import Link from "next/link";
import { SwitchAccountLink } from "../account/account-panel";
import { useEffect, useState } from "react";
import "./brand-access.css";

const storageKey = "tngo:brand-access:invitation";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

type Phase = "loading" | "ready" | "working" | "success" | "error";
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

export default function BrandInvitationAcceptancePage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [needsAccountSwitch, setNeedsAccountSwitch] = useState(false);
  const [membership, setMembership] = useState<AcceptedMembership | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const fragmentToken = fragment.get("invite")?.trim() ?? "";
      if (fragmentToken) {
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
        if (tokenPattern.test(fragmentToken)) sessionStorage.setItem(storageKey, fragmentToken);
      }
      const storedToken = sessionStorage.getItem(storageKey)?.trim() ?? "";
      if (!tokenPattern.test(storedToken)) {
        sessionStorage.removeItem(storageKey);
        setMessage("This invitation link is missing, incomplete or no longer available.");
        setPhase("error");
        return;
      }
      setToken(storedToken);
      setPhase("ready");
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  async function acceptInvitation() {
    if (!token || phase === "working") return;
    setPhase("working");
    setMessage("");
    setNeedsSignIn(false);
    setNeedsAccountSwitch(false);
    try {
      const response = await fetch("/api/brand-studio/invitations/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const payload = (await response.json()) as {
        message?: string;
        error?: string;
        membership?: AcceptedMembership;
      };
      if (!response.ok || !payload.membership) {
        if (response.status === 401) setNeedsSignIn(true);
        if (payload.error === "INVITATION_EMAIL_MISMATCH") setNeedsAccountSwitch(true);
        if (new Set([404, 409, 410]).has(response.status)) {
          sessionStorage.removeItem(storageKey);
          setToken("");
        }
        throw new Error(payload.message ?? "The invitation could not be accepted.");
      }
      sessionStorage.removeItem(storageKey);
      setToken("");
      setMembership(payload.membership);
      setPhase("success");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "The invitation could not be accepted.");
      setPhase("error");
    }
  }

  return (
    <main className="brandInvitePage">
      <div className="brandInviteGlow" aria-hidden="true" />
      <header className="brandInviteTopbar">
        <Link href="/" aria-label="TNGO TV home"><img src="/branding/tngo-white.png" alt="TNGO" /></Link>
        <span>PRIVATE CHANNEL ACCESS</span>
      </header>

      <section className="brandInviteCard" aria-live="polite">
        <div className="brandInviteEyebrow"><i /> PRIVATE TNGO CHANNEL WORKSPACE</div>
        {phase === "loading" && (
          <><h1>Opening your invitation.</h1><p>Checking the secure fragment stored in this browser…</p><div className="inviteProgress"><span /></div></>
        )}
        {phase === "ready" && (
          <>
            <h1>Your official channel starts here.</h1>
            <p>Accept with the exact verified email address invited by TNGO. Access is limited to the authorised channel and its private workspace.</p>
            <div className="brandInviteBoundaries">
              <div><b>CHANNEL SCOPED</b><span>No access to other channels or TNGO editorial systems.</span></div>
              <div><b>OWNER CONTROLLED</b><span>No Site ownership or organization membership is transferred.</span></div>
              <div><b>NO AUTO PUBLISH</b><span>Content and destination plans remain behind explicit review.</span></div>
            </div>
            <button type="button" onClick={() => void acceptInvitation()}>Accept private channel access <b>→</b></button>
          </>
        )}
        {phase === "working" && (
          <><h1>Activating channel access.</h1><p>The one-time invitation is being consumed and audited. Do not close this window.</p><div className="inviteProgress"><span /></div></>
        )}
        {phase === "success" && membership && (
          <>
            <div className="brandInviteSuccess">✓ ACCESS ACTIVATED</div>
            <h1>Welcome to {membership.channelName}.</h1>
            <p>Your role is <strong>{roleLabels[membership.role]}</strong>. The invitation token has been consumed and removed from this browser.</p>
            <Link className="brandInviteAction" href={`/channel-studio?channel=${encodeURIComponent(membership.channelSlug)}`}>Open Channel Studio <b>→</b></Link>
          </>
        )}
        {phase === "error" && (
          <>
            <div className="brandInviteError">INVITATION NOT ACTIVATED</div>
            <h1>Access needs attention.</h1>
            <p>{message}</p>
            {needsAccountSwitch ? (
              <SwitchAccountLink className="brandInviteAction" returnTo="/channel-access" />
            ) : needsSignIn ? (
              <a className="brandInviteAction" href="/sign-in?return_to=%2Fchannel-access">Sign in <b>→</b></a>
            ) : token ? (
              <button type="button" onClick={() => void acceptInvitation()}>Try again <b>→</b></button>
            ) : (
              <p className="brandInviteHelp">Ask the TNGO owner to issue a new invitation. Never send invitation tokens through a public post or form.</p>
            )}
          </>
        )}
        <footer><span>Built for Freedom. Built for Independence. Built for Shooters.</span><small>Secure owner-issued access · No public registration</small></footer>
      </section>
    </main>
  );
}

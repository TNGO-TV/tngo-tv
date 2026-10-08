"use client";

import { useEffect, useState } from "react";

type VerificationStatus = "not_requested" | "pending" | "approved" | "expired" | "rejected" | "revoked";
type Verification = {
  status: VerificationStatus;
  version: number;
  requestedAt: string | null;
  reviewedAt: string | null;
  expiresAt: string | null;
  method: string | null;
};
const STATUS_COPY: Record<VerificationStatus, { title: string; detail: string }> = {
  not_requested: { title: "A community of real people.", detail: "Save your private profile, then request an identity review from TNGO." },
  pending: { title: "Your request is with TNGO.", detail: "Your identity review is pending. A request alone does not mean your identity has been verified." },
  approved: { title: "TNGO-assisted identity review completed", detail: "Your review is recorded privately on your account. It does not publish your identity or create a public badge." },
  expired: { title: "Your review needs renewing.", detail: "Your previous identity review has expired. Request a new review to keep your account up to date." },
  rejected: { title: "Your review was not approved.", detail: "You can request another review. Your account is not marked as identity verified." },
  revoked: { title: "Your verification is no longer active.", detail: "Your previous review has been revoked. You can request a new review; your account is not currently identity verified." },
};

export function CommunityVerificationPanel() {
  const [verification, setVerification] = useState<Verification | null>(null);
  const [busy, setBusy] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [message, setMessage] = useState("");
  const [profileScope, setProfileScope] = useState("");

  async function load(signal?: AbortSignal) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/account/community-verification", { cache: "no-store", signal });
      if (response.status === 401) { setSignedOut(true); setVerification(null); return; }
      if (!response.ok) throw new Error("Your review status is temporarily unavailable. Please try again.");
      const data = await response.json() as { verification: Verification; profileScope: string };
      if (!data.verification || !Object.hasOwn(STATUS_COPY, data.verification.status) || !/^[a-f0-9]{64}$/.test(data.profileScope ?? "")) throw new Error("Your review status is temporarily unavailable. Please try again.");
      if (!signal?.aborted) { setVerification(data.verification); setProfileScope(data.profileScope); setSignedOut(false); }
    } catch (error) {
      if (!signal?.aborted) setMessage(error instanceof Error ? error.message : "Your review status is temporarily unavailable.");
    } finally { if (!signal?.aborted) setBusy(false); }
  }

  useEffect(() => {
    const controller = new AbortController();
    async function initialLoad() {
      try {
        const response = await fetch("/api/account/community-verification", { cache: "no-store", signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 401) { setSignedOut(true); return; }
        if (!response.ok) throw new Error("Your review status is temporarily unavailable. Please try again.");
        const data = await response.json() as { verification: Verification; profileScope: string };
        if (!data.verification || !Object.hasOwn(STATUS_COPY, data.verification.status) || !/^[a-f0-9]{64}$/.test(data.profileScope ?? "")) throw new Error("Your review status is temporarily unavailable. Please try again.");
        if (!controller.signal.aborted) { setVerification(data.verification); setProfileScope(data.profileScope); }
      } catch (error) {
        if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Your review status is temporarily unavailable.");
      } finally { if (!controller.signal.aborted) setBusy(false); }
    }
    void initialLoad();
    return () => controller.abort();
  }, []);

  async function requestReview() {
    if (!verification || !profileScope || busy) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/account/community-verification", {
        method: "POST", headers: { "content-type": "application/json", "x-tngo-profile-scope": profileScope },
        body: JSON.stringify({ version: verification.version }),
      });
      if (response.status === 401) { setSignedOut(true); setVerification(null); return; }
      const data = await response.json() as { verification?: Verification; profileScope?: string; error?: string; message?: string };
      if (!response.ok) {
        if (data.error === "PROFILE_ACCOUNT_CHANGED") { setVerification(null); setProfileScope(""); }
        throw new Error(data.message || "Your request could not be saved. Refresh your status and try again.");
      }
      if (!data.verification || !Object.hasOwn(STATUS_COPY, data.verification.status) || !/^[a-f0-9]{64}$/.test(data.profileScope ?? "")) throw new Error("We could not confirm your request. Refresh your status before trying again.");
      if (data.profileScope !== profileScope) { setVerification(null); setProfileScope(""); throw new Error("Your signed-in account changed. Refresh its review status before continuing."); }
      setVerification(data.verification);
      setMessage("Your review request has been saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Your request could not be saved. Please try again.");
    } finally { setBusy(false); }
  }

  const copy = verification ? STATUS_COPY[verification.status] : null;
  const canRequest = verification && ["not_requested", "expired", "rejected", "revoked"].includes(verification.status);
  return <section className="communityCard communityVerification" aria-labelledby="community-verification-title" aria-busy={busy}>
    <div className="communityVerificationIntro">
      <span className="communityPrivateLabel">PRIVATE IDENTITY REVIEW</span>
      <h2 id="community-verification-title">{signedOut ? "Your identity review" : copy?.title || "Your identity review"}</h2>
      {signedOut ? <p>Sign in to see your status or request a review.</p> : copy ? <p>{copy.detail}</p> : <p>{busy ? "Loading your review status…" : "We could not load your review status."}</p>}
      <p className="communityHint">Save your private profile before requesting a review. Community participation is not open yet. This review does not start a paid membership. Do not upload or send identity documents through your profile.</p>
    </div>
    <div className="communityVerificationActions">
      {signedOut ? <a className="communityButton" href="/sign-in?return_to=%2Faccount%2Fcommunity">Sign in</a> : <>
        {canRequest && <button type="button" className="communityButton" disabled={busy} onClick={requestReview}>{busy ? "Sending request…" : verification.status === "not_requested" ? "Request identity review" : "Request a new review"}</button>}
        <button className="communityVerificationRefresh" type="button" disabled={busy} onClick={() => void load()}>{busy ? "Please wait…" : verification ? "Refresh status" : "Try again"}</button>
      </>}
      <p role="status" className="communityStatus">{message}</p>
    </div>
  </section>;
}

"use client";
import { useState } from "react";
import "./studio-tools.css";
type Identity = { id: string; slug: string; version: number; verificationStatus: string };
export function ChannelIdentityReviewPanel({
  channelSlug,
  identity,
  onChanged,
}: {
  channelSlug: string;
  identity: Identity;
  onChanged: () => Promise<void>;
}) {
  const [reason, setReason] = useState(""),
    [reference, setReference] = useState(""),
    [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function decide(action: "verify" | "revoke") {
    if (
      busy ||
      reason.trim().length < 8 ||
      reference.trim().length < 8 ||
      (action === "verify" && !reviewed)
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        "/api/studio/channel-identities/" + encodeURIComponent(channelSlug),
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedVersion: identity.version,
            action,
            reason: reason.trim(),
            evidenceReference: reference.trim(),
          }),
        },
      );
      const body = (await response.json()) as { identity?: Identity; message?: string };
      if (!response.ok)
        throw new Error(
          body.message ??
            "Identity review could not be saved. Refresh the saved profile before retrying.",
        );
      if (
        body.identity?.id !== identity.id ||
        body.identity.slug !== channelSlug ||
        body.identity.version !== identity.version + 1 ||
        body.identity.verificationStatus !== (action === "verify" ? "verified" : "pending")
      )
        throw new Error("The identity decision could not be confirmed. Refresh the saved profile.");
      setReviewed(false);
      setReason("");
      setReference("");
      await onChanged();
      setNotice(
        action === "verify"
          ? "Identity verified. Review and publish the saved profile separately."
          : "Verification revoked. The public profile is unavailable until identity and publication are reviewed again.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Identity review could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy} aria-label="Owner identity review">
      <legend>Owner identity review</legend>
      <p>
        Current identity: {identity.verificationStatus}. Verifying identity does not publish this
        page.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <label>
        Identity review reason
        <textarea
          value={reason}
          minLength={8}
          maxLength={400}
          onChange={(event) => {
            setReason(event.target.value);
            setReviewed(false);
          }}
        />
      </label>
      <label>
        Evidence reference
        <input
          value={reference}
          minLength={8}
          maxLength={300}
          placeholder="Reviewed business record or approval document"
          onChange={(event) => {
            setReference(event.target.value);
            setReviewed(false);
          }}
        />
      </label>
      <label>
        <input
          type="checkbox"
          style={{
            width: 18,
            height: 18,
            minHeight: 18,
            display: "inline-block",
            marginRight: 8,
            padding: 0,
          }}
          checked={reviewed}
          onChange={(event) => setReviewed(event.target.checked)}
        />{" "}
        I reviewed the identity evidence for this channel.
      </label>
      <button
        type="button"
        disabled={!reviewed || reason.trim().length < 8 || reference.trim().length < 8}
        onClick={() => void decide("verify")}
      >
        {busy ? "Saving identity review..." : "Verify identity"}
      </button>
      {identity.verificationStatus === "verified" && (
        <button
          type="button"
          disabled={reason.trim().length < 8 || reference.trim().length < 8}
          onClick={() => void decide("revoke")}
        >
          Revoke verification
        </button>
      )}
    </fieldset>
  );
}

"use client";
import { useEffect, useState, type FormEvent } from "react";
type Review = {
  accountUserId: string;
  displayName: string;
  status: string;
  version: number;
  requestedAt: string | null;
  expiresAt: string | null;
};
type ReviewPage = {
  requests: Review[];
  counts: Record<string, number>;
  pageSize: number;
  total: number;
  offset: number;
};
async function fetchRequests(
  signal: AbortSignal,
  offset: number,
  status: string,
): Promise<ReviewPage> {
  const response = await fetch(
    `/api/studio/community-verification?offset=${offset}&status=${encodeURIComponent(status)}`,
    { cache: "no-store", signal },
  );
  if (!response.ok)
    throw new Error(
      response.status === 401 || response.status === 403
        ? "Sign in with your authorised TNGO owner account to review members."
        : "Member reviews could not be loaded.",
    );
  return (await response.json()) as ReviewPage;
}
function ReviewCard({ item, refresh }: { item: Review; refresh: () => void }) {
  const [decision, setDecision] = useState(""),
    [reference, setReference] = useState(""),
    [expiry, setExpiry] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const confirmed = submitter instanceof HTMLButtonElement && submitter.value === "attest";
    if (busy || !decision || (decision === "approved" && !confirmed)) return;
    setBusy(true);
    setMessage("");
    const action = decision;
    try {
      const response = await fetch("/api/studio/community-verification", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountUserId: item.accountUserId,
          version: item.version,
          decision: action,
          ...(action === "approved"
            ? {
                method: "assisted_identity_review",
                evidenceReference: reference,
                expiresAt: new Date(expiry).toISOString(),
                confirmedCheck: confirmed,
              }
            : {}),
        }),
      });
      const data = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(data.message || "The review could not be saved.");
      setMessage("Decision recorded.");
      refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The review could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="verificationReview">
      <header>
        <div>
          <h2>{item.displayName || "Member"}</h2>
          <p className="verificationAccount">{item.accountUserId}</p>
        </div>
        <span className="verificationStatus">{item.status}</span>
      </header>
      <p className="verificationMeta">
        Requested {item.requestedAt ? new Date(item.requestedAt).toLocaleDateString() : "—"}
        {item.expiresAt && <> · Valid until {new Date(item.expiresAt).toLocaleDateString()}</>}
      </p>
      {(item.status === "pending" || item.status === "approved") && (
        <form onSubmit={submit}>
          {item.status === "approved" && (
            <button
              type="button"
              disabled={busy}
              aria-pressed={decision === "revoked"}
              onClick={() => setDecision("revoked")}
            >
              Revoke verification
            </button>
          )}
          {item.status === "pending" && (
            <>
              <div aria-label="Decision">
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={decision === "approved"}
                  onClick={() => setDecision("approved")}
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={decision === "rejected"}
                  onClick={() => setDecision("rejected")}
                >
                  Decline
                </button>
              </div>
              {decision === "approved" && (
                <>
                  <label>
                    Review reference
                    <input
                      required
                      value={reference}
                      onChange={(event) => setReference(event.target.value)}
                      minLength={8}
                      maxLength={128}
                      pattern="[A-Za-z0-9_-]{8,128}"
                      disabled={busy}
                      autoComplete="off"
                    />
                  </label>
                  <p className="verificationHint">
                    Use an opaque case reference. Do not enter names, document numbers, images or
                    identity details here.
                  </p>
                  <label>
                    Valid until
                    <input
                      type="datetime-local"
                      required
                      value={expiry}
                      onChange={(event) => setExpiry(event.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <p
                    id={`review-attestation-${item.accountUserId}`}
                    className="verificationConfirm"
                  >
                    By confirming approval, I attest that I completed an assisted identity review,
                    checked that this member matches the person reviewed, and retained the review
                    reference securely.
                  </p>
                </>
              )}
            </>
          )}
          <button
            type="submit"
            value={decision === "approved" ? "attest" : decision}
            aria-describedby={
              decision === "approved" ? `review-attestation-${item.accountUserId}` : undefined
            }
            disabled={
              busy ||
              !decision ||
              (item.status === "pending" && decision === "approved" && (!reference || !expiry))
            }
          >
            {busy
              ? "Recording…"
              : item.status === "approved"
                ? "Confirm revocation"
                : decision === "rejected"
                  ? "Confirm decline"
                  : "Confirm approval"}
          </button>
          <p role="status">{message}</p>
        </form>
      )}
    </article>
  );
}
export function VerificationDesk() {
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [status, setStatus] = useState("pending");
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    fetchRequests(controller.signal, offset, status)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (offset && offset >= result.total) {
          setOffset(
            Math.max(0, Math.floor((result.total - 1) / result.pageSize) * result.pageSize),
          );
          return;
        }
        setPage(result);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setPage(null);
          setMessage(error.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [status, offset, revision]);
  function startPage(nextOffset: number) {
    setMessage("");
    setBusy(true);
    setOffset(nextOffset);
    setRevision((value) => value + 1);
  }
  const refresh = () => startPage(offset);
  return (
    <section aria-busy={busy}>
      <div className="verificationDeskNotice">
        <strong>Assisted pilot review</strong>
        <p>
          This records a review performed by TNGO. It is not an automated document, biometric or
          uniqueness check. Approval does not activate a subscription or open social participation.
        </p>
      </div>
      <div className="verificationDeskTools">
        <label>
          Status{" "}
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              startPage(0);
            }}
          >
            {["all", "pending", "approved", "expired", "rejected", "revoked"].map((value) => (
              <option key={value} value={value}>
                {value[0].toUpperCase() + value.slice(1)}
                {page ? ` (${page.counts[value]})` : ""}
              </option>
            ))}
          </select>
        </label>
        <button disabled={busy} onClick={refresh}>
          Refresh requests
        </button>
      </div>
      <p role="status">
        {message ||
          (busy
            ? "Loading requests…"
            : page?.total
              ? `${offset + 1}–${offset + page.requests.length} of ${page.total} requests`
              : "No requests with this status.")}
      </p>
      {!busy && page && (
        <>
          <div className="verificationReviewGrid">
            {page.requests.map((item) => (
              <ReviewCard
                key={item.accountUserId + ":" + item.version}
                item={item}
                refresh={refresh}
              />
            ))}
          </div>
          <nav aria-label="Review pages">
            <button disabled={!offset} onClick={() => startPage(offset - page.pageSize)}>
              Previous
            </button>
            <button
              disabled={offset + page.pageSize >= page.total}
              onClick={() => startPage(offset + page.pageSize)}
            >
              Next
            </button>
          </nav>
        </>
      )}
    </section>
  );
}

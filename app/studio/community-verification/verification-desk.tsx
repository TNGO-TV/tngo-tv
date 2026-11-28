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
type ReviewPage = { requests: Review[]; nextOffset?: number | null };
async function fetchRequests(signal?: AbortSignal, offset = 0): Promise<ReviewPage> {
  const response = await fetch(
    `/api/studio/community-verification${offset ? `?offset=${offset}` : ""}`,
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
function ReviewCard({ item, refresh }: { item: Review; refresh: () => Promise<void> }) {
  const [decision, setDecision] = useState("approved"),
    [reference, setReference] = useState(""),
    [expiry, setExpiry] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    const action = item.status === "approved" ? "revoked" : decision;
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
      await refresh();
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
          {item.status === "pending" && (
            <>
              <label>
                Decision
                <select
                  value={decision}
                  onChange={(event) => setDecision(event.target.value)}
                  disabled={busy}
                >
                  <option value="approved">Approve completed identity review</option>
                  <option value="rejected">Decline request</option>
                </select>
              </label>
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
                  <label className="verificationConfirm">
                    <input
                      type="checkbox"
                      required
                      checked={confirmed}
                      onChange={(event) => setConfirmed(event.target.checked)}
                      disabled={busy}
                    />
                    <span>
                      I completed an assisted identity review, checked that this member matches the
                      person reviewed, and retained the review reference securely.
                    </span>
                  </label>
                </>
              )}
            </>
          )}
          <button
            type="submit"
            disabled={
              busy ||
              (item.status === "pending" &&
                decision === "approved" &&
                (!confirmed || !reference || !expiry))
            }
          >
            {busy
              ? "Recording…"
              : item.status === "approved"
                ? "Revoke verification"
                : "Record decision"}
          </button>
          <p role="status">{message}</p>
        </form>
      )}
    </article>
  );
}
export function VerificationDesk() {
  const [items, setItems] = useState<Review[] | null>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(true),
    [nextOffset, setNextOffset] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchRequests(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setItems(value.requests);
          setNextOffset(value.nextOffset ?? null);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setMessage(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, []);
  async function refresh() {
    setBusy(true);
    setMessage("");
    try {
      const page = await fetchRequests();
      setItems(page.requests);
      setNextOffset(page.nextOffset ?? null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function loadMore() {
    if (busy || nextOffset === null) return;
    setBusy(true);
    setMessage("");
    try {
      const page = await fetchRequests(undefined, nextOffset);
      setItems((current) =>
        Array.from(
          new Map(
            [...(current ?? []), ...page.requests].map((item) => [item.accountUserId, item]),
          ).values(),
        ),
      );
      setNextOffset(page.nextOffset ?? null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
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
        <p>{items ? `${items.length} requests shown` : "Loading requests…"}</p>
        <button disabled={busy} onClick={refresh}>
          Refresh requests
        </button>
      </div>
      <p role="status">{message}</p>
      {items?.length === 0 && (
        <p className="verificationEmpty">No member verification requests yet.</p>
      )}
      <div className="verificationReviewGrid">
        {items?.map((item) => (
          <ReviewCard key={`${item.accountUserId}:${item.version}`} item={item} refresh={refresh} />
        ))}
      </div>
      {nextOffset !== null && (
        <button disabled={busy} onClick={loadMore}>
          Load more requests
        </button>
      )}
    </section>
  );
}

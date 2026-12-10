"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type Health = {
  jobs: {
    total: number;
    processing: number;
    stalled: number;
    failed: number;
    uncertainSubmissions: number;
  };
  recovery: {
    heartbeat: "never_run" | "stale" | "recent";
    completedAt?: string | null;
    running?: number;
  };
  checks: Array<{
    jobId: string;
    outcome: string;
    errorCode: string | null;
    consecutiveFailures: number;
    checkedAt: string;
    nextCheckAt: string;
  }>;
};
const countValue = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const dateValue = (value: unknown) =>
  typeof value === "string" && Number.isFinite(Date.parse(value));
function validHealth(value: unknown): value is Health {
  if (!value || typeof value !== "object") return false;
  const health = value as Partial<Health>;
  return Boolean(
    health.jobs &&
    health.recovery &&
    ["total", "processing", "stalled", "failed", "uncertainSubmissions"].every((key) => {
      const count = health.jobs?.[key as keyof Health["jobs"]];
      return countValue(count);
    }) &&
    ["never_run", "stale", "recent"].includes(health.recovery.heartbeat) &&
    Array.isArray(health.checks) &&
    (health.recovery.completedAt == null || dateValue(health.recovery.completedAt)) &&
    (health.recovery.running == null || countValue(health.recovery.running)) &&
    health.checks.every(
      (check) =>
        check &&
        typeof check.jobId === "string" &&
        ["attention", "deferred"].includes(check.outcome) &&
        (check.errorCode === null || typeof check.errorCode === "string") &&
        countValue(check.consecutiveFailures) &&
        dateValue(check.checkedAt) &&
        dateValue(check.nextCheckAt),
    ),
  );
}
const advice: Record<string, string> = {
  RECOVERY_IDENTITY_MISMATCH: "The video identity needs an owner review.",
  RECOVERY_PLAYBACK_POLICY_INVALID: "Signed playback protection needs an owner review.",
  RECOVERY_TRANSFER_INCOMPLETE:
    "The source upload still needs bytes. Resume it from the device holding the file.",
  RECOVERY_STATUS_UNAVAILABLE:
    "The provider status could not be read. Check the connection before retrying.",
  RECOVERY_PROVIDER_ERROR:
    "Encoding failed. Review the source film before requesting another encode.",
  STREAM_STATE_CONFLICT: "The job changed during the check. Review its current upload status.",
};

export default function ProcessingPage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadedAt, setLoadedAt] = useState("");
  const alive = useRef(true);
  const sequence = useRef(0);
  const inFlight = useRef(false);
  const load = useCallback(async () => {
    const response = await fetch("/api/studio/media-recovery", { cache: "no-store" });
    if (!response.ok) throw new Error("Processing health could not be loaded. Try refreshing.");
    const payload: unknown = await response.json();
    if (!validHealth(payload))
      throw new Error("Processing health returned incomplete data. Try refreshing.");
    return payload;
  }, []);

  const refresh = useCallback(
    async (recover = false) => {
      if (inFlight.current) return;
      inFlight.current = true;
      const token = ++sequence.current;
      const current = () => alive.current && token === sequence.current;
      setBusy(true);
      setError("");
      setNotice("");
      try {
        if (recover) {
          const response = await fetch("/api/studio/media-recovery", { method: "POST" });
          if (!current()) return;
          if (response.status === 409) setNotice("A recovery pass is already running.");
          else {
            if (!response.ok)
              throw new Error(
                "The recovery pass did not complete. Refresh to check the latest state.",
              );
            const result = (await response.json()) as {
              checked: number;
              ready: number;
              processing: number;
              deferred: number;
              attention: number;
            };
            if (!current()) return;
            if (
              ![
                result?.checked,
                result?.ready,
                result?.processing,
                result?.deferred,
                result?.attention,
              ].every((count) => Number.isSafeInteger(count) && count >= 0)
            )
              throw new Error(
                "The recovery response was incomplete. Refresh to check the latest state.",
              );
            setNotice(
              `Checked ${result.checked} jobs. ${result.ready} ready; ${result.processing} processing; ${result.deferred} deferred; ${result.attention} need review.`,
            );
          }
        }
        const next = await load();
        if (current()) {
          setHealth(next);
          setLoadedAt(new Date().toISOString());
        }
      } catch (reason) {
        if (current())
          setError(reason instanceof Error ? reason.message : "Processing health is unavailable.");
      } finally {
        if (current()) {
          setBusy(false);
          inFlight.current = false;
        }
      }
    },
    [load],
  );
  useEffect(() => {
    alive.current = true;
    // Entry reads authenticated health; provider recovery only starts on an explicit action.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => {
      window.clearInterval(timer);
      alive.current = false;
      sequence.current += 1;
      inFlight.current = false;
    };
  }, [refresh]);

  return (
    <main className="processingPage">
      <Link href="/studio">← TNGO Studio</Link>
      <header>
        <div>
          <p>MEDIA OPERATIONS</p>
          <h1>Processing health</h1>
        </div>
        <div className="processingActions">
          <button disabled={busy} onClick={() => void refresh()}>
            Refresh
          </button>
          <button disabled={busy} onClick={() => void refresh(true)}>
            Check waiting videos
          </button>
        </div>
      </header>
      {error && (
        <p role="alert" className="processingError">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {busy && (
        <p role="status">
          {health ? "Refreshing processing health…" : "Loading processing health…"}
        </p>
      )}
      {!health ? (
        !busy && <p>Processing health is unavailable. Refresh to retry.</p>
      ) : (
        <>
          {error && (
            <p role="status">Showing last loaded totals. The latest check did not complete.</p>
          )}
          {loadedAt && (
            <p>
              Totals loaded: <time dateTime={loadedAt}>{new Date(loadedAt).toLocaleString()}</time>
            </p>
          )}
          <section className="processingMetrics" aria-label="Processing totals">
            {[
              ["Processing", health.jobs.processing],
              ["Older than 30 minutes", health.jobs.stalled],
              ["Failed", health.jobs.failed],
              ["Unconfirmed submissions", health.jobs.uncertainSubmissions],
            ].map(([label, count]) => (
              <article key={label}>
                <span>{label}</span>
                <strong>{count}</strong>
              </article>
            ))}
          </section>
          <section className="processingPanel" data-heartbeat={health.recovery.heartbeat}>
            <h2>Recovery checks</h2>
            <p>
              {health.recovery.heartbeat === "never_run"
                ? "No completed recovery pass has been recorded."
                : health.recovery.heartbeat === "stale"
                  ? "No recovery pass has completed in the last 15 minutes. Check the cloud scheduler."
                  : "A recovery pass completed within the last 15 minutes."}
            </p>
            {health.recovery.completedAt && (
              <p>
                Last completed:{" "}
                <time dateTime={health.recovery.completedAt}>
                  {new Date(health.recovery.completedAt).toLocaleString()}
                </time>
              </p>
            )}
            {Boolean(health.recovery.running) && <p>A recovery pass is running.</p>}
            <p>
              Each pass checks up to five waiting videos. Incomplete transfers still need the
              original file. Long-running jobs are flagged for review; duration alone does not prove
              failure.
            </p>
          </section>
          <section className="processingPanel">
            <h2>Jobs to review</h2>
            {health.checks.length === 0 ? (
              <p>
                No recovery issues are recorded. Check the failed-job total and recent recovery
                activity as well.
              </p>
            ) : (
              <ul className="processingIssues">
                {health.checks.map((check) => (
                  <li key={check.jobId}>
                    <strong>
                      {check.outcome === "attention"
                        ? "Owner review required"
                        : "Waiting for another recovery pass"}
                    </strong>
                    <p>
                      {advice[check.errorCode ?? ""] ??
                        "Review the current media upload before retrying."}
                    </p>
                    <small>
                      Job {check.jobId} · {check.consecutiveFailures} unsuccessful checks
                    </small>
                    {check.outcome === "deferred" && check.nextCheckAt && (
                      <p>
                        Eligible to check after{" "}
                        <time dateTime={check.nextCheckAt}>
                          {new Date(check.nextCheckAt).toLocaleString()}
                        </time>
                        .
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Link href="/studio/intake">Open media intake</Link> ·{" "}
            <Link href="/channel-studio">Open Channel Studio</Link>
          </section>
        </>
      )}
    </main>
  );
}

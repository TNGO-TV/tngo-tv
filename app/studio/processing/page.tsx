"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import "./processing.css";

type Health = {
  jobs: { total: number; processing: number; stalled: number; failed: number; uncertainSubmissions: number };
  recovery: { heartbeat: "never_run" | "stale" | "recent"; completedAt?: string | null; running?: number };
  checks: Array<{ jobId: string; outcome: string; errorCode: string; consecutiveFailures: number; checkedAt: string; nextCheckAt: string }>;
};
const advice: Record<string, string> = {
  RECOVERY_IDENTITY_MISMATCH: "The video identity needs an owner review.",
  RECOVERY_PLAYBACK_POLICY_INVALID: "Signed playback protection needs an owner review.",
  RECOVERY_TRANSFER_INCOMPLETE: "The source upload still needs bytes. Resume it from the device holding the file.",
  RECOVERY_STATUS_UNAVAILABLE: "The provider status could not be read. Check the connection before retrying.",
  RECOVERY_PROVIDER_ERROR: "Encoding failed. Review the source film before requesting another encode.",
  STREAM_STATE_CONFLICT: "The job changed during the check. Review its current upload status.",
};

export default function ProcessingPage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/studio/media-recovery", { cache: "no-store" });
    if (!response.ok) throw new Error("Processing health could not be loaded. Try refreshing.");
    setHealth(await response.json() as Health);
  }, []);
  useEffect(() => {
    // Display data only after the authenticated owner request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load().catch((reason: Error) => setError(reason.message));
  }, [load]);

  async function refresh(recover = false) {
    setBusy(true); setError(""); setNotice("");
    try {
      if (recover) {
        const response = await fetch("/api/studio/media-recovery", { method: "POST" });
        if (response.status === 409) setNotice("A recovery pass is already running.");
        else {
          if (!response.ok) throw new Error("The recovery pass did not complete. Refresh to check the latest state.");
          const result = await response.json() as { checked: number; ready: number; attention: number };
          setNotice(`Checked ${result.checked} jobs. ${result.ready} ready; ${result.attention} need review.`);
        }
      }
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Processing health is unavailable."); }
    finally { setBusy(false); }
  }

  return <main className="processingPage">
    <Link href="/studio">← TNGO Studio</Link>
    <header><div><p>MEDIA OPERATIONS</p><h1>Processing health</h1></div>
      <div className="processingActions"><button disabled={busy} onClick={() => void refresh()}>Refresh</button>
        <button disabled={busy} onClick={() => void refresh(true)}>{busy ? "Checking…" : "Check waiting videos"}</button></div>
    </header>
    {error && <p role="alert" className="processingError">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!health ? <p>Loading processing health…</p> : <>
      <section className="processingMetrics" aria-label="Processing totals">
        {[["Processing", health.jobs.processing], ["Older than 30 minutes", health.jobs.stalled], ["Failed", health.jobs.failed], ["Unconfirmed submissions", health.jobs.uncertainSubmissions]].map(([label, count]) =>
          <article key={label}><span>{label}</span><strong>{count}</strong></article>)}
      </section>
      <section className="processingPanel"><h2>Recovery checks</h2>
        <p>{health.recovery.heartbeat === "never_run" ? "No completed recovery pass has been recorded." : health.recovery.heartbeat === "stale" ? "No recovery pass has completed in the last 15 minutes. Check the cloud scheduler." : "A recovery pass completed within the last 15 minutes."}</p>
        {health.recovery.completedAt && <p>Last completed: <time dateTime={health.recovery.completedAt}>{new Date(health.recovery.completedAt).toLocaleString()}</time></p>}
        {Boolean(health.recovery.running) && <p>A recovery pass is running.</p>}
        <p>Each pass checks up to five waiting videos. Incomplete transfers still need the original file. Long-running jobs are flagged for review; duration alone does not prove failure.</p>
      </section>
      <section className="processingPanel"><h2>Jobs to review</h2>
        {health.checks.length === 0 ? <p>No recovery issues are recorded. Check the failed-job total and recent recovery activity as well.</p> :
          <ul className="processingIssues">{health.checks.map((check) => <li key={check.jobId}>
            <strong>{check.outcome === "attention" ? "Owner review required" : "Another check is scheduled"}</strong>
            <p>{advice[check.errorCode] ?? "Review the current media upload before retrying."}</p>
            <small>Job {check.jobId} · {check.consecutiveFailures} unsuccessful checks</small>
          </li>)}</ul>}
        <Link href="/studio/intake">Open media intake</Link> · <Link href="/channel-studio">Open Channel Studio</Link>
      </section>
    </>}
  </main>;
}

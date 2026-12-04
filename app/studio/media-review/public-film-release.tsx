"use client";

import { useRef, useState } from "react";
import {
  canReleaseFilm,
  publishApprovedFilm,
  releaseFingerprint,
  type ReleaseFilm,
} from "../../../lib/client/public-film-release";

export function PublicFilmRelease({
  items,
  disabled,
  onBusy,
  onComplete,
}: {
  items: ReleaseFilm[];
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onComplete: () => Promise<void>;
}) {
  const candidates = items.filter(canReleaseFilm);
  const fingerprint = candidates.map(releaseFingerprint).join("|");
  const [approval, setApproval] = useState("");
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);
  const stopRef = useRef(false);
  const [report, setReport] = useState<{
    published: number;
    total: number;
    errors: string[];
  } | null>(null);
  const [message, setMessage] = useState("");

  const publish = async () => {
    if (runningRef.current || disabled || !candidates.length || approval !== fingerprint) return;
    runningRef.current = true;
    stopRef.current = false;
    setRunning(true);
    onBusy(true);
    const targets = [...candidates];
    setApproval("");
    setMessage("");
    setReport({ published: 0, total: targets.length, errors: [] });
    try {
      for (const item of targets) {
        if (stopRef.current) break;
        try {
          await publishApprovedFilm(item);
          setReport((current) => current && { ...current, published: current.published + 1 });
        } catch (reason) {
          const detail = reason instanceof Error ? reason.message : "Release failed.";
          setReport(
            (current) =>
              current && {
                ...current,
                errors: [...current.errors, `${item.editorial.curatedTitle}: ${detail}`],
              },
          );
        }
      }
      setMessage(
        stopRef.current
          ? "Stopped after the current film. Completed releases remain public."
          : "Release requests finished; refreshed records below show current public status. Unconfirmed outcomes need review. No social broadcasts were started.",
      );
    } finally {
      try {
        await onComplete();
      } catch {
        setMessage("Refresh the review desk to confirm the latest release state before retrying.");
      }
      runningRef.current = false;
      setRunning(false);
      onBusy(false);
    }
  };

  return (
    <section
      className="mediaReviewBatch publicFilmRelease"
      aria-labelledby="public-release-heading"
    >
      <div className="mediaReviewBatchIntro">
        <p>PUBLIC RELEASE · TNGO.TV</p>
        <h2 id="public-release-heading">Release the cleared films.</h2>
        <span>
          {candidates.length} archived, processed, rights-cleared films in the current filtered view
          await public approval. Already-released films and the existing homepage preview are left
          untouched.
        </span>
        <details>
          <summary>Review the exact films ({candidates.length})</summary>
          <ul>
            {candidates.map((item) => (
              <li key={item.id}>
                {item.channel.name} — {item.editorial.curatedTitle}
              </li>
            ))}
          </ul>
        </details>
      </div>
      <div className="mediaReviewBatchControls">
        <label className="mediaReviewBatchCheck">
          <input
            type="checkbox"
            checked={Boolean(approval) && approval === fingerprint}
            disabled={disabled || running || !candidates.length}
            onChange={(event) => setApproval(event.target.checked ? fingerprint : "")}
          />
          <span>
            I confirm these exact films are approved for public playback on tngo.tv. This records
            public-release permission and publishes them now, without posting or broadcasting to
            social platforms.
          </span>
        </label>
        <button
          type="button"
          disabled={disabled || running || !candidates.length || approval !== fingerprint}
          onClick={() => void publish()}
        >
          {running ? "Publishing approved films…" : `Publish ${candidates.length} cleared films`}
        </button>
        {running && (
          <button
            type="button"
            className="mediaReviewBatchRefresh"
            onClick={() => {
              stopRef.current = true;
              setMessage("Stopping after the current film…");
            }}
          >
            Stop after current film
          </button>
        )}
      </div>
      {report && (
        <div className="mediaReviewBatchProgress" aria-live="polite">
          <div>
            <b>
              {report.published} confirmed published · {report.errors.length} need review ·{" "}
              {report.total} selected
            </b>
            <span>
              {message || "Recording each release against its exact media and rights versions…"}
            </span>
          </div>
          {report.errors.length > 0 && (
            <details>
              <summary>Release issues</summary>
              {report.errors.map((error) => (
                <p key={error}>{error}</p>
              ))}
            </details>
          )}
        </div>
      )}
    </section>
  );
}

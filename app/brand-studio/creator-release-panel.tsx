"use client";
import { useEffect, useState } from "react";
type Publication = {
  version: number;
  status: string;
  seriesTitle: string;
  videoFormat: string;
  submissionVersion: number;
  releaseVersion: number;
  submissionRevision: number | null;
  title: string;
  synopsis: string;
  ready: boolean;
  retainedOriginalReady: boolean;
  subscriptionActive?: boolean;
  profilePublished: boolean;
  watchPath: string;
};
async function request(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    signal,
    headers: {
      accept: "application/json",
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await response.json()) as {
    publication?: Publication;
    message?: string;
    error?: string | { message?: string };
  };
  if (!response.ok || !data.publication)
    throw Error(
      data.message ||
        (typeof data.error === "object" ? data.error.message : "") ||
        "The release could not be loaded or changed. Refresh its saved version.",
    );
  return data.publication;
}
export function CreatorReleasePanel({
  submissionId,
  blocked = false,
}: {
  submissionId: string;
  blocked?: boolean;
}) {
  const endpoint = `/api/studio/creator-submissions/${encodeURIComponent(submissionId)}/release`;
  const [state, setState] = useState<Publication | null>(null),
    [series, setSeries] = useState(""),
    [format, setFormat] = useState("film");
  const [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [reviewed, setReviewed] = useState(false),
    [withdraw, setWithdraw] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void request(endpoint, undefined, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setState(value);
          setSeries(value.seriesTitle);
          setFormat(value.videoFormat);
          setBusy(false);
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setError(reason.message);
          setBusy(false);
        }
      });
    return () => controller.abort();
  }, [endpoint]);
  async function refresh() {
    setBusy(true);
    setError("");
    setReviewed(false);
    setWithdraw(false);
    try {
      setState(await request(endpoint));
      setNotice("Current release loaded. Your series and format choices were retained.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not refresh.");
    } finally {
      setBusy(false);
    }
  }
  async function decide(action: "publish" | "withdraw") {
    if (
      !state ||
      busy ||
      blocked ||
      (action === "publish" && (!reviewed || !state.ready)) ||
      (action === "withdraw" && !withdraw)
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = await request(endpoint, {
        action,
        expectedVersion: state.version,
        expectedSubmissionVersion: state.submissionVersion,
        expectedReleaseVersion: state.releaseVersion,
        seriesTitle: series,
        videoFormat: format,
      });
      setState(next);
      setReviewed(false);
      setWithdraw(false);
      setNotice(
        action === "publish"
          ? "The exact reviewed Creator film is published."
          : "The Creator film is withdrawn.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The release changed. Refresh before continuing.",
      );
      setReviewed(false);
      setWithdraw(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="bsPortalPanel">
      <h2>Public Creator release</h2>
      <p>
        Publication uses the approved submitted revision, its captions and the exact reviewed media
        and rights.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button
        type="button"
        className="bsPortalTextButton"
        disabled={busy}
        onClick={() => void refresh()}
      >
        Refresh release status
      </button>
      {state && (
        <>
          <p>
            {state.status} · release version {state.version}
          </p>
          <h3>{state.title}</h3>
          <p>{state.synopsis}</p>
          {!state.profilePublished && (
            <p>Publish the reviewed Creator profile before releasing films.</p>
          )}
          {!state.ready && (
            <p>A current approved submission, media, captions and release rights are required.</p>
          )}
          {!state.retainedOriginalReady && (
            <p>
              Retain and verify this exact original before publishing. Open the channel upload
              workspace to archive the original video.
            </p>
          )}
          {state.subscriptionActive === false && (
            <p>
              This Creator&apos;s USD 100 monthly subscription is not paid for the current period.
              Release becomes available once it is active again.
            </p>
          )}
          {blocked && <p>Save or discard your submission edits before changing its release.</p>}
          <fieldset disabled={busy || blocked}>
            <label htmlFor="creator-release-series">Series (optional)</label>
            <input
              id="creator-release-series"
              maxLength={100}
              value={series}
              onChange={(event) => {
                setSeries(event.target.value);
                setReviewed(false);
              }}
            />
            <label htmlFor="creator-release-format">Presentation</label>
            <select
              id="creator-release-format"
              value={format}
              onChange={(event) => {
                setFormat(event.target.value);
                setReviewed(false);
              }}
            >
              <option value="film">Film</option>
              <option value="short_form">Flares · verified portrait video up to 3 minutes</option>
            </select>
            <label>
              <input
                type="checkbox"
                checked={reviewed}
                onChange={(event) => setReviewed(event.target.checked)}
              />{" "}
              I reviewed this exact approved revision, captions, rights and series for public
              release.
            </label>
            <button
              className="bsPortalPrimary"
              type="button"
              disabled={!reviewed || !state.ready}
              onClick={() => void decide("publish")}
            >
              Publish reviewed Creator film
            </button>
            {state.status === "published" && (
              <>
                <a href={state.watchPath}>View published film</a>
                <label>
                  <input
                    type="checkbox"
                    checked={withdraw}
                    onChange={(event) => setWithdraw(event.target.checked)}
                  />{" "}
                  Withdraw this film and its public captions.
                </label>
                <button
                  type="button"
                  className="bsPortalSecondary"
                  disabled={!withdraw}
                  onClick={() => void decide("withdraw")}
                >
                  Withdraw Creator film
                </button>
              </>
            )}
          </fieldset>
        </>
      )}
    </section>
  );
}

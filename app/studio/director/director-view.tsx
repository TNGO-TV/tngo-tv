"use client";
import { OpliReview } from "./opli-review";
/* eslint-disable @next/next/no-img-element -- Private signed thumbnails must not pass through a public image optimizer. */

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  createDirectorClient,
  DirectorApiError,
  type DirectorClient,
} from "../../../lib/client/director-api";
import {
  artifactKinds,
  binding,
  sameRender,
  type Brief,
  type DirectorCommand,
  type DirectorSnapshot,
  type PlaybackGrant,
  type RenderBinding,
} from "../../../lib/domain/director";
import "./director.css";

const defaultClient = createDirectorClient();
const labels = {
  episode: "Episode",
  teaser: "Teaser",
  vertical: "Vertical highlight",
  thumbnail: "Thumbnail",
  vtt: "VTT captions",
};
type Clock = {
  jobId: string;
  expectedRevision: number;
  render: RenderBinding;
  started: number;
  kind: "review" | "edit" | "rework";
};

/** Embedded in the existing Studio workspace. No routes, worker jobs or publication authority are created here. */
export default function DirectorView({
  offlineReview = false,
  enabled = false,
  fixtureControls = false,
  client = defaultClient,
}: {
  offlineReview?: boolean;
  enabled?: boolean;
  fixtureControls?: boolean;
  client?: DirectorClient;
}) {
  return !enabled ? null : offlineReview ? (
    <OpliReview />
  ) : (
    <DirectorPanel client={client} fixtureControls={fixtureControls} />
  );
}

function DirectorPanel({
  client,
  fixtureControls,
}: {
  client: DirectorClient;
  fixtureControls: boolean;
}) {
  const [snapshot, setSnapshot] = useState<DirectorSnapshot | null>(null);
  const [selectedJob, selectJob] = useState("");
  const [linkedSource, setLinkedSource] = useState("");
  const [selectedArtifact, selectArtifact] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [brief, setBrief] = useState<Brief>({
    story: "",
    targetSeconds: 600,
    mustUse: "",
    omit: "",
  });
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<PlaybackGrant | null>(null);
  const [captions, setCaptions] = useState("");
  const [viewed, setViewed] = useState<RenderBinding | null>(null);
  const [timing, setTiming] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [timerKind, setTimerKind] = useState<Clock["kind"]>("review");
  const clock = useRef<Clock | null>(null);
  const transfer = useRef<AbortController | null>(null);
  const createAttempt = useRef<{ body: string; key: string } | null>(null);
  const active = useRef(true);
  const job = snapshot?.jobs.find((item) => item.id === selectedJob) ?? snapshot?.jobs[0];
  const artifact =
    job?.artifacts.find((item) => item.artifactId === selectedArtifact) ?? job?.artifacts[0];
  const canReview = Boolean(
    job?.state === "review" && artifact && viewed && sameRender(artifact, viewed) && preview,
  );
  const report = (reason: unknown) =>
    setError(reason instanceof Error ? reason.message : "Director could not complete the request.");
  const accept = useCallback((next: DirectorSnapshot) => {
    setSnapshot(next);
    setViewed(null);
    setPreview(null);
    setCaptions("");
  }, []);
  useEffect(() => {
    active.current = true;
    client
      .snapshot()
      .then((value) => {
        if (active.current) {
          accept(value);
          const query = new URLSearchParams(window.location.search);
          selectJob(query.get("director") ?? "");
          setLinkedSource(query.get("source") ?? "");
        }
      })
      .catch((reason) => {
        if (active.current && !(reason instanceof DirectorApiError && reason.status === 404))
          report(reason);
      });
    return () => {
      active.current = false;
      transfer.current?.abort();
    };
  }, [client, accept]);
  useEffect(() => {
    if (!preview) return;
    const timeout = window.setTimeout(
      () => {
        setPreview(null);
        setViewed(null);
        setCaptions("");
        setNotice("Private preview expired. Open a fresh preview to continue review.");
      },
      Math.max(0, Date.parse(preview.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [preview]);
  const run = useCallback(
    async (command: DirectorCommand) => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        accept(await client.command(command));
        return true;
      } catch (reason) {
        report(reason);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [client, accept],
  );
  const stopTimer = useCallback(async () => {
    const current = clock.current;
    if (!current) return;
    clock.current = null;
    setTiming(false);
    const elapsedMs = Math.max(
      0,
      Math.min(60_000, Math.round(performance.now() - current.started)),
    );
    await run({
      action: "record_time",
      jobId: current.jobId,
      expectedRevision: current.expectedRevision,
      ...current.render,
      kind: current.kind,
      elapsedMs,
    });
  }, [run]);
  useEffect(() => {
    if (!timing) return;
    const timer = window.setInterval(() => {
      if (!clock.current) return;
      const elapsed = performance.now() - clock.current.started;
      setSeconds(Math.floor(elapsed / 1000));
      if (elapsed >= 60_000) void stopTimer();
    }, 250);
    const visibility = () => {
      if (document.hidden) void stopTimer();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [timing, stopTimer]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (transfer.current || clock.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);
  const refresh = async () => {
    setBusy(true);
    setError("");
    try {
      accept(await client.snapshot());
    } catch (reason) {
      report(reason);
    } finally {
      setBusy(false);
    }
  };
  const upload = async (target = job) => {
    if (!fixtureControls || !target || transfer.current) return;
    setBusy(true);
    setError("");
    setNotice("");
    const controller = new AbortController();
    transfer.current = controller;
    setUploading(true);
    try {
      const next = await client.resume(target, files, controller.signal, setProgress);
      accept(next);
      setFiles([]);
      const saved = next.jobs.find((item) => item.id === target.id);
      setNotice(
        saved?.safeToClose
          ? "Originals saved privately and job queued. You can close this tab."
          : "Keep this tab open: the durable receipt is not complete.",
      );
    } catch (reason) {
      report(reason);
    } finally {
      transfer.current = null;
      setUploading(false);
      setBusy(false);
    }
  };
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!fixtureControls) return;
    setBusy(true);
    setError("");
    try {
      const manifest = await client.prepare(files);
      const command = { action: "create" as const, brief, files: manifest };
      const body = JSON.stringify(command);
      if (createAttempt.current?.body !== body)
        createAttempt.current = { body, key: crypto.randomUUID() };
      const next = await client.command(command, createAttempt.current.key);
      createAttempt.current = null;
      const created = next.jobs.find((item) => !snapshot?.jobs.some((old) => old.id === item.id));
      accept(next);
      if (!created) throw new Error("Job receipt is missing. Refresh before retrying.");
      selectJob(created.id);
      await upload(created);
    } catch (reason) {
      report(reason);
    } finally {
      setBusy(false);
    }
  };
  const openPreview = async () => {
    if (!fixtureControls || !job || !artifact) return;
    setBusy(true);
    setError("");
    setViewed(null);
    setPreview(null);
    setCaptions("");
    try {
      const grant = await client.playback(job, artifact);
      if (grant.contentType === "text/vtt") {
        const response = await fetch(grant.url, {
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
        });
        if (!response.ok) throw new Error("Private captions are unavailable.");
        const value = await response.text();
        if (!value.startsWith("WEBVTT") || value.length > 1_000_000)
          throw new Error("Invalid VTT preview.");
        setCaptions(value);
        setViewed(binding(artifact));
      }
      setPreview(grant);
    } catch (reason) {
      report(reason);
    } finally {
      setBusy(false);
    }
  };
  const createNewsroomDraft = async () => {
    if (!job) return;
    setBusy(true);
    setError("");
    try {
      const draft = await client.newsroomDraft(job);
      setSnapshot(
        (current) =>
          current && {
            ...current,
            jobs: current.jobs.map((item) =>
              item.id === job.id && item.revision === job.revision
                ? { ...item, newsroomDraft: draft }
                : item,
            ),
          },
      );
    } catch (reason) {
      report(reason);
    } finally {
      setBusy(false);
    }
  };
  const review = async (decision: "approved" | "changes_requested") => {
    if (!job || !artifact || !preview || Date.parse(preview.expiresAt) <= Date.now()) return;
    if (
      await run({
        action: "review",
        jobId: job.id,
        expectedRevision: job.revision,
        ...binding(artifact),
        decision,
        note,
      })
    )
      setNote("");
  };
  if (!snapshot && !error) return null; // Off by default; existing Studio navigation stays intact.
  const locked = busy || timing;
  const unsupported = !fixtureControls;
  return (
    <section className="director" aria-labelledby="director-title" id="director">
      <header className="director-head">
        <div>
          <p className="director-kicker">PRIVATE PRODUCTION</p>
          <h2 id="director-title">Director view</h2>
          <p>Give direction. Review each cut. Keep the source in view.</p>
        </div>
        <button type="button" disabled={locked} onClick={refresh}>
          Refresh jobs
        </button>
      </header>
      {unsupported && (
        <p className="director-notice">
          Worker connection not configured. Resumable private uploads, pre-approval Mux playback and
          individual artifact approvals are unavailable.
        </p>
      )}
      {snapshot?.fixture && (
        <p className="director-fixture">
          Synthetic editorial fixture · UI contract preview · worker connection unverified
        </p>
      )}
      {error && (
        <p className="director-alert" role="alert">
          {error}{" "}
          <button type="button" disabled={locked} onClick={refresh}>
            Refresh current state
          </button>
        </p>
      )}
      {notice && (
        <p role="status" className="director-notice">
          {notice}
        </p>
      )}
      {snapshot && (
        <>
          <details className="director-intake" open={!snapshot.jobs.length}>
            <summary>
              Drop &amp; Close <span>Private originals + producer brief</span>
            </summary>
            <form onSubmit={create}>
              <label
                className="director-drop"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  if (!locked) setFiles(Array.from(event.dataTransfer.files));
                }}
              >
                Drop your footage here, or choose files
                <input
                  type="file"
                  multiple
                  disabled={locked}
                  onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
                  aria-label="Source footage"
                />
              </label>
              <p>
                {files.length
                  ? `${files.length} source file(s) selected`
                  : "Select up to 20 originals. Transfers must finish before you close this tab."}
              </p>
              <div className="director-fields">
                <label>
                  Story
                  <textarea
                    required
                    maxLength={4000}
                    rows={3}
                    value={brief.story}
                    disabled={locked}
                    onChange={(event) => setBrief({ ...brief, story: event.target.value })}
                  />
                </label>
                <label>
                  Target runtime (seconds)
                  <input
                    type="number"
                    min={1}
                    max={14400}
                    required
                    value={brief.targetSeconds}
                    disabled={locked}
                    onChange={(event) =>
                      setBrief({ ...brief, targetSeconds: Number(event.target.value) })
                    }
                  />
                </label>
                <label>
                  Must-use moments
                  <textarea
                    maxLength={4000}
                    rows={2}
                    value={brief.mustUse}
                    disabled={locked}
                    onChange={(event) => setBrief({ ...brief, mustUse: event.target.value })}
                  />
                </label>
                <label>
                  Leave out
                  <textarea
                    maxLength={4000}
                    rows={2}
                    value={brief.omit}
                    disabled={locked}
                    onChange={(event) => setBrief({ ...brief, omit: event.target.value })}
                  />
                </label>
              </div>
              <button
                disabled={locked || unsupported || !files.length || !brief.story.trim()}
                type="submit"
              >
                Save brief &amp; upload privately
              </button>
            </form>
          </details>
          <div className="director-workspace">
            <nav aria-label="Director jobs" className="director-jobs">
              <h3>Your jobs</h3>
              {snapshot.jobs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={locked}
                  aria-pressed={job?.id === item.id}
                  onClick={() => {
                    selectJob(item.id);
                    selectArtifact("");
                    setPreview(null);
                    setViewed(null);
                    setNote("");
                    setSeconds(0);
                  }}
                >
                  <strong>{item.title}</strong>
                  <span>
                    {item.state} · revision {item.revision}
                  </span>
                </button>
              ))}
            </nav>
            {job ? (
              <div className="director-job">
                <header>
                  <p className="director-kicker">
                    {job.state} · REVISION {job.revision}
                  </p>
                  <h3>{job.title}</h3>
                  <p>{job.brief.story}</p>
                </header>
                <p className={job.safeToClose ? "director-notice" : "director-alert"}>
                  {job.safeToClose
                    ? "Private originals saved. Safe to close."
                    : "Upload incomplete. Keep this tab open or reselect the same originals to resume later."}
                </p>
                <details
                  open={job.sources.some((source) => source.id === linkedSource) || undefined}
                >
                  <summary>Producer brief &amp; originals</summary>
                  <p>Target: {job.brief.targetSeconds} seconds</p>
                  <p>Must use: {job.brief.mustUse || "No specific moments"}</p>
                  <p>Leave out: {job.brief.omit || "No exclusions"}</p>
                  <ul>
                    {job.sources.map((source) => (
                      <li key={source.id} id={`source-${source.id}`}>
                        {source.filename} · {Math.floor((source.offset / source.bytes) * 100)}% ·{" "}
                        {source.durable ? "saved privately" : "awaiting durable receipt"}
                      </li>
                    ))}
                  </ul>
                </details>
                {job.state === "uploading" && (
                  <div className="director-resume">
                    <label>
                      Reselect originals
                      <input
                        aria-label="Resume original files"
                        type="file"
                        multiple
                        disabled={locked}
                        onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
                      />
                    </label>
                    <progress max={100} value={progress} aria-label="Private upload progress" />
                    <button
                      type="button"
                      disabled={locked || unsupported || !files.length}
                      onClick={() => upload()}
                    >
                      Resume private upload
                    </button>
                    {uploading && (
                      <button type="button" onClick={() => transfer.current?.abort()}>
                        Pause transfer
                      </button>
                    )}
                  </div>
                )}
                {job.state === "failed" && (
                  <p role="status">
                    The worker reported a failure. Originals remain private. Refresh to check
                    recovery.
                  </p>
                )}
                <div className="director-artifacts" aria-label="Release pack">
                  {job.artifacts.map((item) => (
                    <button
                      type="button"
                      key={item.artifactId}
                      aria-pressed={artifact?.artifactId === item.artifactId}
                      disabled={locked}
                      onClick={() => {
                        selectArtifact(item.artifactId);
                        setPreview(null);
                        setViewed(null);
                        setNote("");
                        setSeconds(0);
                      }}
                    >
                      <strong>{labels[item.kind]}</strong>
                      <span>{item.title}</span>
                      <small>{item.status.replaceAll("_", " ")}</small>
                    </button>
                  ))}
                </div>
                {artifact && (
                  <article className="director-review">
                    <div>
                      <p className="director-kicker">{labels[artifact.kind]}</p>
                      <h4>{artifact.title}</h4>
                      <p className="director-version">
                        Render {artifact.renderVersion} · SHA-256 {artifact.sha256}
                      </p>
                    </div>
                    <div className="director-preview">
                      {preview ? (
                        preview.contentType === "video/mp4" ? (
                          <video
                            key={preview.url}
                            src={preview.url}
                            controls
                            playsInline
                            preload="metadata"
                            onLoadedData={() => setViewed(binding(artifact))}
                            onError={() => {
                              setViewed(null);
                              setError(
                                "Private video could not be played. Request a fresh preview.",
                              );
                            }}
                          />
                        ) : preview.contentType === "image/png" ? (
                          <img
                            src={preview.url}
                            alt={`${artifact.title} private thumbnail`}
                            onLoad={() => setViewed(binding(artifact))}
                            onError={() => {
                              setViewed(null);
                              setError("Private thumbnail could not be loaded.");
                            }}
                          />
                        ) : (
                          <pre>{captions}</pre>
                        )
                      ) : (
                        <div>
                          <p>Private preview</p>
                          <span>A short-lived link is requested for this exact render.</span>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={openPreview}
                      disabled={locked || unsupported || job.state !== "review"}
                    >
                      Open signed preview
                    </button>
                    <div className="director-rationale">
                      <h4>Why this cut</h4>
                      <p>{artifact.rationale}</p>
                    </div>
                    <div className="director-timer">
                      <label>
                        Hands-on time
                        <select
                          value={timerKind}
                          disabled={locked}
                          onChange={(event) => setTimerKind(event.target.value as Clock["kind"])}
                        >
                          <option value="review">Review</option>
                          <option value="edit">Edit</option>
                          <option value="rework">Rework</option>
                        </select>
                      </label>
                      <output aria-live="off">{seconds}s</output>
                      <button
                        type="button"
                        disabled={busy || unsupported || (!timing && !canReview)}
                        onClick={() => {
                          if (timing) void stopTimer();
                          else {
                            clock.current = {
                              jobId: job.id,
                              expectedRevision: job.revision,
                              render: binding(artifact),
                              started: performance.now(),
                              kind: timerKind,
                            };
                            setSeconds(0);
                            setTiming(true);
                          }
                        }}
                      >
                        {timing ? "Stop & save time" : "Start timer"}
                      </button>
                      <p>
                        Bound to render {artifact.renderVersion}. Stops after 60 seconds or when
                        this tab is hidden. Unsaved time is discarded on a crash.
                      </p>
                      <small>
                        Saved: edit {Math.round(artifact.editMs / 1000)}s · review{" "}
                        {Math.round(artifact.reviewMs / 1000)}s · rework{" "}
                        {Math.round(artifact.reworkMs / 1000)}s
                      </small>
                    </div>
                    <label>
                      Direction for this render
                      <textarea
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        maxLength={4000}
                        rows={3}
                        disabled={locked}
                        placeholder="Open on the interview; hold the reaction longer…"
                      />
                    </label>
                    <div className="director-actions">
                      <button
                        type="button"
                        disabled={
                          locked || unsupported || !canReview || artifact.status === "approved"
                        }
                        onClick={() => review("approved")}
                      >
                        Approve this artifact
                      </button>
                      <button
                        type="button"
                        disabled={locked || unsupported || !canReview || !note.trim()}
                        onClick={() => review("changes_requested")}
                      >
                        Send revision notes
                      </button>
                      <button
                        type="button"
                        disabled={locked || unsupported || !note.trim() || job.state !== "review"}
                        onClick={() =>
                          run({
                            action: "revise",
                            jobId: job.id,
                            expectedRevision: job.revision,
                            ...binding(artifact),
                            note,
                          })
                        }
                      >
                        Request revised render
                      </button>
                    </div>
                    <p className="director-help">
                      Approval applies only to this artifact and render. A changed export needs a
                      new review.
                    </p>
                  </article>
                )}
                <details>
                  <summary>Revision history</summary>
                  <ol>
                    {job.revisions.map((item) => (
                      <li key={item.revision}>
                        Revision {item.revision}: {item.note}
                      </li>
                    ))}
                  </ol>
                </details>
                <footer className="director-news">
                  <div>
                    <h4>Newsroom recap</h4>
                    <p>
                      Send a source-linked draft to the existing news desk for editorial review.
                    </p>
                  </div>
                  {job.newsroomDraft ? (
                    <a href={job.newsroomDraft.href}>Open newsroom draft</a>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        locked ||
                        artifactKinds.some(
                          (kind) => !job.artifacts.some((item) => item.kind === kind),
                        ) ||
                        job.artifacts.some((item) => item.status !== "approved") ||
                        job.state !== "review"
                      }
                      onClick={createNewsroomDraft}
                    >
                      Create newsroom draft
                    </button>
                  )}
                </footer>
              </div>
            ) : (
              <p className="director-empty">Start with a producer brief and a batch of footage.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

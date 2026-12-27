"use client";
import { ArtifactDecisions } from "./artifact-decisions";
import { useCallback, useEffect, useRef, useState } from "react";
import { createOpliDirectorClient, type OpliProject } from "../../../lib/client/director-opli";

const client = createOpliDirectorClient();
type Preview = Awaited<ReturnType<typeof client.review>>;

/** Uses the actual Opli HTTP contract through the authenticated TNGO boundary. */
export function OpliReview() {
  const [projects, setProjects] = useState<Array<{ id: string; title: string }>>([]);
  const [project, setProject] = useState<OpliProject | null>(null);
  const [selected, setSelected] = useState("");
  const [artifact, setArtifact] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [viewed, setViewed] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [caption, setCaption] = useState("");
  const [reason, setReason] = useState("");
  const sequence = useRef(0);
  const invalidate = useCallback(() => {
    sequence.current++;
  }, []);
  const refresh = useCallback(async (id: string) => {
    const generation = ++sequence.current;
    const next = await client.project(id);
    if (generation !== sequence.current) return;
    setProject(next);
    setPreview((old) => (old?.version === next.job.version ? old : null));
    setViewed((old) => (old === next.job.version ? old : ""));
    setArtifact((old) =>
      next.job.review_artifacts[old] ? old : (Object.keys(next.job.review_artifacts)[0] ?? ""),
    );
  }, []);
  useEffect(() => {
    let active = true;
    void client
      .projects()
      .then((items) => {
        if (!active) return;
        setProjects(items);
        const requested = new URLSearchParams(window.location.search).get("director");
        setSelected(items.find((item) => item.id === requested)?.id ?? items[0]?.id ?? "");
      })
      .catch(() => {
        if (active) setMessage("The offline Studio connection is unavailable.");
      });
    return () => {
      active = false;
      invalidate();
    };
  }, [invalidate]);
  useEffect(() => {
    if (selected) void refresh(selected).catch(() => setMessage("The project is unavailable."));
    return invalidate;
  }, [selected, refresh, invalidate]);
  useEffect(() => {
    if (!selected || !["queued", "working"].includes(project?.job.state ?? "")) return;
    const timer = window.setInterval(() => {
      void refresh(selected).catch(() =>
        setMessage("Refresh the project to confirm its saved state."),
      );
    }, 2000);
    return () => window.clearInterval(timer);
  }, [selected, project?.job.state, refresh]);
  useEffect(() => {
    if (!preview) return;
    const timer = window.setTimeout(
      () => {
        setPreview(null);
        setMessage("Private review expired. Request a new review link.");
      },
      Math.max(0, preview.expires_at * 1000 - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [preview]);
  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setPreview(null);
      setMessage(error instanceof Error ? error.message : "Private review is unavailable.");
    } finally {
      setBusy(false);
    }
  }
  const cut = project?.cuts.find((item) =>
    Object.values(item.files).some((href) => href.endsWith("/" + artifact)),
  );
  const clip = cut?.items.find((item) => item.type === "clip");
  const ready = project?.job.state === "done" && project.job.review_state === "ready_for_review";
  return (
    <section className="director director-opli" aria-label="Director view">
      <header className="director-head">
        <div>
          <p className="director-kicker">Private production</p>
          <h2>Director view</h2>
          <p>Review the current render. Give direction. Approve the version separately.</p>
        </div>
        <button
          type="button"
          disabled={busy || !selected}
          onClick={() => void perform(() => refresh(selected))}
        >
          Refresh project
        </button>
      </header>
      <p className="director-fixture">
        Offline engine connection · synthetic footage · publication closed
      </p>
      <details>
        <summary>Drop &amp; Close</summary>
        <p>Resumable uploads are unavailable on this connection.</p>
        <input type="file" disabled aria-label="Private original upload" />
      </details>
      {message && <p role="status">{message}</p>}
      <div className="director-workspace">
        <nav className="director-jobs" aria-label="Director projects">
          <h3>Your projects</h3>
          {projects.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={busy || selected === item.id}
              aria-pressed={selected === item.id}
              onClick={() => {
                invalidate();
                setProject(null);
                setPreview(null);
                setViewed("");
                setSelected(item.id);
              }}
            >
              {item.title}
            </button>
          ))}
          {!projects.length && <p>No projects are available.</p>}
        </nav>
        {project && (
          <div className="director-job">
            <h3>{project.project.title}</h3>
            <p data-testid="opli-state">
              {project.job.state} · {project.job.review_state}
            </p>
            {project.job.state === "migration_required" && (
              <p role="status" data-testid="opli-migration-required">
                Migration required — this legacy project is read-only. Complete explicit Studio
                project migration before reviewing, correcting, retrying, or approving.
              </p>
            )}
            <p className="director-version" data-testid="opli-version">
              Render version: {project.job.version ?? "Pending"}
            </p>
            <p data-testid="opli-approval">
              {project.job.approval
                ? "This render version is approved."
                : "This render version is not approved."}
            </p>
            <p>Review does not approve or publish. Approval covers the entire render version.</p>
            <div className="director-artifacts" aria-label="Current review videos">
              {Object.entries(project.job.review_artifacts).map(([name, hash]) => (
                <button
                  type="button"
                  key={name}
                  disabled={busy}
                  aria-pressed={artifact === name}
                  onClick={() => {
                    setArtifact(name);
                    setPreview(null);
                  }}
                >
                  <strong>{name.endsWith("-vertical.mp4") ? "Vertical" : "Landscape"}</strong>
                  <span>{name}</span>
                  <span className="director-version">SHA-256 {hash}</span>
                </button>
              ))}
            </div>
            {ready && artifact && (
              <div className="director-review">
                <h4>{artifact}</h4>
                {preview && (
                  <div className="director-preview">
                    <video
                      key={preview.url}
                      src={preview.url}
                      controls
                      preload="metadata"
                      playsInline
                      aria-label="Private render review"
                      onPlaying={() => setViewed(preview.version)}
                      onError={() => {
                        setPreview(null);
                        setMessage(
                          "Private review is unavailable or stale. Refresh the current project.",
                        );
                      }}
                    />
                  </div>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void perform(async () => {
                      setPreview(await client.review(project, artifact));
                    })
                  }
                >
                  Open private review
                </button>
                {cut && (
                  <details open>
                    <summary>Cut rationale and revision</summary>
                    <p>EDL revision: {cut.revision}</p>
                    {cut.items.map((item) => (
                      <p key={item.id}>{item.reason || item.text || item.caption}</p>
                    ))}
                  </details>
                )}
                {clip && (
                  <form
                    className="director-opli-correction"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void perform(async () => {
                        const next = await client.correct(project, cut!.stem, [
                          {
                            revision: cut!.revision,
                            item: clip.id,
                            author: "authenticated-director",
                            reason,
                            op: "caption",
                            text: caption,
                          },
                        ]);
                        setProject(next);
                        setPreview(null);
                        setViewed("");
                        setCaption("");
                        setReason("");
                      });
                    }}
                  >
                    <label>
                      Replacement caption
                      <input
                        required
                        maxLength={500}
                        value={caption}
                        onChange={(event) => setCaption(event.target.value)}
                      />
                    </label>
                    <label>
                      Reason for revision
                      <textarea
                        required
                        maxLength={1000}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                      />
                    </label>
                    <button disabled={busy || !caption.trim() || !reason.trim()}>
                      Render revised version
                    </button>
                  </form>
                )}
                <button
                  type="button"
                  disabled={busy || viewed !== project.job.version || Boolean(project.job.approval)}
                  onClick={() =>
                    void perform(async () => {
                      setProject(await client.approve(project));
                    })
                  }
                >
                  Approve this render version
                </button>
              </div>
            )}
            {ready && (
              <ArtifactDecisions
                key={`${project.project.id}:${project.job.version}`}
                project={project}
                onRefreshProject={() => refresh(selected)}
              />
            )}
            <p>Persisted review timing is unavailable on this connection.</p>
            <a href="/studio/news">Open newsroom drafts</a>
          </div>
        )}
      </div>
    </section>
  );
}

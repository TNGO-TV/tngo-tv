"use client";
import { useEffect, useRef, useState } from "react";
import { createOpliDirectorClient, type OpliProject } from "../../../lib/client/director-opli";
import { ARTIFACT_DECISIONS } from "../../../lib/client/director-artifacts";
import type {
  ArtifactCatalog,
  ArtifactDecision,
  ArtifactKind,
} from "../../../lib/client/director-artifacts";
const client = createOpliDirectorClient();
const names: Record<ArtifactKind, string> = {
  episode: "Episode",
  teaser_highlights: "Teaser / highlights",
  thumbnail: "Thumbnail",
  captions: "Captions",
};
/** Mounted by exact project/render version so replacement renders never inherit UI decisions. */
export function ArtifactDecisions({
  project,
  onRefreshProject,
}: {
  project: OpliProject;
  onRefreshProject: () => Promise<void>;
}) {
  const [catalog, setCatalog] = useState<ArtifactCatalog | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    void client
      .artifactReviews(project)
      .then((value) => {
        if (active.current) setCatalog(value);
      })
      .catch(() => {
        if (active.current) setMessage("Artifact decisions are unavailable. Refresh the project.");
      });
    return () => {
      active.current = false;
    };
    // The parent keys this component by exact project and render version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function refresh() {
    setBusy(true);
    setMessage("");
    try {
      const value = await client.artifactReviews(project);
      if (active.current) setCatalog(value);
    } catch {
      if (active.current) {
        setCatalog(null);
        setMessage("Refresh the project to review its current artifacts.");
      }
      if (active.current) await onRefreshProject().catch(() => undefined);
    } finally {
      if (active.current) setBusy(false);
    }
  }
  async function decide(artifact: string, decision: ArtifactDecision) {
    if (!catalog || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const value = await client.decideArtifact(catalog, artifact, decision);
      if (active.current) {
        setCatalog(value);
        setMessage("Artifact decision saved. Version approval is unchanged.");
      }
    } catch {
      // A conflict or lost response cannot leave actionable stale rows on screen.
      if (active.current) {
        setCatalog(null);
        setMessage("Refresh decisions to confirm the saved result before deciding again.");
      }
      if (active.current) await onRefreshProject().catch(() => undefined);
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return (
    <section className="director-artifact-decisions" aria-label="Individual artifact decisions">
      <h3>Individual artifact decisions</h3>
      <p>
        Each decision applies only to this file in this render. It does not approve the whole
        version or publish anything.
      </p>
      <p>
        Private playback is available for MP4 files only. Thumbnail and caption entries show
        decision metadata.
      </p>
      <button type="button" disabled={busy} onClick={() => void refresh()}>
        Refresh decisions
      </button>
      {message && <p role="status">{message}</p>}
      {catalog && (
        <>
          <p>
            {catalog.can_decide
              ? "Your connected tenant can record decisions."
              : "Your connected tenant has read-only access to decisions."}
          </p>
          <p className="director-version">
            Render: {catalog.version} · Manifest SHA-256: {catalog.manifest_sha256}
          </p>
          <ul>
            {catalog.artifacts.map((row) => (
              <li key={row.artifact} data-artifact={row.artifact}>
                <strong>{names[row.kind]}</strong>
                <p>{row.artifact}</p>
                <p className="director-version">SHA-256 {row.sha256}</p>
                <p data-testid="artifact-decision">
                  {row.decision?.decision === "approve"
                    ? "Approved for this artifact"
                    : row.decision?.decision === ARTIFACT_DECISIONS.revise
                      ? "Revision needed"
                      : "No decision for this render"}
                </p>
                {row.decision && <p>Recorded by the connected tenant ({row.decision.role}).</p>}
                <div className="director-artifact-actions">
                  <button
                    type="button"
                    disabled={busy || !catalog.can_decide || row.decision?.decision === "approve"}
                    onClick={() => void decide(row.artifact, "approve")}
                  >
                    Approve artifact
                  </button>
                  <button
                    type="button"
                    disabled={
                      busy ||
                      !catalog.can_decide ||
                      row.decision?.decision === ARTIFACT_DECISIONS.revise
                    }
                    onClick={() => void decide(row.artifact, ARTIFACT_DECISIONS.revise)}
                  >
                    Needs revision
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {!catalog.artifacts.length && <p>No review artifacts are available.</p>}
        </>
      )}
    </section>
  );
}

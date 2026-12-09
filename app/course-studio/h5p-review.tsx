"use client";
import { useRef, useState } from "react";
export function H5pReview({ draftId, lessonTitle }: { draftId: string; lessonTitle: string }) {
  const frame = useRef<HTMLIFrameElement>(null),
    [version, setVersion] = useState(""),
    [status, setStatus] = useState(""),
    [checking, setChecking] = useState(false);
  async function check(outcome: "cleared" | "removed_illegal") {
    setChecking(true);
    try {
      const response = await fetch(
        `/api/academy-studio/h5p/${encodeURIComponent(draftId)}/review`,
        {
          method: "POST",
          headers: { "if-match": `"${version}"`, "content-type": "application/json" },
          body: JSON.stringify({ outcome }),
          cache: "no-store",
        },
      );
      const result = (await response.json()) as { message?: string };
      setStatus(
        response.ok
          ? outcome === "cleared"
            ? "Cleared"
            : "Removed as illegal"
          : (result.message ?? "Content check unavailable."),
      );
      if (response.ok) setVersion("");
    } catch {
      setStatus("Content check unavailable. Retry.");
    } finally {
      setChecking(false);
    }
  }
  return (
    <section className="tv-panel" aria-label={`Illegal-content check for ${lessonTitle}`}>
      <h2>{lessonTitle} · Illegal-content check</h2>
      <iframe
        ref={frame}
        title={`Review ${lessonTitle}`}
        src={`/api/academy-studio/h5p/${encodeURIComponent(draftId)}/review-preview/player`}
        className="osH5pEditor"
        onLoad={() =>
          setVersion(
            frame.current?.contentDocument?.getElementById("lesson")?.dataset.version ?? "",
          )
        }
        allow="fullscreen; picture-in-picture"
      />
      <button disabled={!version || checking} onClick={() => void check("cleared")}>
        Clear content check
      </button>
      <button disabled={!version || checking} onClick={() => void check("removed_illegal")}>
        Remove as illegal
      </button>
      {status && <p role="status">{status}</p>}
    </section>
  );
}

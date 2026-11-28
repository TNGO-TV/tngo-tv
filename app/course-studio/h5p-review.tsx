"use client";
import { useRef, useState } from "react";
export function H5pReview({ draftId, lessonTitle }: { draftId: string; lessonTitle: string }) {
  const frame = useRef<HTMLIFrameElement>(null),
    [version, setVersion] = useState(""),
    [status, setStatus] = useState("");
  async function approve() {
    const response = await fetch(`/api/academy-studio/h5p/${encodeURIComponent(draftId)}/review`, {
      method: "POST",
      headers: { "if-match": `"${version}"`, "content-type": "application/json" },
      body: "{}",
      cache: "no-store",
    });
    const result = (await response.json()) as { message?: string };
    setStatus(
      response.ok ? "Reviewed snapshot approved" : (result.message ?? "Review unavailable."),
    );
  }
  return (
    <section className="osPanel">
      <h2>{lessonTitle}</h2>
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
      <button disabled={!version} onClick={() => void approve()}>
        Approve reviewed lesson
      </button>
      {status && <p role="status">{status}</p>}
    </section>
  );
}

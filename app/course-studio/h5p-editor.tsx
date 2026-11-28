"use client";
import { useEffect, useState } from "react";
export type EditorReport = {
  state?: "idle" | "saved" | "submitted" | "conflict" | "revoked" | "closed" | "error";
  upload?: "none" | "started" | "done" | "failed";
  message?: string;
};
/** The live H5P editor for one lesson. Course Studio draws its session states (conflict,
 * access, closed, image upload) from the approved frames; the editor document reports them. */
export function H5pLessonEditor({
  courseId,
  lessonId,
  onState,
}: {
  courseId: string;
  lessonId: string;
  onState?: (report: EditorReport) => void;
}) {
  const [draft, setDraft] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const frame = document.querySelector<HTMLIFrameElement>('iframe[title="TNGO lesson editor"]');
      if (
        event.origin !== window.location.origin ||
        event.source !== frame?.contentWindow ||
        event.data?.type !== "tngo-lesson-editor-state"
      )
        return;
      const { state, upload, message } = event.data as EditorReport;
      onState?.({ state, upload, message: typeof message === "string" ? message : undefined });
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [onState]);
  useEffect(() => {
    const abort = new AbortController();
    void fetch("/api/academy-studio/h5p/drafts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ courseId, lessonId }),
      signal: abort.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const result = (await response.json()) as { id: string; message?: string };
        if (!response.ok)
          throw Object.assign(new Error(result.message || "Lesson editor unavailable."), {
            status: response.status,
          });
        return result;
      })
      .then((result) => setDraft(result.id))
      .catch((reason: Error & { status?: number }) => {
        if (abort.signal.aborted) return;
        setError(reason.message);
        if (reason.status === 401 || reason.status === 403)
          onState?.({ state: "revoked", message: reason.message });
      });
    return () => abort.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, lessonId]);
  return (
    <section aria-label="Lesson editor" className="figmaStudioEditor">
      {error && <p role="alert">{error}</p>}
      {draft && (
        <iframe
          title="TNGO lesson editor"
          src={`/api/academy-studio/h5p/${encodeURIComponent(draft)}/editor`}
          className="osH5pEditor"
          allow="fullscreen; picture-in-picture"
        />
      )}
    </section>
  );
}

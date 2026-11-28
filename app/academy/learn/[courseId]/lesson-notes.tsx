"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Note = { text: string; version: number; updatedAt: string | null };
function readNote(value: unknown): Note | null {
  const note = value && typeof value === "object" && "note" in value ? value.note : null;
  if (
    !note ||
    typeof note !== "object" ||
    !("text" in note) ||
    !("version" in note) ||
    !("updatedAt" in note)
  )
    return null;
  if (
    typeof note.text !== "string" ||
    !Number.isSafeInteger(note.version) ||
    Number(note.version) < 0 ||
    !(note.updatedAt === null || typeof note.updatedAt === "string")
  )
    return null;
  return note as Note;
}

export function LessonNotes({
  courseId,
  lessonId,
  onDirtyChange,
}: {
  courseId: string;
  lessonId: string;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [note, setNote] = useState<Note | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [conflict, setConflict] = useState(false);
  const mounted = useRef(true);
  const endpoint = `/api/academy/learner/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/notes`;
  const dirty = note !== null && text !== note.text;
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const guardLink = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      )
        return;
      const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
      if (
        !anchor ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")
      )
        return;
      const destination = new URL(anchor.href, window.location.href);
      if (
        destination.origin === window.location.origin &&
        destination.pathname === window.location.pathname &&
        destination.search === window.location.search
      )
        return;
      if (!window.confirm("Leave this lesson and discard your unsaved notes?")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", guardLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", guardLink, true);
    };
  }, [dirty]);

  const load = useCallback(
    async (signal?: AbortSignal, keepDraft = false) => {
      setBusy(true);
      setError("");
      setSaved(false);
      try {
        const response = await fetch(endpoint, {
          cache: "no-store",
          signal,
          headers: { accept: "application/json" },
        });
        const result = readNote(await response.json().catch(() => null));
        if (!response.ok || !result) throw new Error("Your notes could not be loaded. Try again.");
        if (signal?.aborted || !mounted.current) return;
        setNote(result);
        if (!keepDraft) setText(result.text);
        setConflict(false);
      } catch (reason) {
        if (!signal?.aborted && mounted.current)
          setError(reason instanceof Error ? reason.message : "Your notes could not be loaded.");
      } finally {
        if (!signal?.aborted && mounted.current) setBusy(false);
      }
    },
    [endpoint],
  );

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(controller.signal);
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [load]);

  const save = async () => {
    if (!note || busy || conflict) return;
    const draft = text;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        cache: "no-store",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ text: draft, expectedVersion: note.version }),
      });
      const result = readNote(await response.json().catch(() => null));
      if (!mounted.current) return;
      if (response.status === 409) {
        setConflict(true);
        throw new Error(
          "These notes changed in another session. Your draft is kept below. Load the latest saved note to compare before saving again.",
        );
      }
      if (!response.ok || !result)
        throw new Error("Your notes could not be saved. Your draft is still here; try again.");
      setNote(result);
      setSaved(true);
    } catch (reason) {
      if (mounted.current)
        setError(reason instanceof Error ? reason.message : "Your notes could not be saved.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <div className="invitationNotes">
      <label htmlFor={`lesson-notes-${lessonId}`}>My notes</label>
      {note ? (
        <>
          <textarea
            id={`lesson-notes-${lessonId}`}
            value={text}
            maxLength={10000}
            rows={8}
            onChange={(event) => {
              setText(event.target.value);
              setSaved(false);
            }}
            aria-describedby="lesson-notes-count"
          />
          <div className="invitationNotesActions">
            <span id="lesson-notes-count">{text.length.toLocaleString()} / 10,000</span>
            <button
              className="invitationPrimaryAction"
              type="button"
              disabled={busy || !dirty || conflict}
              onClick={() => void save()}
            >
              {busy ? "Saving…" : "Save notes"}
            </button>
          </div>
          <span role="status">
            {saved && !dirty ? "Notes saved" : dirty ? "Unsaved notes" : ""}
          </span>
          {conflict && (
            <button
              type="button"
              className="invitationSecondaryAction"
              disabled={busy}
              onClick={() => void load(undefined, true)}
            >
              Load latest saved note
            </button>
          )}
          {!conflict && dirty && note.version > 0 && (
            <details className="invitationSavedNote">
              <summary>Compare with saved note</summary>
              <p>{note.text || "The saved note is empty."}</p>
            </details>
          )}
        </>
      ) : (
        <p role="status">{busy ? "Loading your notes…" : "Your notes are not available yet."}</p>
      )}
      {error && (
        <div className="invitationLessonError" role="alert">
          <p>{error}</p>
          {!note && (
            <button type="button" disabled={busy} onClick={() => void load()}>
              Retry notes
            </button>
          )}
        </div>
      )}
    </div>
  );
}

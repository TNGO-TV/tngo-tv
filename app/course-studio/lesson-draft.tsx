"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { lessonErrorReport, LessonSaves, type LessonFormat, type SaveEvent } from "./lesson-saves";
import type { EditorSession } from "./studio-frames";

export type Report = (next: Partial<EditorSession>) => void;
export type OpenLesson = { courseId: string; lessonId: string; title: string } | null;

/** One builder lesson (slides, a quiz): its editing session (an H5P draft of the lesson, as the
 * lesson player stores it), the builder's value, the selected item, and saving
 * (lesson-saves.ts). Every change is saved shortly after it is made, then queued for TNGO's
 * content check as before; nothing else changes when the lesson goes public. */
export function useLessonDraft<V>(
  /** The open lesson, or null when the open lesson is not this builder's kind. */
  lesson: OpenLesson,
  report: Report,
  format: LessonFormat<V>,
  /** The value's items (slides, questions), for the selection. */
  items: (value: V) => Array<{ key: string }>,
) {
  const courseId = lesson?.courseId ?? "",
    lessonId = lesson?.lessonId ?? "",
    title = lesson?.title ?? "";
  // The open lesson's value; another lesson's is never shown or saved.
  const key = `${courseId}/${lessonId}`;
  const [open, setOpen] = useState<{
    key: string;
    draft: string;
    value: V;
    selected: string;
    dirty: number;
  } | null>(null);
  const live = open?.key === key ? open : null;
  const draft = live?.draft ?? "",
    value = live ? live.value : null,
    selected = live?.selected ?? "",
    dirty = live?.dirty ?? 0;
  const select = useCallback(
    (next: string) => setOpen((current) => current && { ...current, selected: next }),
    [],
  );
  const reportRef = useRef(report);
  const [saves] = useState(() => new LessonSaves<V>((input, init) => fetch(input, init), format));
  const itemsRef = useRef(items);
  useEffect(() => {
    reportRef.current = report;
    itemsRef.current = items;
  });
  useEffect(() => {
    const listen = (event: Event) => {
      const { result, lessonId: savedLesson } = event as SaveEvent;
      if (savedLesson !== lessonId) return;
      reportRef.current(
        result.state === "saved"
          ? { state: "saved", message: "" }
          : { state: result.state, message: result.message },
      );
    };
    saves.addEventListener("report", listen);
    return () => saves.removeEventListener("report", listen);
  }, [saves, lessonId]);
  // A page restored from the browser's cache opens its lesson again.
  const [restored, setRestored] = useState(0);
  useEffect(() => {
    const confirmLeave = (event: BeforeUnloadEvent) => {
      if (saves.hasUnsavedChanges) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const leave = () => saves.leavePage();
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setOpen(null);
        setRestored((count) => count + 1);
      }
    };
    window.addEventListener("beforeunload", confirmLeave);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    return () => {
      window.removeEventListener("beforeunload", confirmLeave);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", back);
      void saves.flushAll();
    };
  }, [saves]);

  useEffect(() => {
    if (!courseId || !lessonId) return;
    const abort = new AbortController();
    saves
      .open(courseId, lessonId, abort.signal)
      .then(({ draft: id, value: loaded }) => {
        if (abort.signal.aborted) return;
        const keys = itemsRef.current(loaded).map((item) => item.key);
        setOpen((current) => ({
          key: `${courseId}/${lessonId}`,
          draft: id,
          value: loaded,
          selected:
            current?.key === `${courseId}/${lessonId}` && keys.includes(current.selected)
              ? current.selected
              : (keys[0] ?? ""),
          dirty: 0,
        }));
      })
      .catch((error) => {
        if (abort.signal.aborted) return;
        reportRef.current(lessonErrorReport(error));
      });
    return () => {
      abort.abort();
      // Leaving this lesson (another lesson, another tab): save its changes now.
      void saves.flush(`${courseId}/${lessonId}`);
    };
  }, [courseId, lessonId, saves, restored]);

  const change = useCallback((next: (current: V) => V) => {
    setOpen(
      (current) => current && { ...current, value: next(current.value), dirty: current.dirty + 1 },
    );
  }, []);
  // Every change goes to the lesson's saves, which save it shortly.
  useEffect(() => {
    if (dirty && value !== null) saves.change(courseId, lessonId, value, title);
  }, [dirty, value, courseId, lessonId, title, saves]);

  return {
    ready: Boolean(draft && value !== null),
    draft,
    value,
    selected,
    select,
    change,
    reportRef,
    retry: () => {
      if (draft) return saves.flush(key);
      setRestored((count) => count + 1);
    },
  };
}

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { LessonError, LessonSaves, lessonJson, type SaveEvent } from "./lesson-saves";
import {
  blankSlide,
  withLayout,
  type AnySlide,
  type Layout,
  type Slide,
  type SlideImage,
} from "./slide-model";
import type { EditorSession } from "./studio-frames";

type Report = (next: Partial<EditorSession>) => void;
const ROOT = "/api/academy-studio/h5p/";

/** One slide lesson in the builder: its editing session (an H5P draft of the lesson, as the
 * lesson player stores it), its slides, and saving (lesson-saves.ts). Every change is saved
 * shortly after it is made, then queued for TNGO's content check as before; nothing else
 * changes when the lesson goes public. */
export function useSlideBuilder(
  /** The open slide lesson, or null when the open lesson is not a slide lesson. */
  lesson: { courseId: string; lessonId: string; title: string } | null,
  report: Report,
) {
  const courseId = lesson?.courseId ?? "",
    lessonId = lesson?.lessonId ?? "",
    title = lesson?.title ?? "";
  // The open lesson's slides; another lesson's are never shown or saved.
  const key = `${courseId}/${lessonId}`;
  const [open, setOpen] = useState<{
    key: string;
    draft: string;
    slides: AnySlide[];
    selected: string;
    dirty: number;
  } | null>(null);
  const live = open?.key === key ? open : null;
  const draft = live?.draft ?? "",
    slides = live?.slides ?? null,
    selected = live?.selected ?? "",
    dirty = live?.dirty ?? 0;
  const setSelected = useCallback(
    (value: string) => setOpen((current) => current && { ...current, selected: value }),
    [],
  );
  const reportRef = useRef(report);
  const [saves] = useState(() => new LessonSaves((input, init) => fetch(input, init)));
  useEffect(() => {
    reportRef.current = report;
  });
  useEffect(() => {
    const listen = (event: Event) => {
      const { result } = event as SaveEvent;
      reportRef.current(
        result.state === "saved"
          ? { state: "saved", message: "" }
          : { state: result.state, message: result.message },
      );
    };
    saves.addEventListener("report", listen);
    return () => saves.removeEventListener("report", listen);
  }, [saves]);
  // A page restored from the browser's cache opens its lesson again.
  const [restored, setRestored] = useState(0);
  useEffect(() => {
    const leave = () => saves.leavePage();
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) setRestored((value) => value + 1);
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    return () => {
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
      .then(({ draft: id, slides: loaded }) => {
        if (abort.signal.aborted) return;
        setOpen((current) => ({
          key: `${courseId}/${lessonId}`,
          draft: id,
          slides: loaded,
          selected:
            current?.key === `${courseId}/${lessonId}` &&
            loaded.some((slide) => slide.key === current.selected)
              ? current.selected
              : (loaded[0]?.key ?? ""),
          dirty: 0,
        }));
      })
      .catch((error) => {
        if (abort.signal.aborted) return;
        const status = error instanceof LessonError ? error.status : 0;
        reportRef.current({
          state:
            status === 409 ? "conflict" : status === 401 || status === 403 ? "revoked" : "error",
          message: error instanceof Error ? error.message : "The lesson is unavailable.",
        });
      });
    return () => {
      abort.abort();
      // Leaving this lesson (another lesson, another tab): save its changes now.
      void saves.flush(`${courseId}/${lessonId}`);
    };
  }, [courseId, lessonId, saves, restored]);

  const change = useCallback((next: (current: AnySlide[]) => AnySlide[]) => {
    setOpen(
      (current) =>
        current && { ...current, slides: next(current.slides), dirty: current.dirty + 1 },
    );
  }, []);
  // Every change goes to the lesson's saves, which save it shortly.
  useEffect(() => {
    if (dirty && slides) saves.change(courseId, lessonId, slides, title);
  }, [dirty, slides, courseId, lessonId, title, saves]);

  const current = slides?.find((slide) => slide.key === selected) ?? null;
  const update = (next: (slide: Slide) => Slide) =>
    change((list) =>
      list.map((slide) => (slide.key === selected && slide.layout ? next(slide) : slide)),
    );
  return {
    ready: Boolean(draft && slides),
    slides: slides ?? [],
    current,
    select: setSelected,
    add() {
      const slide = blankSlide();
      change((list) => [...list, slide]);
      setSelected(slide.key);
    },
    layout(layout: Layout) {
      update((slide) => withLayout(slide, layout));
    },
    text(label: string, value: string) {
      update((slide) => ({ ...slide, text: { ...slide.text, [label]: value } }));
    },
    alt(value: string) {
      update((slide) =>
        slide.image ? { ...slide, image: { ...slide.image, alt: value } } : slide,
      );
    },
    /** Uploads an image into this lesson's editing session and places it in the slide. */
    async image(file: File) {
      if (!draft) return;
      const form = new FormData();
      form.set("file", file);
      form.set("field", JSON.stringify({ type: "image" }));
      form.set("contentId", lessonId);
      reportRef.current({ upload: "started" });
      try {
        const uploaded = await lessonJson<SlideImage["file"]>(
          await fetch(`${ROOT}${encodeURIComponent(draft)}/ajax?action=files`, {
            method: "POST",
            body: form,
            cache: "no-store",
          }),
        );
        update((slide) => ({
          ...slide,
          image: { file: uploaded, alt: slide.image?.alt ?? "" },
        }));
        reportRef.current({ upload: "done" });
      } catch (error) {
        reportRef.current({
          upload: "failed",
          message: error instanceof Error ? error.message : "Image upload failed.",
        });
      }
    },
    /** Where the editing session serves an image of this lesson: saved images, and new uploads
     * until the next save moves them into the lesson. */
    imageUrl(path: string) {
      return `${ROOT}${encodeURIComponent(draft)}/content/${encodeURIComponent(lessonId)}/${path.replace(/#tmp$/, "")}`;
    },
  };
}
export type SlideBuilder = ReturnType<typeof useSlideBuilder>;

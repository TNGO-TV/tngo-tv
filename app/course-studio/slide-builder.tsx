"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  blankSlide,
  presentationParams,
  slidesFrom,
  withLayout,
  type AnySlide,
  type Layout,
  type Slide,
  type SlideImage,
} from "./slide-model";
import type { EditorSession } from "./studio-frames";

type Report = (next: Partial<EditorSession>) => void;
const ROOT = "/api/academy-studio/h5p/";
class LessonError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
async function json<T>(response: Response): Promise<T> {
  const result = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok)
    throw new LessonError(result.message || "The lesson is unavailable.", response.status);
  return result;
}

/** One slide lesson in the builder: its editing session (an H5P draft of the lesson, as the
 * lesson player stores it), its slides, and saving. Every change is saved shortly after it is
 * made, then queued for TNGO's content check as before; nothing else changes when the lesson
 * goes public. */
export function useSlideBuilder(
  /** The open slide lesson, or null when the open lesson is not a slide lesson. */
  lesson: { courseId: string; lessonId: string; title: string } | null,
  report: Report,
) {
  const courseId = lesson?.courseId ?? "",
    lessonId = lesson?.lessonId ?? "",
    title = lesson?.title ?? "";
  // The open lesson's session; another lesson's session is never shown or saved.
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
  // Each editing session's last saved parameters and version, by draft.
  const saved = useRef(new Map<string, { params: Record<string, unknown>; etag: string | null }>());
  const queue = useRef(Promise.resolve());
  const reportRef = useRef(report);
  useEffect(() => {
    reportRef.current = report;
  });
  const fail = useCallback((error: unknown) => {
    const status = error instanceof LessonError ? error.status : 0;
    const message = error instanceof Error ? error.message : "The lesson is unavailable.";
    reportRef.current({
      state: status === 409 ? "conflict" : status === 401 || status === 403 ? "revoked" : "error",
      message,
    });
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    if (!courseId || !lessonId) return;
    void (async () => {
      const { id, saved: stored } = await json<{ id: string; saved?: boolean }>(
        await fetch(ROOT + "drafts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ courseId, lessonId }),
          cache: "no-store",
          signal: abort.signal,
        }),
      );
      let params: Record<string, unknown> = {},
        etag: string | null = null;
      if (stored) {
        const read = await fetch(`${ROOT}${encodeURIComponent(id)}/params/${lessonId}`, {
          cache: "no-store",
          signal: abort.signal,
        });
        const data = await json<{ params: { params: Record<string, unknown> } }>(read);
        params = data.params.params;
        etag = read.headers.get("etag");
      }
      saved.current.set(id, { params, etag });
      const loaded = slidesFrom(params);
      setOpen({
        key: `${courseId}/${lessonId}`,
        draft: id,
        slides: loaded,
        selected: loaded[0]?.key ?? "",
        dirty: 0,
      });
    })().catch((error) => {
      if (!abort.signal.aborted) fail(error);
    });
    return () => abort.abort();
  }, [courseId, lessonId, fail]);

  const change = useCallback((next: (current: AnySlide[]) => AnySlide[]) => {
    setOpen(
      (current) =>
        current && { ...current, slides: next(current.slides), dirty: current.dirty + 1 },
    );
  }, []);

  // Save shortly after the last change; saves run one at a time, each on the version the
  // previous save returned.
  useEffect(() => {
    if (!dirty || !draft || !slides) return;
    const timer = setTimeout(() => {
      const snapshot = slides;
      queue.current = queue.current.then(async () => {
        try {
          const base = `${ROOT}${encodeURIComponent(draft)}/`;
          const last = saved.current.get(draft) ?? { params: {}, etag: null };
          const params = presentationParams(last.params, snapshot);
          const version: Record<string, string> = last.etag
            ? { "if-match": last.etag }
            : { "if-none-match": "*" };
          const response = await fetch(base + "save", {
            method: "POST",
            headers: { "content-type": "application/json", ...version },
            body: JSON.stringify({ params, metadata: { title } }),
            cache: "no-store",
          });
          await json(response);
          const etag = response.headers.get("etag");
          saved.current.set(draft, { params, etag });
          if (etag)
            await json(
              await fetch(base + "submit", {
                method: "POST",
                headers: { "content-type": "application/json", "if-match": etag },
                body: "{}",
                cache: "no-store",
              }),
            );
          reportRef.current({ state: "saved", message: "" });
        } catch (error) {
          fail(error);
        }
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [dirty, draft, slides, title, fail]);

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
        const uploaded = await json<SlideImage["file"]>(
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

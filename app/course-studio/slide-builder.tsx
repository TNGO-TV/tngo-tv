"use client";
import { lessonJson } from "./lesson-saves";
import { useLessonDraft, type OpenLesson, type Report } from "./lesson-draft";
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

const ROOT = "/api/academy-studio/h5p/";
const SLIDES = { build: presentationParams, read: slidesFrom };
const items = (slides: AnySlide[]) => slides;

/** One slide lesson in the builder: its slides, the selected slide and its image uploads
 * (saving and the editing session: lesson-draft.tsx). */
export function useSlideBuilder(lesson: OpenLesson, report: Report) {
  const lessonId = lesson?.lessonId ?? "";
  const {
    draft,
    value: slides,
    selected,
    select: setSelected,
    change,
    reportRef,
    retry,
  } = useLessonDraft<AnySlide[]>(lesson, report, SLIDES, items);
  const current = slides?.find((slide) => slide.key === selected) ?? null;
  const update = (next: (slide: Slide) => Slide) =>
    change((list) =>
      list.map((slide) => (slide.key === selected && slide.layout ? next(slide) : slide)),
    );
  return {
    retry,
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
          await fetch(`${ROOT}${encodeURIComponent(draft)}/image`, {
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

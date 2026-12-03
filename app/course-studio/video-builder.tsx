"use client";
import { useLessonDraft, type OpenLesson, type Report } from "./lesson-draft";
import { QUESTIONS, blankQuestion, complete, questionEdits, type Question } from "./quiz-model";
import {
  videoFrom,
  videoParams,
  type VideoLesson,
  type Hotspot,
  type Chapter,
} from "./video-model";

const VIDEO = { build: videoParams, read: videoFrom };
const items = (lesson: VideoLesson) => [
  ...lesson.questions,
  ...lesson.hotspots,
  ...lesson.chapters,
];

/** One interactive video lesson in the builder: its questions at moments of the video and the
 * selected one (saving and the editing session: lesson-draft.tsx). */
export function useVideoBuilder(lesson: OpenLesson, report: Report) {
  const { draft, value, selected, select, change, retry } = useLessonDraft<VideoLesson>(
    lesson,
    report,
    VIDEO,
    items,
  );
  const questions = value?.questions ?? [];
  const current = questions.find((item) => item.key === selected) ?? null;
  const update = (next: (question: Question) => Question) =>
    change((video) => ({
      ...video,
      questions: video.questions.map((item) =>
        item.key === selected ? { ...item, question: next(item.question) } : item,
      ),
    }));
  return {
    retry,
    ready: Boolean(draft && value),
    hotspots: value?.hotspots ?? [],
    chapters: value?.chapters ?? [],
    selected,
    hotspot: value?.hotspots.find((item) => item.key === selected),
    chapter: value?.chapters.find((item) => item.key === selected),
    addHotspot(time: number, duration: number) {
      const key = crypto.randomUUID();
      change((v) => ({
        ...v,
        hotspots: [
          ...v.hotspots,
          {
            key,
            label: "Hotspot",
            detail: "Detail card",
            time,
            end: Math.min(time + 5, duration),
            pause: true,
            x: 45,
            y: 40,
            width: 10,
            height: 20,
          },
        ],
      }));
      select(key);
    },
    addChapter(time: number) {
      const key = crypto.randomUUID();
      change((v) => ({
        ...v,
        chapters: [...v.chapters, { key, time, label: "Chapter" }].sort((a, b) => a.time - b.time),
      }));
      select(key);
    },
    updateHotspot(fields: Partial<Omit<Hotspot, "key" | "source">>, key = selected) {
      change((v) => ({
        ...v,
        hotspots: v.hotspots.map((h) => (h.key === key ? { ...h, ...fields } : h)),
      }));
    },
    updateChapter(fields: Partial<Pick<Chapter, "label" | "time">>) {
      change((v) => ({
        ...v,
        chapters: v.chapters
          .map((c) => (c.key === selected ? { ...c, ...fields } : c))
          .sort((a, b) => a.time - b.time),
      }));
    },
    questions,
    current,
    /** Numbers (from 1, in time order) of the questions not saved yet because they are incomplete. */
    incomplete: questions.flatMap((item, index) => (complete(item.question) ? [] : [index + 1])),
    select,
    /** A new question at this moment of the video (seconds). */
    add(time: number) {
      if (questions.length >= QUESTIONS) return;
      const question = blankQuestion();
      change((video) => ({
        ...video,
        questions: [...video.questions, { key: question.key, time, question }].sort(
          (a, b) => a.time - b.time,
        ),
      }));
      select(question.key);
    },
    ...questionEdits(update),
  };
}
export type VideoBuilder = ReturnType<typeof useVideoBuilder>;

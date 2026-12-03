"use client";
import { useLessonDraft, type OpenLesson, type Report } from "./lesson-draft";
import { QUESTIONS, blankQuestion, complete, questionEdits, type Question } from "./quiz-model";
import { videoFrom, videoParams, type VideoLesson } from "./video-model";

const VIDEO = { build: videoParams, read: videoFrom };
const items = (lesson: VideoLesson) => lesson.questions;

/** One interactive video lesson in the builder: its questions at moments of the video and the
 * selected one (saving and the editing session: lesson-draft.tsx). */
export function useVideoBuilder(lesson: OpenLesson, report: Report) {
  const { draft, value, selected, select, change } = useLessonDraft<VideoLesson>(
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
    ready: Boolean(draft && value),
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

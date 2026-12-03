"use client";
import { useLessonDraft, type OpenLesson, type Report } from "./lesson-draft";
import {
  QUESTIONS,
  blankQuestion,
  complete,
  questionEdits,
  questionSetParams,
  quizFrom,
  type Question,
  type Quiz,
} from "./quiz-model";

const QUIZ = { build: questionSetParams, read: quizFrom };
const items = (quiz: Quiz) => quiz.questions;

/** One quiz lesson in the builder: its questions, the selected question and its pass mark
 * (saving and the editing session: lesson-draft.tsx). */
export function useQuizBuilder(lesson: OpenLesson, report: Report) {
  const { draft, value, selected, select, change, retry } = useLessonDraft<Quiz>(
    lesson,
    report,
    QUIZ,
    items,
  );
  const questions = value?.questions ?? [];
  const current = questions.find((question) => question.key === selected) ?? null;
  const update = (next: (question: Question) => Question) =>
    change((quiz) => ({
      ...quiz,
      questions: quiz.questions.map((question) =>
        question.key === selected && question.type ? next(question) : question,
      ),
    }));
  return {
    retry,
    ready: Boolean(draft && value),
    questions,
    current,
    /** The saved pass mark, or null before the lesson has one. */
    passMark: value?.passMark ?? null,
    /** Numbers (from 1) of the questions not saved yet because they are incomplete. */
    incomplete: questions.flatMap((question, index) => (complete(question) ? [] : [index + 1])),
    select,
    add() {
      if (questions.length >= QUESTIONS) return;
      const question = blankQuestion();
      change((quiz) => ({ ...quiz, questions: [...quiz.questions, question] }));
      select(question.key);
    },
    ...questionEdits(update),
    setPassMark(passMark: number) {
      change((quiz) => ({ ...quiz, passMark }));
    },
  };
}
export type QuizBuilder = ReturnType<typeof useQuizBuilder>;

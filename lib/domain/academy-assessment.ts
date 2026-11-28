/** Versioned assessment contract. */
export const quizKinds = [
  "single",
  "multiple",
  "true_false",
  "tap_image",
  "ordering",
  "checkpoint",
] as const;
export type QuizKind = (typeof quizKinds)[number];
export type QuizAnswer = {
  questionId: number;
  answerIds?: number[];
  point?: { x: number; y: number };
};
export type QuizQuestion = {
  id: number;
  title: string;
  kind: QuizKind;
  points: number;
  answers: Array<{ id: number; title: string }>;
  correct?: number[];
  image?: number;
  imageUrl?: string;
  region?: { x: number; y: number; width: number; height: number };
  videoSlideId?: number;
  videoEndpoint?: string;
  timestampMs?: number;
};
export type QuizDefinition = {
  version: 1;
  revision: string;
  policy: { passMark: number; maxAttempts: number };
  questions: QuizQuestion[];
};
export type QuizResult = {
  passed: boolean;
  completed: boolean;
  score: number;
  passMark: number;
  attempts: number;
  points: number;
  totalPoints: number;
  pointsAwarded: number;
  canRetry: boolean;
};
export function quizAnswerComplete(question: QuizQuestion, answer?: QuizAnswer): boolean {
  if (!answer || answer.questionId !== question.id) return false;
  if (question.kind === "tap_image")
    return Boolean(
      answer.point &&
      [answer.point.x, answer.point.y].every(
        (value) => Number.isFinite(value) && value >= 0 && value <= 1,
      ),
    );
  const ids = answer.answerIds;
  if (
    !ids?.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !question.answers.some((item) => item.id === id))
  )
    return false;
  return question.kind === "ordering"
    ? ids.length === question.answers.length
    : question.kind === "multiple" || ids.length === 1;
}
export function isQuizDefinition(value: unknown): value is QuizDefinition {
  if (!value || typeof value !== "object") return false;
  const d = value as QuizDefinition;
  return (
    d.version === 1 &&
    typeof d.revision === "string" &&
    /^[a-f0-9]{64}$/.test(d.revision) &&
    Boolean(d.policy) &&
    Number.isFinite(d.policy.passMark) &&
    d.policy.passMark > 0 &&
    d.policy.passMark <= 100 &&
    Number.isInteger(d.policy.maxAttempts) &&
    d.policy.maxAttempts >= 0 &&
    d.policy.maxAttempts <= 1000 &&
    Array.isArray(d.questions) &&
    d.questions.length <= 100 &&
    new Set(d.questions.map((q) => q?.id)).size === d.questions.length &&
    d.questions.every(
      (q) =>
        Boolean(q) &&
        typeof q === "object" &&
        Number.isSafeInteger(q.id) &&
        typeof q.title === "string" &&
        quizKinds.includes(q.kind) &&
        Number.isInteger(q.points) &&
        q.points > 0 &&
        q.points <= 1000 &&
        Array.isArray(q.answers) &&
        q.answers.every(
          (a) =>
            Boolean(a) &&
            typeof a === "object" &&
            Number.isSafeInteger(a.id) &&
            typeof a.title === "string",
        ),
    )
  );
}

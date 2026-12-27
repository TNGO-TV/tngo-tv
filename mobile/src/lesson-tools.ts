import {
  isLessonPair,
  isResourceId,
  courseIdSource,
  lessonIdSource,
} from "./academy-identifiers.ts";
import { AppError } from "./contracts.ts";
import { object, text } from "./site-data.ts";
import {
  isLessonFilePath,
  isPreviewFilePath,
  type LessonFile,
  type createTransport,
} from "./transport.ts";
import { SITE } from "./runtime.ts";

export type Api = ReturnType<typeof createTransport>;
export type Note = {
  id: string;
  kind: "note" | "bookmark";
  timestampMs: number;
  body: string;
  version: number;
};
export type Cue = { start: number; end: number; text: string };
export type Forum = {
  available: boolean;
  submitted: boolean;
  posts: { id: number; title: string; text: string }[];
};
export type Resource = { id: number | string; name: string; href: string; file: boolean };
export type QuizAnswer = {
  questionId: number;
  answerIds?: number[];
  point?: { x: number; y: number };
};
export type QuizQuestion = {
  id: number;
  title: string;
  kind: "single" | "multiple" | "true_false" | "tap_image" | "ordering" | "checkpoint";
  answers: { id: number; title: string }[];
  imagePath?: string;
  videoLessonId?: string;
  timestampMs?: number;
};
export type Assessment = {
  revision: string;
  policy: { passMark: number; maxAttempts: number };
  questions: QuizQuestion[];
};
export type QuizResult = {
  passed: boolean;
  completed: boolean;
  canRetry: boolean;
  score: number;
  passMark: number;
  attempts: number;
  points: number;
  totalPoints: number;
  pointsAwarded: number;
};
export type LessonContent = {
  article: string | null;
  resources: Resource[];
  assessment: Assessment | null;
  chapters: { id: string; title: string; seconds: number }[];
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function invalid(): never {
  throw new AppError("INVALID_RESPONSE");
}
function number(value: unknown, max = Number.MAX_SAFE_INTEGER, integer = true): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > max ||
    (integer && !Number.isSafeInteger(value))
  )
    invalid();
  return value;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) invalid();
  return value;
}
function string(value: unknown): string {
  if (typeof value !== "string") invalid();
  return value;
}
export function lessonBase(courseId: string, lessonId: string) {
  if (!isLessonPair(courseId, lessonId)) invalid();
  return `/api/academy/learner/courses/${courseId}/lessons/${lessonId}`;
}
export function previewBase(courseId: string, lessonId: string) {
  lessonBase(courseId, lessonId);
  return `/api/academy/courses/${courseId}/preview/${lessonId}`;
}
export function resourceHref(value: unknown, base: string): { href: string; file: boolean } {
  const raw = string(value),
    url = new URL(raw, SITE);
  if (url.origin === SITE) {
    const href = url.pathname + url.search;
    if (
      (!isLessonFilePath(href) && !isPreviewFilePath(href)) ||
      !href.startsWith(`${base}/file?resource=`) ||
      url.hash ||
      url.username ||
      url.password
    )
      invalid();
    return { href, file: true };
  }
  if (!raw.startsWith("https://") || url.protocol !== "https:" || url.username || url.password)
    invalid();
  return { href: url.href, file: false };
}
function assessment(value: unknown, courseId: string, preview: boolean): Assessment | null {
  if (value == null) return null;
  const data = object(value),
    policy = object(data.policy);
  if (data.version !== 1 || !/^[a-f0-9]{64}$/.test(string(data.revision))) invalid();
  const questions = list(data.questions).map((entry): QuizQuestion => {
    const q = object(entry),
      kind = string(q.kind);
    if (!["single", "multiple", "true_false", "tap_image", "ordering", "checkpoint"].includes(kind))
      invalid();
    const answers = list(q.answers).map((entry) => {
      const a = object(entry);
      return { id: number(a.id), title: string(a.title) };
    });
    if (new Set(answers.map((a) => a.id)).size !== answers.length) invalid();
    let imagePath: string | undefined, videoLessonId: string | undefined;
    if (q.imageUrl !== undefined) {
      imagePath = string(q.imageUrl);
      const scoped = preview
        ? isPreviewFilePath(imagePath) &&
          imagePath.startsWith(`/api/academy/courses/${courseId}/preview/`)
        : isLessonFilePath(imagePath) &&
          imagePath.startsWith(`/api/academy/learner/courses/${courseId}/lessons/`);
      if (!scoped || imagePath.includes("?")) invalid();
    }
    if (q.videoEndpoint !== undefined) {
      const match = (
        preview
          ? new RegExp(`^/api/academy/courses/(${courseIdSource})/preview/(${lessonIdSource})$`)
          : new RegExp(
              `^/api/academy/learner/courses/(${courseIdSource})/lessons/(${lessonIdSource})/playback$`,
            )
      ).exec(string(q.videoEndpoint));
      if (!match || match[1] !== courseId || !isLessonPair(match[1], match[2])) invalid();
      videoLessonId = match[2];
    }
    return {
      id: number(q.id),
      title: string(q.title),
      kind: kind as QuizQuestion["kind"],
      answers,
      imagePath,
      videoLessonId,
      timestampMs: q.timestampMs === undefined ? undefined : number(q.timestampMs, 86400000),
    };
  });
  if (questions.length > 100 || new Set(questions.map((q) => q.id)).size !== questions.length)
    invalid();
  const passMark = number(policy.passMark, 100, false);
  if (passMark <= 0) invalid();
  return {
    revision: string(data.revision),
    policy: { passMark, maxAttempts: number(policy.maxAttempts, 1000) },
    questions,
  };
}
export function parseLessonContent(
  value: unknown,
  courseId: string,
  lessonId: string,
  preview = false,
): LessonContent {
  const data = object(value),
    base = preview ? previewBase(courseId, lessonId) : lessonBase(courseId, lessonId);
  return {
    article: data.article == null ? null : string(data.article),
    resources: list(data.resources).map((entry) => {
      const r = object(entry);
      if (!isResourceId(r.id)) invalid();
      return { id: r.id, name: string(r.name), ...resourceHref(r.href, base) };
    }),
    assessment: assessment(data.assessment, courseId, preview),
    chapters: list(data.interactions).flatMap((entry) => {
      const item = object(entry);
      if (item.kind !== "chapter") return [];
      const payload = object(item.payload);
      return text(payload.title)
        ? [
            {
              id: string(item.id),
              title: string(payload.title),
              seconds: number(item.startMs, 86400000) / 1000,
            },
          ]
        : [];
    }),
  };
}
export function parseNotes(value: unknown): Note[] {
  return list(object(value).notes).map((entry) => {
    const n = object(entry);
    if (!uuid.test(string(n.id)) || !["note", "bookmark"].includes(string(n.kind))) invalid();
    return {
      id: string(n.id),
      kind: n.kind as Note["kind"],
      timestampMs: number(n.timestampMs, 86400000),
      body: string(n.body),
      version: number(n.version),
    };
  });
}
export const LESSON_NOTE_MAX_BYTES = 10_000;
const utf8Encoder = new TextEncoder();
export function utf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).byteLength;
}
export function parseCues(value: unknown): Cue[] {
  return list(object(value).cues).map((entry) => {
    const c = object(entry),
      start = number(c.start, 86400, false),
      end = number(c.end, 86400, false);
    if (end <= start) invalid();
    return { start, end, text: string(c.text) };
  });
}
export function parseCaptionTrack(value: unknown): {
  revision: string | null;
  language: string | null;
  assetId: string | null;
  cues: Cue[];
} {
  const data = object(value);
  return {
    revision:
      typeof data.revision === "string" && data.revision.trim() ? data.revision.trim() : null,
    language:
      typeof data.language === "string" && data.language.trim() ? data.language.trim() : null,
    assetId: typeof data.assetId === "string" && data.assetId.trim() ? data.assetId.trim() : null,
    cues: parseCues(data),
  };
}
export function parseForum(value: unknown): Forum {
  const f = object(value);
  if (
    typeof f.available !== "boolean" ||
    (f.submitted !== undefined && typeof f.submitted !== "boolean")
  )
    invalid();
  return {
    available: f.available,
    submitted: f.submitted === true,
    posts: list(f.posts).map((entry) => {
      const p = object(entry);
      return { id: number(p.id), title: string(p.title), text: string(p.text) };
    }),
  };
}
export function parseQuizResult(value: unknown): QuizResult {
  const r = object(value);
  if (
    typeof r.passed !== "boolean" ||
    typeof r.completed !== "boolean" ||
    typeof r.canRetry !== "boolean"
  )
    invalid();
  const passMark = number(r.passMark, 100, false);
  if (passMark <= 0) invalid();
  return {
    passed: r.passed,
    completed: r.completed,
    canRetry: r.canRetry,
    score: number(r.score, 100, false),
    passMark,
    attempts: number(r.attempts),
    points: number(r.points),
    totalPoints: number(r.totalPoints),
    pointsAwarded: number(r.pointsAwarded),
  };
}
export function answerComplete(q: QuizQuestion, a?: QuizAnswer) {
  if (!a || q.id !== a.questionId) return false;
  if (q.kind === "tap_image")
    return !!a.point && [a.point.x, a.point.y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1);
  const ids = a.answerIds;
  return (
    !!ids?.length &&
    new Set(ids).size === ids.length &&
    ids.every((id) => q.answers.some((option) => option.id === id)) &&
    (q.kind === "ordering"
      ? ids.length === q.answers.length
      : q.kind === "multiple" || ids.length === 1)
  );
}
export function fetchLessonContent(api: Api, course: string, lesson: string, signal: AbortSignal) {
  return api.request(
    `${lessonBase(course, lesson)}/content`,
    (value) => parseLessonContent(value, course, lesson),
    { signal },
  );
}
export function fetchLessonFile(api: Api, path: string, signal: AbortSignal) {
  return api.request(path, (value) => value as LessonFile, {
    signal,
    response: "file",
    auth: isPreviewFilePath(path) ? "optional" : "required",
  });
}
export function saveAnnotation(api: Api, base: string, note: Note, signal: AbortSignal) {
  const bodyBytes = utf8ByteLength(note.body);
  const jsonBytes = utf8ByteLength(JSON.stringify(note));
  if (
    !uuid.test(note.id) ||
    !["note", "bookmark"].includes(note.kind) ||
    !Number.isSafeInteger(note.timestampMs) ||
    note.timestampMs < 0 ||
    note.timestampMs > 86400000 ||
    note.body.length > LESSON_NOTE_MAX_BYTES ||
    bodyBytes > LESSON_NOTE_MAX_BYTES ||
    jsonBytes > LESSON_NOTE_MAX_BYTES + 1024 ||
    !Number.isSafeInteger(note.version) ||
    note.version < 0
  )
    throw new AppError("INVALID_RESPONSE");
  return api.request(`${base}/notes`, parseNotes, { body: note, idempotencyKey: note.id, signal });
}
export function postQuestion(
  api: Api,
  base: string,
  question: string,
  timestampMs: number,
  requestKey: string,
  signal: AbortSignal,
) {
  const trimmed = question.trim();
  if (
    !trimmed ||
    trimmed.length > LESSON_NOTE_MAX_BYTES ||
    utf8ByteLength(trimmed) > LESSON_NOTE_MAX_BYTES ||
    !Number.isSafeInteger(timestampMs) ||
    timestampMs < 0 ||
    timestampMs > 86400000
  )
    throw new AppError("INVALID_RESPONSE");
  return api.request(`${base}/forum`, parseForum, {
    body: { question: trimmed, timestampMs },
    idempotencyKey: requestKey,
    signal,
  });
}
export function quizSubmission(
  definition: Assessment,
  answers: Record<number, QuizAnswer>,
  requestKey: string,
) {
  if (
    !uuid.test(requestKey) ||
    !definition.questions.length ||
    definition.questions.some((q) => !answerComplete(q, answers[q.id]))
  )
    throw new AppError("INVALID_RESPONSE");
  return {
    revision: definition.revision,
    requestKey,
    answers: definition.questions.map((q) => ({
      ...answers[q.id],
      answerIds: answers[q.id].answerIds?.slice(),
      point: answers[q.id].point ? { ...answers[q.id].point } : undefined,
    })),
  };
}
export function submitAssessment(
  api: Api,
  base: string,
  submission: ReturnType<typeof quizSubmission>,
  signal: AbortSignal,
) {
  return api.request(`${base}/content`, parseQuizResult, {
    body: submission,
    idempotencyKey: submission.requestKey,
    signal,
    auth: new RegExp(`^/api/academy/courses/${courseIdSource}/preview/${lessonIdSource}$`).test(
      base,
    )
      ? "optional"
      : "required",
  });
}
export const timeLabel = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

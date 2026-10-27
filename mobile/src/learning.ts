import { isCourseId, isLessonPair } from "./academy-identifiers.ts";
import { AppError } from "./contracts.ts";
import { object, realTitle, text } from "./site-data.ts";
import { parseManifest } from "./catalogue.ts";
import type { createTransport } from "./transport.ts";

type Api = ReturnType<typeof createTransport>;
export type Lesson = {
  id: string; title: string; description: string; type: string;
  durationMs: number | null; playable: boolean; available: boolean; completed: boolean;
};
export type LearnerCourse = {
  id: string; title: string; summary: string; description: string; instructor: string;
  channel: string; outcomes: string[]; requirements: string;
  modules: { id: string; title: string; lessons: Lesson[] }[];
  enrollment: { id: string; status: "active" | "completed"; percent: number };
};
function identifier(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(value)) throw new AppError("INVALID_RESPONSE");
  return value;
}
function title(value: unknown): string {
  if (!realTitle(value)) throw new AppError("INVALID_RESPONSE");
  return text(value);
}
export function learnerPath(id: string) {
  return `/api/academy/learner/courses/${identifier(id)}`;
}
/** Shared PR #36 enrolled-course response; a catalogue record is never proof of ownership. */
export function parseLearnerCourse(value: unknown): LearnerCourse {
  const payload = object(value), course = object(payload.course), enrollment = object(payload.enrollment);
  if (!Array.isArray(course.modules) || !["active", "completed"].includes(String(enrollment.status)) ||
      typeof enrollment.progressPercent !== "number" || !Number.isFinite(enrollment.progressPercent) ||
      enrollment.progressPercent < 0 || enrollment.progressPercent > 100) throw new AppError("INVALID_RESPONSE");
  const ids = new Set<string>();
  const modules = course.modules.map((value) => {
    const section = object(value);
    if (!Array.isArray(section.lessons)) throw new AppError("INVALID_RESPONSE");
    return { id: identifier(section.id), title: title(section.title), lessons: section.lessons.map((value) => {
      const lesson = object(value), progress = object(lesson.progress), id = identifier(lesson.id);
      if (ids.has(id) || !["not_started", "in_progress", "completed"].includes(String(progress.status)))
        throw new AppError("INVALID_RESPONSE");
      ids.add(id);
      return {
        id, title: title(lesson.title), description: text(lesson.description), type: text(lesson.lessonType),
        durationMs: typeof lesson.durationMs === "number" && Number.isFinite(lesson.durationMs) && lesson.durationMs > 0 ? lesson.durationMs : null,
        playable: lesson.lessonType === "video" && lesson.playback !== null && lesson.playback !== undefined && object(lesson.playback).status === "request_required",
        available: lesson.lessonType === "video" ? lesson.playback != null && object(lesson.playback).status === "request_required"
          : isCourseId(course.id) && ["article", "document", "slides", "infographic", "quiz", "file", "download"].includes(String(lesson.lessonType)),
        completed: progress.status === "completed",
      };
    }) };
  });
  return {
    id: identifier(course.id), title: title(course.title), summary: text(course.shortDescription),
    description: text(course.description), instructor: text(course.instructorName), channel: text(course.academyChannelName),
    outcomes: Array.isArray(course.outcomes) ? course.outcomes.filter((item): item is string => typeof item === "string" && realTitle(item)) : [],
    requirements: text(course.prerequisites), modules,
    enrollment: { id: identifier(enrollment.id), status: enrollment.status as "active" | "completed", percent: enrollment.progressPercent },
  };
}
export async function loadLearnerCourse(api: Api, id: string, signal: AbortSignal) {
  const course = await api.request(learnerPath(id), parseLearnerCourse, { signal });
  if (course.id !== id) throw new AppError("INVALID_RESPONSE");
  return course;
}
export function parseLessonManifest(value: unknown) {
  const payload = object(value);
  // PR #36 Odoo playback returns manifestUrl; older shared playback also has kind.
  const manifest = parseManifest({ ...payload, kind: "stream_hls" });
  if (new URL(manifest).hostname !== "stream.mux.com") throw new AppError("INVALID_RESPONSE");
  return manifest;
}
export async function loadLesson(api: Api, courseId: string, lessonId: string, signal: AbortSignal) {
  const course = await loadLearnerCourse(api, courseId, signal);
  const lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.id === identifier(lessonId));
  if (!lesson || !lesson.available) throw new AppError("NOT_FOUND");
  const manifest = lesson.playable ? await api.request(`${learnerPath(courseId)}/lessons/${identifier(lessonId)}/playback`, parseLessonManifest, { signal }) : null;
  return { course, lesson, manifest };
}
export async function completeLesson(api: Api, course: LearnerCourse, lessonId: string, signal: AbortSignal) {
  const lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId);
  if (!isLessonPair(course.id, lessonId) || !lesson || !lesson.available || lesson.type === "quiz" || lesson.completed) throw new AppError("FORBIDDEN");
  await api.request("/api/academy/odoo/progress", (value) => {
    const result = object(value);
    if (course.id.startsWith("course_")) {
      const progress = object(result.progress);
      if (progress.status !== "completed" || progress.percent !== 100 || !Number.isSafeInteger(progress.version) || Number(progress.version) < 0 || !["active", "completed"].includes(String(result.enrollmentStatus))) throw new AppError("INVALID_RESPONSE");
    } else if (result.ok !== true) throw new AppError("INVALID_RESPONSE");
    return true;
  }, { method: "POST", body: { courseId: course.id, lessonId }, idempotencyKey: `${course.id}-${lessonId}-complete`, signal });
  // The shared server remains the authority. Never mark local progress complete on a write alone.
  return loadLearnerCourse(api, course.id, signal);
}

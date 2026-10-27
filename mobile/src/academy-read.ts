import { isCourseId, isLessonPair, isEnrollmentId, isSectionId } from "./academy-identifiers.ts";
import { AppError } from "./contracts.ts";
import { object, realTitle, siteImage, text } from "./site-data.ts";
import { loadLearnerCourse, parseLessonManifest } from "./learning.ts";
import { parseLessonContent, previewBase } from "./lesson-tools.ts";
import type { createTransport } from "./transport.ts";

type Api = ReturnType<typeof createTransport>;
export type CourseSummary = {
  id: string; slug: string; title: string; summary: string; description: string; level: string;
  accessModel: "free" | "paid"; priceMinor: number | null; currency: string | null; minutes: number | null;
  lessonCount: number; instructor: string; channel: string; channelSlug: string; cover: string | null; testCheckoutAvailable: boolean;
};
export type LibraryCourse = CourseSummary & { enrollmentId: string; enrollmentStatus: "active" | "completed"; percent: number };
export type PublicLesson = { id: string; title: string; description: string; type: string; durationMs: number | null; preview: boolean; intro: boolean; requiresSignIn: boolean; position: number };
export type PublicCourse = CourseSummary & {
  outcomes: string[]; audience: string; requirements: string; essentials: string; recommendedTools: string;
  reviews: { id: string; rating: number; feedback: string; author: string }[]; faq: { question: string; answer: string }[];
  modules: { id: string; title: string; lessons: PublicLesson[] }[];
};
function invalid(): never { throw new AppError("INVALID_RESPONSE"); }
function array(value: unknown): unknown[] { if (!Array.isArray(value)) invalid(); return value; }
function number(value: unknown, max = Number.MAX_SAFE_INTEGER, integer = true) { if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > max || (integer && !Number.isSafeInteger(value))) invalid(); return value; }
export function coursePath(id: string) {
  if (!isCourseId(id)) invalid();
  return `/api/academy/courses/${id}`;
}
function summary(value: unknown): CourseSummary {
  const c = object(value), id = text(c.id); coursePath(id);
  if (!/^[a-z0-9-]{1,160}$/.test(text(c.slug)) || !realTitle(c.title) || !["free", "paid"].includes(text(c.accessModel))) invalid();
  const cover = text(c.coverUrl);
  return { id, slug: text(c.slug), title: text(c.title), summary: text(c.shortDescription), description: text(c.description), level: text(c.level),
    accessModel: c.accessModel as "free" | "paid", priceMinor: c.priceMinor == null ? null : number(c.priceMinor), currency: /^[A-Z]{3}$/.test(text(c.currency)) ? text(c.currency) : null,
    minutes: c.estimatedDurationMinutes == null ? null : number(c.estimatedDurationMinutes, Number.MAX_SAFE_INTEGER, false), lessonCount: number(c.lessonCount),
    instructor: text(c.instructorName), channel: text(c.academyChannelName), channelSlug: text(c.academyChannelSlug),
    cover: (cover === `/api/academy/covers/odoo/${id}` || (id.startsWith("course_") && cover === `/api/academy/covers/${text(c.slug)}`)) ? siteImage(cover) : null, testCheckoutAvailable: c.testCheckoutAvailable === true };
}
export function parseLibrary(value: unknown): LibraryCourse[] {
  const seen = new Set<string>();
  return array(object(value).courses).map((entry) => {
    const c = object(entry), course = summary(c), enrollmentId = text(c.enrollmentId);
    if (seen.has(course.id) || !isEnrollmentId(enrollmentId) || !["active", "completed"].includes(text(c.enrollmentStatus))) invalid();
    seen.add(course.id);
    return { ...course, enrollmentId, enrollmentStatus: c.enrollmentStatus as "active" | "completed", percent: number(c.progressPercent, 100, false) };
  });
}
export function parsePublicCourse(value: unknown): PublicCourse {
  const c = object(object(value).course), course = summary(c), seen = new Set<string>();
  const modules = array(c.modules).map((entry) => {
    const m = object(entry); if (!isSectionId(text(m.id), course.id) || !realTitle(m.title)) invalid();
    return { id: text(m.id), title: text(m.title), position: m.id === `outline_${course.id}` && m.position === -1 ? -1 : number(m.position), lessons: array(m.lessons).map((entry): PublicLesson => {
      const l = object(entry), id = text(l.id);
      if (!isLessonPair(course.id, id) || seen.has(id) || !realTitle(l.title) || [l.previewAvailable, l.isIntro, l.requiresSignIn].some((value) => typeof value !== "boolean")) invalid();
      seen.add(id);
      return { id, title: text(l.title), description: text(l.description), type: text(l.lessonType), durationMs: l.durationMs == null ? null : number(l.durationMs), preview: l.previewAvailable as boolean, intro: l.isIntro as boolean, requiresSignIn: l.requiresSignIn as boolean, position: number(l.position) };
    }).sort((a, b) => a.position - b.position) };
  }).sort((a, b) => a.position - b.position);
  return { ...course, modules,
    outcomes: array(c.outcomes).filter((value): value is string => typeof value === "string" && realTitle(value)), audience: text(c.audience), requirements: text(c.prerequisites), essentials: text(c.essentials), recommendedTools: text(c.recommendedTools),
    reviews: array(c.reviews).map((entry) => { const r = object(entry); return { id: text(r.id), rating: number(r.rating, 5, false), feedback: text(r.feedback), author: text(r.author) }; }),
    faq: array(c.faq).flatMap((entry) => { const f = object(entry); return realTitle(f.question) && text(f.answer) ? [{ question: text(f.question), answer: text(f.answer) }] : []; }) };
}
export async function loadPublicCourse(api: Api, id: string, signal: AbortSignal) {
  const course = await api.request(coursePath(id), parsePublicCourse, { signal, auth: "optional" });
  if (course.id !== id) invalid(); return course;
}
export async function nextOwnedLesson(api: Api, id: string, signal: AbortSignal) {
  const course = await loadLearnerCourse(api, id, signal), lessons = course.modules.flatMap((module) => module.lessons).filter((lesson) => lesson.available);
  return lessons.find((lesson) => !lesson.completed)?.id ?? lessons[0]?.id ?? null;
}
export async function loadPreview(api: Api, courseId: string, lessonId: string, signal: AbortSignal) {
  const course = await loadPublicCourse(api, courseId, signal), lesson = course.modules.flatMap((module) => module.lessons).find((lesson) => lesson.id === lessonId && lesson.preview);
  if (!lesson) throw new AppError("NOT_FOUND");
  const base = previewBase(courseId, lessonId);
  // Metadata is descriptive. The preview handler independently authorizes this exact lesson.
  const manifest = lesson.type === "video" ? await api.request(base, parseLessonManifest, { signal, auth: "optional" }) : null;
  return { course, lesson, manifest, base };
}
export function loadPreviewContent(api: Api, courseId: string, lessonId: string, signal: AbortSignal) {
  return api.request(`${previewBase(courseId, lessonId)}/content`, (value) => parseLessonContent(value, courseId, lessonId, true), { signal, auth: "optional" });
}
export function coursePrice(course: CourseSummary) {
  if (course.accessModel === "free") return "Free";
  if (course.priceMinor == null || !course.currency) return null;
  try { return new Intl.NumberFormat("en", { style: "currency", currency: course.currency }).format(course.priceMinor / 100); } catch { return null; }
}

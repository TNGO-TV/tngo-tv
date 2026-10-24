import { assertOdooTestCopyDb, odooTestCopy, odooTestCopyConfigured } from "../odoo-test-copy";
import { getAcademyOdooConfig } from "./config";
import { getOdooPublishedCourseWithMux, listOdooPublishedCourses } from "./catalogue";
import { parseOdooCourseId } from "./mappers";
import { markSlideCompleted } from "./partners";
import type { LearnerAcademyCourse } from "../academy-public";

export async function learnerPartner(email: string): Promise<number | null> {
  if (!odooTestCopyConfigured() || !email.trim()) return null;
  await assertOdooTestCopyDb();
  const partners = await odooTestCopy<Array<{ id: number }>>("res.partner", "search_read", {
    domain: [["email", "=ilike", email.trim().toLowerCase()], "|", ["company_id", "=", false], ["company_id", "=", getAcademyOdooConfig().companyId]],
    fields: ["id"], limit: 2,
  });
  // An ambiguous email must not disclose a different learner's records.
  return partners.length === 1 ? partners[0].id : null;
}

export type CourseMembership = { id: number; channel_id: [number, string]; member_status: string; completion: number; create_date: string };
export async function learnerMemberships(email: string) {
  const partnerId = await learnerPartner(email);
  if (!partnerId) return { partnerId: null, memberships: [] as CourseMembership[] };
  const memberships = await odooTestCopy<CourseMembership[]>("slide.channel.partner", "search_read", {
    domain: [["partner_id", "=", partnerId], ["member_status", "in", ["joined", "ongoing", "completed"]]],
    fields: ["id", "channel_id", "member_status", "completion", "create_date"], limit: 200,
  });
  return { partnerId, memberships };
}

export async function odooCourseAccess(courseId: string, email: string) {
  const channelId = parseOdooCourseId(courseId);
  if (channelId === null) return null;
  const { memberships } = await learnerMemberships(email);
  const membership = memberships.find((item) => item.channel_id[0] === channelId);
  return membership ? { enrollmentId: `odoo_enroll_${membership.id}`, status: membership.member_status === "completed" ? "completed" as const : "active" as const } : null;
}

export async function odooLearnerLibrary(email: string): Promise<LearnerAcademyCourse[]> {
  const { memberships } = await learnerMemberships(email);
  if (!memberships.length) return [];
  const courses = await listOdooPublishedCourses();
  return courses.flatMap((course) => {
    const membership = memberships.find((item) => item.channel_id[0] === parseOdooCourseId(course.id));
    return membership ? [{ ...course, enrollmentId: `odoo_enroll_${membership.id}`, enrollmentStatus: membership.member_status === "completed" ? "completed" : "active", progressPercent: membership.completion, enrolledAt: membership.create_date }] : [];
  });
}

/** Authorize against Odoo on every request. No local enrolment or progress copy. */
export async function odooLearnerCourse(courseId: string, email: string) {
  const channelId = parseOdooCourseId(courseId);
  if (channelId === null) return null;
  const { partnerId, memberships } = await learnerMemberships(email);
  const membership = memberships.find((item) => item.channel_id[0] === channelId);
  if (!partnerId || !membership) return null;
  const detail = await getOdooPublishedCourseWithMux(courseId, "id");
  if (!detail) return null;
  const progress = await odooTestCopy<Array<{ slide_id: [number, string]; completed: boolean }>>("slide.slide.partner", "search_read", {
    domain: [["partner_id", "=", partnerId], ["channel_id", "=", channelId]], fields: ["slide_id", "completed"], limit: 1000,
  });
  const { backendUrl: _backendUrl, odooChannelId: _channelId, enroll: _enroll, ...course } = detail;
  void _backendUrl; void _channelId; void _enroll;
  return {
    course: { ...course, modules: detail.modules.map((module) => ({ ...module, lessons: module.lessons.map(({ muxPlaybackId, muxAssetId: _asset, ...lesson }) => {
      void _asset;
      const completed = progress.some((row) => `odoo_slide_${row.slide_id[0]}` === lesson.id && row.completed);
      return { ...lesson, articleBody: null, playback: muxPlaybackId ? { status: "request_required" as const } : null,
        progress: { status: completed ? "completed" as const : "not_started" as const, percent: completed ? 100 : 0, version: 0, startedAt: null, completedAt: null } };
    }) })) },
    enrollment: { id: `odoo_enroll_${membership.id}`, status: membership.member_status === "completed" ? "completed" as const : "active" as const, progressPercent: membership.completion, enrolledAt: membership.create_date, completedAt: null, version: 0 },
    commerce: { configured: false, mode: null, paidAccessAvailable: false },
  };
}

export async function completeOdooLearnerLesson(courseId: string, lessonId: string, email: string) {
  const payload = await odooLearnerCourse(courseId, email);
  const lesson = payload?.course.modules.flatMap((module) => module.lessons).find((item) => item.id === lessonId);
  // Quizzes are completed by Odoo's quiz assessment, never by the generic button.
  if (!lesson || lesson.lessonType === "quiz") return false;
  const partnerId = await learnerPartner(email);
  if (!partnerId) return false;
  await markSlideCompleted(partnerId, Number(lessonId.replace("odoo_slide_", "")), parseOdooCourseId(courseId)!);
  return true;
}

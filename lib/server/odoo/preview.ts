import { getOdooPublishedCourseWithMux } from "./catalogue";
import { requireAcademyLearner, AcademyLearnerInputError } from "../academy-learner";
import { odooTestCopy } from "../odoo-test-copy";
import { createAcademyEnquiryLead } from "./crm";
export async function authorizeOdooPreview(request: Request, courseId: string, lessonId: string) {
  const course = await getOdooPublishedCourseWithMux(courseId, "id");
  const lesson = course?.modules.flatMap((module) => module.lessons).find((item) => item.id === lessonId && item.previewAvailable);
  if (!course || !lesson) throw new AcademyLearnerInputError("ACADEMY_LESSON_NOT_FOUND", "Lesson unavailable.", 404);
  if (!lesson.isIntro && lesson.requiresSignIn) {
    const auth = await requireAcademyLearner(request);
    if (auth.response) return { response: auth.response };
    const existing = await odooTestCopy<Array<{ id: number }>>("crm.lead", "search_read", { domain: [["email_from", "=ilike", auth.principal.actor], ["name", "=", `Academy enquiry — ${course.title}`]], fields: ["id"], limit: 1 });
    if (!existing.length) await createAcademyEnquiryLead({ name: auth.principal.actor, email: auth.principal.actor, courseTitle: course.title });
  }
  return { course, lesson, slideId: Number(lessonId.replace("odoo_slide_", "")) };
}

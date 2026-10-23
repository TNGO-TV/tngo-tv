import { odooTestCopy } from "../odoo-test-copy";
import { authorizeOdooLesson } from "./lesson-tools";
import { learnerPartner } from "./learning";
import { AcademyLearnerInputError } from "../academy-learner";
import { getD1 } from "../../../db";
import { stripHtml } from "./mappers";
import { nativeQuiz, nativeQuizSubmit, assessmentAvailable } from "./assessment";

export async function lessonContent(courseId: string, lessonId: string, email: string) {
  const { slideId, lesson } = await authorizeOdooLesson(courseId, lessonId, email);
  return readAuthorizedLessonContent(courseId, lessonId, slideId, lesson.lessonType, await learnerPartner(email));
}
/** The caller must authorize membership or the native preview policy first. */
export async function readAuthorizedLessonContent(courseId: string, lessonId: string, slideId: number, lessonType: string, partnerId: number | null = null) {
  const resources = await odooTestCopy<Array<{ id: number; name: string; resource_type: string; link: string | false }>>("slide.slide.resource", "search_read", { domain: [["slide_id", "=", slideId]], fields: ["id", "name", "resource_type", "link"], order: "sequence,id", limit: 100 });
  const assessment = lessonType === "quiz" && await assessmentAvailable() ? await nativeQuiz(slideId, partnerId) : null;
  const interactions = (await getD1().prepare("SELECT id, kind, start_ms AS startMs, end_ms AS endMs, payload_json AS payloadJson FROM academy_odoo_interactions WHERE odoo_slide_id=? ORDER BY start_ms LIMIT 200").bind(slideId).all<{ id: string; kind: string; startMs: number; endMs: number; payloadJson: string }>()).results;
  const article = lessonType === "article" ? (await odooTestCopy<Array<{ html_content: string }>>("slide.slide", "search_read", { domain: [["id", "=", slideId]], fields: ["html_content"], limit: 1 }))[0]?.html_content : null;
  return {
    resources: resources.flatMap((resource) => {
      if (resource.resource_type === "file") return [{ id: resource.id, name: resource.name, href: `/api/academy/odoo/lessons/${courseId}/${lessonId}/file?resource=${resource.id}` }];
      try { const url = new URL(String(resource.link)); return url.protocol === "https:" && !url.username && !url.password ? [{ id: resource.id, name: resource.name, href: url.href }] : []; } catch { return []; }
    }),
    assessment: assessment ? { ...assessment, questions: assessment.questions.map((q) => ({ ...q, correct: undefined, region: undefined,
      ...(q.image ? { imageUrl: `/api/academy/odoo/lessons/${courseId}/odoo_slide_${q.image}/file` } : {}),
      ...(q.videoSlideId ? { videoEndpoint: `/api/academy/learner/courses/${courseId}/lessons/odoo_slide_${q.videoSlideId}/playback` } : {}),
    })) } : null,
    questions: assessment?.questions.map(q => ({ id: q.id, title: q.title, answers: q.answers })) ?? [],
    article: article ? stripHtml(article) : null,
    interactions: interactions.map(({ payloadJson, ...interaction }) => ({ ...interaction, payload: JSON.parse(payloadJson) as Record<string, unknown> })),
  };
}

/** A single native transaction owns grading, attempts, monotonic completion and karma. */
export async function submitQuiz(courseId: string, lessonId: string, email: string, input: unknown) {
  const { slideId, lesson } = await authorizeOdooLesson(courseId, lessonId, email);
  if (lesson.lessonType !== "quiz") throw new AcademyLearnerInputError("ACADEMY_QUIZ_INVALID", "Invalid assessment.", 400);
  const partnerId = await learnerPartner(email);
  if (!partnerId) throw new AcademyLearnerInputError("ACADEMY_LESSON_NOT_FOUND", "This lesson is not available.", 404);
  return nativeQuizSubmit(slideId, partnerId, input);
}
/** Native preview grades without writing attempts, progress, points or enrolment. */
export async function gradePreviewQuiz(slideId: number, input: unknown) {
  return nativeQuizSubmit(slideId, null, input);
}

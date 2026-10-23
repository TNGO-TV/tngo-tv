import { odooTestCopy } from "../odoo-test-copy";
import { authorizeOdooLesson } from "./lesson-tools";
import { learnerPartner } from "./learning";
import { AcademyLearnerInputError } from "../academy-learner";
import { getD1 } from "../../../db";
import { stripHtml } from "./mappers";

type Question = { id: number; question: string; sequence: number };
type Answer = { id: number; question_id: [number, string]; text_value: string; is_correct: boolean };
export async function readQuiz(slideId: number) {
  const questions = await odooTestCopy<Question[]>("slide.question", "search_read", { domain: [["slide_id", "=", slideId]], fields: ["id", "question", "sequence"], order: "sequence,id", limit: 100 });
  const answers = questions.length ? await odooTestCopy<Answer[]>("slide.answer", "search_read", { domain: [["question_id", "in", questions.map((question) => question.id)]], fields: ["id", "question_id", "text_value", "is_correct"], order: "sequence,id", limit: 1000 }) : [];
  return { questions, answers };
}
export async function lessonContent(courseId: string, lessonId: string, email: string) {
  const { slideId, lesson } = await authorizeOdooLesson(courseId, lessonId, email);
  return readAuthorizedLessonContent(courseId, lessonId, slideId, lesson.lessonType);
}
/** The caller must authorize membership or the native preview policy first. */
export async function readAuthorizedLessonContent(courseId: string, lessonId: string, slideId: number, lessonType: string) {
  const resources = await odooTestCopy<Array<{ id: number; name: string; resource_type: string; link: string | false }>>("slide.slide.resource", "search_read", { domain: [["slide_id", "=", slideId]], fields: ["id", "name", "resource_type", "link"], order: "sequence,id", limit: 100 });
  const quiz = lessonType === "quiz" ? await readQuiz(slideId) : { questions: [], answers: [] };
  const interactions = (await getD1().prepare("SELECT id, kind, start_ms AS startMs, end_ms AS endMs, payload_json AS payloadJson FROM academy_odoo_interactions WHERE odoo_slide_id=? ORDER BY start_ms LIMIT 200").bind(slideId).all<{ id: string; kind: string; startMs: number; endMs: number; payloadJson: string }>()).results;
  const article = lessonType === "article" ? (await odooTestCopy<Array<{ html_content: string }>>("slide.slide", "search_read", { domain: [["id", "=", slideId]], fields: ["html_content"], limit: 1 }))[0]?.html_content : null;
  return {
    resources: resources.flatMap((resource) => {
      if (resource.resource_type === "file") return [{ id: resource.id, name: resource.name, href: `/api/academy/odoo/lessons/${courseId}/${lessonId}/file?resource=${resource.id}` }];
      try { const url = new URL(String(resource.link)); return url.protocol === "https:" && !url.username && !url.password ? [{ id: resource.id, name: resource.name, href: url.href }] : []; } catch { return []; }
    }),
    questions: quiz.questions.map((question) => ({ id: question.id, title: question.question, answers: quiz.answers.filter((answer) => answer.question_id[0] === question.id).map((answer) => ({ id: answer.id, title: answer.text_value })) })),
    article: article ? stripHtml(article) : null,
    interactions: interactions.map(({ payloadJson, ...interaction }) => ({ ...interaction, payload: JSON.parse(payloadJson) as Record<string, unknown> })),
  };
}

/** Native Odoo eLearning quizzes require one correct answer for every question. */
export async function submitQuiz(courseId: string, lessonId: string, email: string, selected: unknown) {
  const { slideId, lesson } = await authorizeOdooLesson(courseId, lessonId, email);
  if (lesson.lessonType !== "quiz" || !Array.isArray(selected) || selected.length > 100 || !selected.every(Number.isSafeInteger)) throw new AcademyLearnerInputError("ACADEMY_QUIZ_INVALID", "Invalid answers.", 400);
  const { questions, answers } = await readQuiz(slideId);
  const choices = selected.map((id) => answers.find((answer) => answer.id === id));
  if (!questions.length || choices.some((answer) => !answer) || choices.length !== questions.length || questions.some((question) => choices.filter((answer) => answer?.question_id[0] === question.id).length !== 1)) throw new AcademyLearnerInputError("ACADEMY_QUIZ_INCOMPLETE", "Answer each question.", 400);
  const partnerId = await learnerPartner(email);
  if (!partnerId) throw new AcademyLearnerInputError("ACADEMY_LESSON_NOT_FOUND", "This lesson is not available.", 404);
  const correct = choices.filter((answer) => answer?.is_correct).length;
  const passed = correct === questions.length;
  const existing = (await odooTestCopy<Array<{ id: number; completed: boolean; quiz_attempts_count: number }>>("slide.slide.partner", "search_read", { domain: [["slide_id", "=", slideId], ["partner_id", "=", partnerId]], fields: ["id", "completed", "quiz_attempts_count"], limit: 1 }))[0];
  const attempts = (existing?.quiz_attempts_count ?? 0) + 1;
  if (existing) await odooTestCopy("slide.slide.partner", "write", { ids: [existing.id], vals: { completed: existing.completed || passed, quiz_attempts_count: attempts } });
  else await odooTestCopy("slide.slide.partner", "create", { vals_list: [{ partner_id: partnerId, slide_id: slideId, channel_id: Number(courseId.replace("odoo_", "")), completed: passed, quiz_attempts_count: attempts }] });
  return { passed, score: Math.round(correct / questions.length * 100), passMark: 100, attempts };
}

/** Public preview assessment returns a result without granting enrolment or progress. */
export async function gradePreviewQuiz(slideId: number, selected: unknown) {
  if (!Array.isArray(selected) || selected.length > 100 || !selected.every(Number.isSafeInteger)) throw new AcademyLearnerInputError("ACADEMY_QUIZ_INVALID", "Invalid answers.", 400);
  const { questions, answers } = await readQuiz(slideId);
  const choices = selected.map((id) => answers.find((answer) => answer.id === id));
  if (!questions.length || choices.some((answer) => !answer) || choices.length !== questions.length || questions.some((question) => choices.filter((answer) => answer?.question_id[0] === question.id).length !== 1)) throw new AcademyLearnerInputError("ACADEMY_QUIZ_INCOMPLETE", "Answer each question.", 400);
  const correct = choices.filter((answer) => answer?.is_correct).length;
  return { passed: correct === questions.length, score: Math.round(correct / questions.length * 100), passMark: 100, attempts: 0 };
}

import { getD1 } from "../../../db";
import { odooLearnerCourse } from "./learning";
import { AcademyLearnerInputError } from "../academy-learner";

export async function authorizeOdooLesson(courseId: string, lessonId: string, email: string) {
  const payload = await odooLearnerCourse(courseId, email);
  const lesson = payload?.course.modules.flatMap((module) => module.lessons).find((item) => item.id === lessonId);
  if (!lesson) throw new AcademyLearnerInputError("ACADEMY_LESSON_NOT_FOUND", "This lesson is not available.", 404);
  return { lesson, slideId: Number(lessonId.replace("odoo_slide_", "")) };
}
export async function lessonAnnotations(accountUserId: string, slideId: number) {
  return (await getD1().prepare("SELECT id, kind, timestamp_ms AS timestampMs, body, version FROM academy_odoo_annotations WHERE account_user_id=? AND odoo_slide_id=? ORDER BY timestamp_ms,id LIMIT 200").bind(accountUserId, slideId).all()).results;
}
export async function saveLessonAnnotation(accountUserId: string, slideId: number, input: Record<string, unknown>) {
  if (typeof input.id !== "string" || !/^[a-f0-9-]{36}$/i.test(input.id) || !["note", "bookmark"].includes(String(input.kind)) ||
    typeof input.timestampMs !== "number" || !Number.isSafeInteger(input.timestampMs) || input.timestampMs < 0 || input.timestampMs > 86_400_000 ||
    typeof input.body !== "string" || input.body.length > 10000 || typeof input.version !== "number" || !Number.isSafeInteger(input.version) || input.version < 0) {
    throw new AcademyLearnerInputError("ACADEMY_NOTE_INVALID", "Invalid note.", 400);
  }
  const db = getD1();
  if (input.version === 0) {
    const result = await db.prepare("INSERT OR IGNORE INTO academy_odoo_annotations(id,account_user_id,odoo_slide_id,kind,timestamp_ms,body) VALUES(?,?,?,?,?,?)").bind(input.id, accountUserId, slideId, input.kind, input.timestampMs, input.body.trim()).run();
    if (result.meta.changes !== 1) throw new AcademyLearnerInputError("ACADEMY_NOTE_CONFLICT", "Reload your notes before saving.", 409);
  } else {
    const result = await db.prepare("UPDATE academy_odoo_annotations SET body=?,timestamp_ms=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND account_user_id=? AND odoo_slide_id=? AND version=?").bind(input.body.trim(), input.timestampMs, input.id, accountUserId, slideId, input.version).run();
    if (result.meta.changes !== 1) throw new AcademyLearnerInputError("ACADEMY_NOTE_CONFLICT", "Reload your notes before saving.", 409);
  }
  return lessonAnnotations(accountUserId, slideId);
}

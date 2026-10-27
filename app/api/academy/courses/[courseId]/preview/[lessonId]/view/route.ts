import { getD1 } from "../../../../../../../../db";
import { getOdooPublishedCourseWithMux } from "../../../../../../../../lib/server/odoo/catalogue";
import { requireAcademyLearner, readAcademyLearnerJson, academyLearnerError, AcademyLearnerInputError } from "../../../../../../../../lib/server/academy-learner";
import { requireSameOrigin } from "../../../../../../../../lib/server/request";
export async function POST(request: Request, { params }: { params: Promise<{ courseId: string; lessonId: string }> }) {
  const denied = requireSameOrigin(request); if (denied) return denied;
  try {
    const { courseId, lessonId } = await params;
    const course = await getOdooPublishedCourseWithMux(courseId, "id");
    const lesson = course?.modules.flatMap((module) => module.lessons).find((item) => item.id === lessonId && item.previewAvailable);
    if (!lesson || !course) throw new AcademyLearnerInputError("ACADEMY_LESSON_NOT_FOUND", "Lesson unavailable.", 404);
    if (lesson.requiresSignIn && !lesson.isIntro) { const auth = await requireAcademyLearner(request); if (auth.response) return auth.response; }
    const body = await readAcademyLearnerJson<{ id: unknown }>(request, 1024);
    if (typeof body.id !== "string" || !/^[a-f0-9-]{36}$/i.test(body.id)) throw new AcademyLearnerInputError("ACADEMY_VIEW_INVALID", "Invalid view.", 400);
    await getD1().prepare("INSERT OR IGNORE INTO academy_odoo_view_events(id,odoo_channel_id,odoo_slide_id,kind) VALUES(?,?,?,?)").bind(body.id, course.odooChannelId, Number(lesson.id.replace("odoo_slide_", "")), lesson.isIntro ? "intro" : "free_lesson").run();
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return academyLearnerError(error); }
}

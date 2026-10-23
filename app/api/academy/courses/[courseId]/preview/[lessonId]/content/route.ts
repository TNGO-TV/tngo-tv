import { authorizeOdooPreview } from "../../../../../../../../lib/server/odoo/preview";
import { readAuthorizedLessonContent, gradePreviewQuiz } from "../../../../../../../../lib/server/odoo/lesson-content";
import { academyLearnerError, AcademyLearnerInputError, readAcademyLearnerJson } from "../../../../../../../../lib/server/academy-learner";
import { requireSameOrigin } from "../../../../../../../../lib/server/request";
async function handle(request: Request, { params }: { params: Promise<{ courseId: string; lessonId: string }> }, write: boolean) {
  if (write) { const origin = requireSameOrigin(request); if (origin) return origin; }
  try { const { courseId, lessonId } = await params; const access = await authorizeOdooPreview(request, courseId, lessonId); if (access.response) return access.response;
    if (write) { if (access.lesson!.lessonType !== "quiz") throw new AcademyLearnerInputError("ACADEMY_QUIZ_INVALID", "Quiz unavailable.", 400);
      return Response.json(await gradePreviewQuiz(access.slideId!, await readAcademyLearnerJson(request, 32768)), { headers: { "cache-control": "private, no-store" } }); }
    const content = await readAuthorizedLessonContent(courseId, lessonId, access.slideId!, access.lesson!.lessonType);
    const resources = content.resources.map((resource) => ({ ...resource, href: resource.href.startsWith("/api/academy/odoo/lessons/") ? `/api/academy/courses/${courseId}/preview/${lessonId}/file?resource=${resource.id}` : resource.href }));
    const assessment = content.assessment ? { ...content.assessment, questions: content.assessment.questions.map(q => ({ ...q,
      ...(q.image ? { imageUrl: `/api/academy/courses/${courseId}/preview/odoo_slide_${q.image}/file` } : {}),
      ...(q.videoSlideId ? { videoEndpoint: `/api/academy/courses/${courseId}/preview/odoo_slide_${q.videoSlideId}` } : {}),
    })) } : null;
    return Response.json({ ...content, assessment, resources, interactions: [] }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyLearnerError(error); }
}
export const GET = (request: Request, context: { params: Promise<{ courseId: string; lessonId: string }> }) => handle(request, context, false);
export const POST = (request: Request, context: { params: Promise<{ courseId: string; lessonId: string }> }) => handle(request, context, true);

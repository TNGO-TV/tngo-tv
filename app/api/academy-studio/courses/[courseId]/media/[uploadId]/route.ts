import { requireAcademyCourse, readAcademyStudioJson, academyStudioError } from "../../../../../../../lib/server/academy-studio";
import { findAcademyMedia, refreshAcademyMedia, previewAcademyMedia, reviewAcademyMedia, attachAcademyMedia } from "../../../../../../../lib/server/academy-media";
import { requireStudioOwner } from "../../../../../../../lib/server/studio";
import { apiError } from "../../../../../../../lib/server/request";
type Context = { params: Promise<{ courseId: string; uploadId: string }> };
export async function POST(request: Request, context: Context) {
  const { courseId,uploadId } = await context.params;
  const auth = await requireAcademyCourse(request,courseId,"brand_editor",{ sameOrigin:true });
  if (auth.response) return auth.response;
  try {
    const row = await findAcademyMedia(courseId,uploadId);
    if (!row) return apiError("ACADEMY_MEDIA_NOT_FOUND","This course upload was not found.",404);
    const input = await readAcademyStudioJson<Record<string,unknown>>(request);
    let result;
    if (input.action === "refresh") result = { upload: await refreshAcademyMedia(row) };
    else if (input.action === "preview") result = await previewAcademyMedia(row);
    else if (input.action === "attach") result = await attachAcademyMedia(row,auth.principal.actor,Number(input.expectedCourseVersion),Number(input.expectedLessonVersion));
    else if (input.action === "approve" || input.action === "reject") {
      if (input.reviewConfirmed !== true) return apiError("ACADEMY_MEDIA_REVIEW_REQUIRED","Confirm that you reviewed the video and rights declaration.");
      const owner = await requireStudioOwner(request);
      if (owner.response) return owner.response;
      result = await reviewAcademyMedia(row,owner.actor,input.action,typeof input.notes === "string" ? input.notes : "",Number(input.expectedVersion));
    } else return apiError("ACADEMY_MEDIA_ACTION_INVALID","Choose a supported upload action.");
    return Response.json(result,{ headers:{ "cache-control":"private, no-store" } });
  } catch (reason) { return academyStudioError(reason); }
}

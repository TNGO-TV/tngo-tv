import { consumeAcademyLimit } from "../../../../../../lib/server/academy-upload-limits";
import { requireAcademyCourse, academyStudioError } from "../../../../../../lib/server/academy-studio";
import { courseCover, courseCoverResponse, readCoverForm, saveCourseCover } from "../../../../../../lib/server/academy-covers";
import { apiError } from "../../../../../../lib/server/request";
type Context = { params: Promise<{ courseId: string }> };
export async function GET(request: Request, context: Context) {
  const { courseId } = await context.params;
  const auth = await requireAcademyCourse(request,courseId,"brand_viewer");
  if (auth.response) return auth.response;
  try {
    if (new URL(request.url).searchParams.get("image") === "1") return await courseCoverResponse(courseId);
    const cover = await courseCover(courseId);
    return Response.json({cover:cover ? {assetId:cover.assetId,altText:cover.altText,rightsOwner:cover.rightsOwner}:null},{headers:{"cache-control":"private, no-store"}});
  } catch (reason) { return academyStudioError(reason); }
}
export async function POST(request: Request, context: Context) {
  const { courseId } = await context.params;
  const auth = await requireAcademyCourse(request,courseId,"brand_editor",{sameOrigin:true});
  if (auth.response) return auth.response;
  if(auth.course.status !== "draft") return apiError("COURSE_LOCKED","Return the course to draft before changing its cover.",409);
  try {
    await consumeAcademyLimit(`cover:${auth.principal.accountUserId}`,10,3600);
    await consumeAcademyLimit(`cover-course:${courseId}`,5,86400);
    const form = await readCoverForm(request);
    if(Number(form.get("expectedCourseVersion")) !== auth.course.version) return apiError("COURSE_CHANGED","Refresh the course before uploading.",409);
    return Response.json(await saveCourseCover(courseId,auth.principal.actor,auth.principal.accountUserId,auth.course.version,form),{status:201,headers:{"cache-control":"private, no-store"}});
  } catch (reason) { return academyStudioError(reason); }
}

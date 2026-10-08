import { screeningView, type Screening } from "../../../../../../lib/server/academy-moderation";
import { consumeAcademyLimit } from "../../../../../../lib/server/academy-upload-limits";
import { getD1 } from "../../../../../../db";
import { requireAcademyCourse, readAcademyStudioJson, academyStudioError } from "../../../../../../lib/server/academy-studio";
import { academyMediaView, startAcademyMedia, type AcademyMedia } from "../../../../../../lib/server/academy-media";
import { apiError } from "../../../../../../lib/server/request";
type Context = { params: Promise<{ courseId: string }> };
export async function GET(request: Request, context: Context) {
  const { courseId } = await context.params;
  const auth = await requireAcademyCourse(request,courseId,"brand_viewer");
  if (auth.response) return auth.response;
  try {
    const rows = await getD1().prepare("SELECT * FROM academy_media_uploads WHERE organization_id='org_tngo' AND course_id=? ORDER BY created_at DESC LIMIT 100").bind(courseId).all<AcademyMedia>();
    const screenings=await getD1().prepare("SELECT s.* FROM academy_media_screenings s JOIN academy_media_uploads u ON u.id=s.upload_id WHERE u.organization_id='org_tngo' AND u.course_id=?").bind(courseId).all<Screening>();
    const byUpload=new Map(screenings.results.map(s=>[s.upload_id,s]));
    return Response.json({ uploads: rows.results.map((row) => ({...academyMediaView(row),screening:byUpload.has(row.id)?screeningView(byUpload.get(row.id)!):null})) }, { headers: { "cache-control":"private, no-store" } });
  } catch { return apiError("ACADEMY_MEDIA_UNAVAILABLE","Course uploads are temporarily unavailable.",503); }
}
export async function POST(request: Request, context: Context) {
  const { courseId } = await context.params;
  const auth = await requireAcademyCourse(request,courseId,"brand_editor",{ sameOrigin:true });
  if (auth.response) return auth.response;
  if (auth.course.status !== "draft") return apiError("ACADEMY_COURSE_LOCKED","Uploads require a draft course.",409);
  try {
    await consumeAcademyLimit(`reserve:${auth.principal.accountUserId}`,30,600);
    const input = await readAcademyStudioJson<Record<string,unknown>>(request);
    if (Number(input.expectedCourseVersion) !== auth.course.version) return apiError("ACADEMY_COURSE_VERSION_CONFLICT","Refresh the course before uploading.",409);
    return Response.json({ upload: await startAcademyMedia(courseId,auth.principal.actor,auth.principal.accountUserId,auth.course.version,input,new URL(request.url).origin) }, { status:201, headers:{ "cache-control":"private, no-store" } });
  } catch (reason) { return academyStudioError(reason); }
}

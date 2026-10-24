import { requireAcademyStudio, academyStudioError, readAcademyStudioJson, AcademyStudioInputError } from "../../../../lib/server/academy-studio";
import { studioCourses, studioCourse, mutateStudioCourse, studioStudents, studioAnalytics } from "../../../../lib/server/odoo/studio";
async function handle(request: Request, write: boolean) {
  const auth = await requireAcademyStudio(request, { sameOrigin: write });
  if (auth.response) return auth.response;
  try {
    const url = new URL(request.url);
    const rawId = url.searchParams.get("course");
    const id = Number(rawId);
    if (rawId !== null && (!Number.isSafeInteger(id) || id <= 0)) throw new AcademyStudioInputError("ACADEMY_COURSE_INVALID", "Invalid course.", 400);
    const result = write ? await mutateStudioCourse(auth.principal, id, await readAcademyStudioJson<Record<string, unknown>>(request, 262144))
      : !rawId ? { courses: await studioCourses(auth.principal) }
      : url.searchParams.get("view") === "students" ? { students: await studioStudents(auth.principal, id) }
      : url.searchParams.get("view") === "analytics" ? await studioAnalytics(auth.principal, id, url.searchParams.get("from") ?? new Date().toISOString().slice(0, 7) + "-01")
      : await studioCourse(auth.principal, id);
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyStudioError(error); }
}
export const GET = (request: Request) => handle(request, false);
export const POST = (request: Request) => handle(request, true);

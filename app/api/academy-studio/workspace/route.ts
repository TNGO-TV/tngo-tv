import { logError } from "../../../../lib/server/log";
import {
  requireAcademyStudio,
  academyStudioError,
  readAcademyStudioJson,
  AcademyStudioInputError,
} from "../../../../lib/server/academy-studio";
import {
  studioCourses,
  studioCourse,
  mutateStudioCourse,
  studioStudents,
  studioAnalytics,
  createStudioCourse,
} from "../../../../lib/server/academy-d1-studio";
async function handle(request: Request, write: boolean) {
  const auth = await requireAcademyStudio(request, { sameOrigin: write });
  if (auth.response) return auth.response;
  try {
    const url = new URL(request.url);
    const rawId = url.searchParams.get("course");
    const id = rawId ?? "";
    if (rawId !== null && !/^[A-Za-z0-9_-]{1,100}$/.test(id))
      throw new AcademyStudioInputError("ACADEMY_COURSE_INVALID", "Invalid course.", 400);
    const body = write
      ? await readAcademyStudioJson<Record<string, unknown>>(request, 262144)
      : null;
    const result = write
      ? body?.action === "create"
        ? await createStudioCourse(auth.principal, body)
        : await mutateStudioCourse(auth.principal, id, body!)
      : !rawId
        ? { courses: await studioCourses(auth.principal) }
        : url.searchParams.get("view") === "students"
          ? { students: await studioStudents(auth.principal, id) }
          : url.searchParams.get("view") === "analytics"
            ? await studioAnalytics(
                auth.principal,
                id,
                url.searchParams.get("from") ?? new Date().toISOString().slice(0, 7) + "-01",
              )
            : await studioCourse(auth.principal, id);
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    const failureResponse = academyStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("academy.workspace.handle", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
export const GET = (request: Request) => handle(request, false);
export const POST = (request: Request) => handle(request, true);

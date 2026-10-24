import { getPublishedAcademyCourse } from "../../../../../lib/server/academy-source";
import { odooTestCopyConfigured } from "../../../../../lib/server/odoo-test-copy";
import { parseOdooCourseId } from "../../../../../lib/server/odoo/mappers";
import { apiError } from "../../../../../lib/server/request";

/** Published metadata only. Playback still requires the existing preview/access routes. */
export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  let response: Response;
  try {
    const { courseId } = await params;
    const nativeId = parseOdooCourseId(courseId);
    if (nativeId === null || !Number.isSafeInteger(nativeId) || nativeId < 1) {
      response = apiError("ACADEMY_COURSE_NOT_FOUND", "The course was not found.", 404);
    } else if (!odooTestCopyConfigured()) {
      response = apiError("ACADEMY_ODOO_UNAVAILABLE", "Academy is unavailable.", 503);
    } else {
      const course = await getPublishedAcademyCourse(courseId, "id");
      response = course ? Response.json({ course })
        : apiError("ACADEMY_COURSE_NOT_FOUND", "The course was not found.", 404);
    }
  } catch {
    response = apiError("ACADEMY_COURSE_REQUEST_FAILED", "Academy could not load the course.", 500);
  }
  response.headers.set("cache-control", "no-store");
  return response;
}

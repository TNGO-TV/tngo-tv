import { logError } from "../../../../../../lib/server/log";
import { getD1 } from "../../../../../../db";
import {
  requireAcademyLearner,
  readAcademyLearnerJson,
  academyLearnerError,
} from "../../../../../../lib/server/academy-learner";
import { academyFailure, d1CourseAccess } from "../../../../../../lib/server/academy-d1";
export async function POST(request: Request, context: { params: Promise<{ courseId: string }> }) {
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const { courseId } = await context.params;
    const access = await d1CourseAccess(courseId, auth.principal.accountUserId);
    if (access?.status !== "completed")
      return academyFailure("Complete the course before reviewing.", 403);
    const body = await readAcademyLearnerJson<{ rating: number; body: string }>(request, 10000);
    if (
      !Number.isInteger(body.rating) ||
      body.rating < 1 ||
      body.rating > 5 ||
      typeof body.body !== "string" ||
      body.body.length > 2000
    )
      return academyFailure("Invalid review.", 400);
    await getD1()
      .prepare(
        "INSERT INTO course_reviews(id,enrolment_id,rating,body) SELECT ?,id,?,? FROM enrolments WHERE id=? AND account_user_id=? AND status='completed' ON CONFLICT(enrolment_id) DO UPDATE SET rating=excluded.rating,body=excluded.body",
      )
      .bind(
        `review_${crypto.randomUUID()}`,
        body.rating,
        body.body.trim(),
        access.enrollmentId,
        auth.principal.accountUserId,
      )
      .run();
    return Response.json({ saved: true }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    const failureResponse = academyLearnerError(e);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("academy.courses.reviews-post", e, { request, status: failureResponse.status });
    return failureResponse;
  }
}

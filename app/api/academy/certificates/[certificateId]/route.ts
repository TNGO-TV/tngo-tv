import { logError } from "../../../../../lib/server/log";
import { getD1 } from "../../../../../db";
import {
  requireAcademyLearner,
  academyLearnerCourseNotFound,
  academyLearnerError,
} from "../../../../../lib/server/academy-learner";
import { academyCertificatePdf } from "../../../../../lib/server/academy-certificate-pdf";
export async function GET(
  request: Request,
  context: { params: Promise<{ certificateId: string }> },
) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) return auth.response;
  try {
    const { certificateId } = await context.params;
    const certificate = await getD1()
      .prepare(
        "SELECT cert.id,cert.issued_at AS issuedAt,c.title FROM certificates cert JOIN enrolments e ON e.id=cert.enrolment_id JOIN courses c ON c.id=e.course_id WHERE cert.id=? AND e.account_user_id=? AND e.status='completed' AND c.organization_id='org_tngo'",
      )
      .bind(certificateId, auth.principal.accountUserId)
      .first<{ id: string; issuedAt: string; title: string }>();
    if (!certificate) return academyLearnerCourseNotFound();
    return new Response(academyCertificatePdf({ ...certificate, learner: auth.principal.actor }), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": 'attachment; filename="tngo-certificate.pdf"',
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    const failureResponse = academyLearnerError(e);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("academy.certificates.get", e, { request, status: failureResponse.status });
    return failureResponse;
  }
}

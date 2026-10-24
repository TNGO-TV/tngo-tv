import { requireAcademyLearner, academyLearnerError } from "../../../../../lib/server/academy-learner";
import { getLearnerAcademyLibrary } from "../../../../../lib/server/academy-source";
import { odooTestCopyConfigured } from "../../../../../lib/server/odoo-test-copy";
import { apiError } from "../../../../../lib/server/request";

/** The signed-in principal is the only source of learner identity. */
export async function GET(request: Request) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) {
    auth.response.headers.set("cache-control", "private, no-store");
    return auth.response;
  }
  let response: Response;
  try {
    response = odooTestCopyConfigured()
      ? Response.json({ courses: await getLearnerAcademyLibrary(auth.principal.accountUserId, auth.principal.actor) })
      : apiError("ACADEMY_ODOO_UNAVAILABLE", "Academy is unavailable.", 503);
  } catch (reason) {
    response = academyLearnerError(reason);
  }
  response.headers.set("cache-control", "private, no-store");
  return response;
}

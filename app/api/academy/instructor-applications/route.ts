import { verifyTurnstile } from "../../../../lib/server/turnstile";
import { logError } from "../../../../lib/server/log";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError, actorUserId, requireSameOrigin } from "../../../../lib/server/request";
import {
  createInstructorApplication,
  InstructorApplicationError,
  readInstructorApplicationRequest,
} from "../../../../lib/server/academy-instructor-applications";

const maxBodyBytes = 55 * 1024 * 1024;

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (process.env.TURNSTILE_SECRET_KEY) {
    const denied = await verifyTurnstile(request, "instructor_application");
    if (denied) return denied;
  }
  if (Number(request.headers.get("content-length") ?? 0) > maxBodyBytes) {
    return apiError("PAYLOAD_TOO_LARGE", "Files are too large.", 413);
  }
  try {
    const { fields, files } = await readInstructorApplicationRequest(request);
    const context = getCustomerContext();
    const account = context?.user?.accountUserId ?? (context ? "" : actorUserId(request));
    const result = await createInstructorApplication(fields, files, account || null);
    return Response.json(result, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof InstructorApplicationError) {
      return Response.json(
        { error: "INVALID", field: error.field, message: error.message },
        { status: 400, headers: { "cache-control": "no-store" } },
      );
    }

    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("academy.instructor-applications.post", error, { request, status: 503 });
    return apiError(
      "APPLICATION_UNAVAILABLE",
      "Instructor applications are temporarily unavailable.",
      503,
    );
  }
}

import { getCustomerContext } from "../../../../lib/server/customer-context";
import { apiError, actorUserId, requireSameOrigin } from "../../../../lib/server/request";
import {
  createInstructorApplication,
  InstructorApplicationError,
  readInstructorApplicationRequest,
} from "../../../../lib/server/academy-instructor-applications";
import { OdooTestCopyError } from "../../../../lib/server/odoo";

const maxBodyBytes = 55 * 1024 * 1024;

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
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
      const status = error.field === "odoo" ? 503 : 400;
      return Response.json(
        { error: error.field === "odoo" ? "APPLICATION_UNAVAILABLE" : "INVALID", field: error.field, message: error.message },
        { status, headers: { "cache-control": "no-store" } },
      );
    }
    if (error instanceof OdooTestCopyError) {
      return apiError("APPLICATION_UNAVAILABLE", "Instructor applications are temporarily unavailable.", 503);
    }
    return apiError("APPLICATION_UNAVAILABLE", "Instructor applications are temporarily unavailable.", 503);
  }
}

import { getCustomerContext } from "../../../../lib/server/customer-context";
import { MemberPostError } from "../../../../lib/domain/member-post";
import { readMemberPostRecord, stopMemberPostRecord } from "../../../../lib/server/member-posts";
import { apiError } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";

const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };

function message(code: string) {
  if (code === "COPY_INCOMPLETE") return "The post copy is incomplete, so the record was not stopped.";
  return "The post record is unavailable.";
}

export async function GET(request: Request) {
  if (!getCustomerContext()?.user) return apiError("AUTHENTICATION_REQUIRED", "Sign in with your TNGO owner account.", 401);
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(await readMemberPostRecord(), { headers });
  } catch (error) {
    if (error instanceof MemberPostError) return apiError(error.code, message(error.code), error.status);
    return apiError("RECORD_UNAVAILABLE", "The post record is unavailable.", 503);
  }
}

export async function POST(request: Request) {
  if (!getCustomerContext()?.user) return apiError("AUTHENTICATION_REQUIRED", "Sign in with your TNGO owner account.", 401);
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  if (request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") {
    return apiError("RECORD_INVALID", "Choose a valid record action.", 415);
  }
  try {
    const raw = await request.text();
    if (raw.length > 256) return apiError("RECORD_INVALID", "Choose a valid record action.", 413);
    const input = JSON.parse(raw) as unknown;
    if (!input || typeof input !== "object" || Array.isArray(input)) return apiError("RECORD_INVALID", "Choose a valid record action.", 400);
    const record = input as Record<string, unknown>;
    if (Object.keys(record).join(",") !== "action" || record.action !== "stop") {
      return apiError("RECORD_INVALID", "Choose a valid record action.", 400);
    }
    return Response.json(await stopMemberPostRecord(auth.actor), { headers });
  } catch (error) {
    if (error instanceof SyntaxError) return apiError("RECORD_INVALID", "Choose a valid record action.", 400);
    if (error instanceof MemberPostError) return apiError(error.code, message(error.code), error.status);
    return apiError("RECORD_UNAVAILABLE", "The post record is unavailable.", 503);
  }
}

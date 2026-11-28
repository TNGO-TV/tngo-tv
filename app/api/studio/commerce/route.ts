import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { CommerceError } from "../../../../lib/domain/commerce-policy";
import {
  getCommerceAccountingDashboard,
  prepareCommerceAccounting,
} from "../../../../lib/server/commerce-accounting";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { actorUserId } from "../../../../lib/server/request";
import { JsonBodyError, readJsonBody } from "../../../../lib/server/json-body";
const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
function failure(error: unknown) {
  const code =
    error instanceof CommerceError || error instanceof JsonBodyError
      ? error.code
      : "COMMERCE_UNAVAILABLE";
  const status =
    error instanceof CommerceError
      ? error.status
      : error instanceof JsonBodyError
        ? error.code === "PAYLOAD_TOO_LARGE"
          ? 413
          : 400
        : 503;
  return Response.json({ code }, { status, headers });
}
export async function GET(request: Request) {
  try {
    const auth = await requireStudioOwner(request);
    if (auth.response) return auth.response;
    if (auth.organizationId !== "org_tngo") throw new CommerceError("OWNER_REQUIRED", 403);
    return Response.json(
      await getCommerceAccountingDashboard(
        getD1().withSession("first-primary"),
        auth.actor,
        actorUserId(request),
      ),
      { headers },
    );
  } catch (error) {
    const response = failure(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.commerce.request", error, { request, status: response.status });
    return response;
  }
}
export async function POST(request: Request) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: true });
    if (auth.response) return auth.response;
    if (auth.organizationId !== "org_tngo") throw new CommerceError("OWNER_REQUIRED", 403);
    const result = await prepareCommerceAccounting(
      getD1().withSession("first-primary"),
      await readJsonBody(request, 2048),
      auth.actor,
      actorUserId(request),
    );
    return Response.json(result, { status: result.replayed ? 200 : 201, headers });
  } catch (error) {
    const response = failure(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.commerce.request", error, { request, status: response.status });
    return response;
  }
}

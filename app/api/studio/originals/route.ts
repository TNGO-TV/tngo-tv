import { logError } from "../../../../lib/server/log";
import { consumeAcademyLimit } from "../../../../lib/server/academy-upload-limits";
import { originalScopeAccess } from "../../../../lib/server/media-original-access";
import { startOriginal } from "../../../../lib/server/media-originals";
import { readBoundedJson, brandStudioError } from "../../../../lib/server/brand-studio";
export async function POST(request: Request) {
  try {
    const body = await readBoundedJson<Record<string, unknown>>(request);
    const auth = await originalScopeAccess(request, body.scopeKind, body.scopeId);
    if (auth.response) return auth.response;
    await consumeAcademyLimit(
      `original:reserve:${auth.scope.organizationId}:${auth.scope.actor}`,
      30,
      600,
    );
    const upload = await startOriginal(
      auth.scope,
      body,
      request.headers.get("idempotency-key") ?? "",
    );
    return Response.json(
      { upload },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.originals.post", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}

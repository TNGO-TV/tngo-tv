import { logError } from "../../../../../lib/server/log";
import { existingOriginalAccess } from "../../../../../lib/server/media-original-access";
import { originalView, verifyOriginal } from "../../../../../lib/server/media-originals";
import { brandStudioError } from "../../../../../lib/server/brand-studio";
type Context = { params: Promise<{ originalId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const { originalId } = await context.params;
    const auth = await existingOriginalAccess(request, originalId);
    if (auth.response) return auth.response;
    return Response.json(
      { upload: await originalView(auth.upload) },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.originals.get", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
export async function POST(request: Request, context: Context) {
  try {
    const { originalId } = await context.params;
    const auth = await existingOriginalAccess(request, originalId);
    if (auth.response) return auth.response;
    return Response.json(
      { upload: await verifyOriginal(originalId, auth.scope) },
      { headers: { "cache-control": "private, no-store" } },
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

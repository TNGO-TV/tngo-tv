import { logError } from "../../../../../../lib/server/log";
import {
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";
import {
  createCreatorSubmission,
  creatorSubmissionResponse,
  listCreatorSubmissions,
  type CreatorSubmissionInput,
} from "../../../../../../lib/server/creator-submissions";

type RouteContext = { params: Promise<{ slug: string }> };
export async function GET(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug);
  if (auth.response) return auth.response;
  try {
    return creatorSubmissionResponse(
      await listCreatorSubmissions(
        auth.channel.id,
        new URL(request.url).searchParams.get("cursor"),
      ),
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("studio.submissions.get", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
export async function POST(request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor", { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const payload = await readBoundedJson<CreatorSubmissionInput>(request, 80 * 1024);
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      return creatorSubmissionResponse({ message: "A submission object is required." }, 400);
    return creatorSubmissionResponse(await createCreatorSubmission(auth, request, payload), 201);
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("studio.submissions.post", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}

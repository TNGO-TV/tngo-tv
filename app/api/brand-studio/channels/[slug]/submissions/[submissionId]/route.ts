import { logError } from "../../../../../../../lib/server/log";
import {
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../lib/server/brand-studio";
import {
  creatorSubmissionResponse,
  mutateCreatorSubmission,
  type CreatorSubmissionInput,
} from "../../../../../../../lib/server/creator-submissions";

type RouteContext = { params: Promise<{ slug: string; submissionId: string }> };
export async function PATCH(request: Request, context: RouteContext) {
  const { slug, submissionId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor", { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const payload = await readBoundedJson<CreatorSubmissionInput>(request, 80 * 1024);
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      return creatorSubmissionResponse({ message: "A submission object is required." }, 400);
    return creatorSubmissionResponse(
      await mutateCreatorSubmission(auth, request, submissionId, payload),
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.submissions.patch", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}

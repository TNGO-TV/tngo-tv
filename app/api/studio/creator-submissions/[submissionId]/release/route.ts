import { logError } from "../../../../../../lib/server/log";
import { requireStudioOwner } from "../../../../../../lib/server/studio";
import { brandStudioError, readBoundedJson } from "../../../../../../lib/server/brand-studio";
import {
  getCreatorPublication,
  reviewCreatorPublication,
} from "../../../../../../lib/server/creator-media-publications";
type Context = { params: Promise<{ submissionId: string }> };
export async function GET(request: Request, context: Context) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(
      { publication: await getCreatorPublication((await context.params).submissionId) },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.creator-submissions.release-get", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
export async function POST(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const input = await readBoundedJson<Parameters<typeof reviewCreatorPublication>[3]>(request);
    return Response.json(
      {
        publication: await reviewCreatorPublication(
          (await context.params).submissionId,
          auth.actor,
          request,
          input,
        ),
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = brandStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.creator-submissions.release-post", reason, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}

import { logError } from "../../../../lib/server/log";
import { inspectOriginals } from "../../../../lib/server/media-original-inventory";
import { consumeAcademyLimit } from "../../../../lib/server/academy-upload-limits";
import { academyStudioError } from "../../../../lib/server/academy-studio";
import { loadMediaReviewPayload } from "../../../../lib/server/media-review";
import { requireStudioOwner } from "../../../../lib/server/studio";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const url = new URL(request.url);
  if (url.searchParams.get("originals") === "1") {
    const after = url.searchParams.get("after") ?? "";
    if (after && !/^[a-zA-Z0-9_-]{1,128}$/.test(after))
      return Response.json({ error: "INVALID_CURSOR" }, { status: 400 });
    try {
      await consumeAcademyLimit(`originals:${auth.actor}`, 6, 60);
      return Response.json(await inspectOriginals(auth.organizationId, after), {
        headers: { "cache-control": "private, no-store" },
      });
    } catch (reason) {
      const failureResponse = academyStudioError(reason);
      if (
        failureResponse.status >= 500 &&
        !request.signal.aborted &&
        !(
          reason instanceof Error &&
          (reason.name === "AbortError" || reason.name === "SyntaxError")
        )
      )
        logError("studio.media-review.get", reason, { request, status: failureResponse.status });
      return failureResponse;
    }
  }
  const payload = await loadMediaReviewPayload(auth.organizationId);
  return Response.json(payload, { headers: { "cache-control": "no-store" } });
}

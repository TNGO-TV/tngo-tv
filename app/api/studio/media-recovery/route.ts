import { logError } from "../../../../lib/server/log";
import { recoverAcademyMedia } from "../../../../lib/server/academy-media";
import { getD1 } from "../../../../db";
import { mediaRecoveryHealth, recoverMediaJobs } from "../../../../lib/server/media-recovery";
import { apiError } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(await mediaRecoveryHealth(getD1()), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.media-recovery.get", error, { request, status: 503 });
    return apiError("MEDIA_RECOVERY_UNAVAILABLE", "Processing health is unavailable.", 503);
  }
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const result = await recoverMediaJobs(getD1(), auth.actor);
    return Response.json(
      { ...result, academy: result.busy ? null : await recoverAcademyMedia() },
      { status: result.busy ? 409 : 200, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.media-recovery.post", error, { request, status: 503 });
    return apiError("MEDIA_RECOVERY_UNAVAILABLE", "The recovery pass did not complete.", 503);
  }
}

import { logError } from "../../../../lib/server/log";
import { recoverAcademyMedia } from "../../../../lib/server/academy-media";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { validRecoveryAuthorization } from "../../../../lib/server/media-recovery-auth";
import { mediaRecoveryHealth, recoverMediaJobs } from "../../../../lib/server/media-recovery";
import { apiError } from "../../../../lib/server/request";

// Dedicated machine credential; no owner cookies or general-purpose provider token.
export async function POST(request: Request) {
  if (!validRecoveryAuthorization(request, env.TNGO_MEDIA_RECOVERY_TOKEN)) {
    return apiError("MEDIA_RECOVERY_UNAUTHORIZED", "Recovery authorization is required.", 401);
  }
  try {
    const result = await recoverMediaJobs(getD1(), "media-recovery@system.tngo.tv");
    return Response.json(
      { ...result, academy: result.busy ? null : await recoverAcademyMedia() },
      { status: result.busy ? 409 : 200, headers: { "cache-control": "no-store" } },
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

export async function GET(request: Request) {
  if (!validRecoveryAuthorization(request, env.TNGO_MEDIA_RECOVERY_TOKEN)) {
    return apiError("MEDIA_RECOVERY_UNAUTHORIZED", "Recovery authorization is required.", 401);
  }
  try {
    return Response.json(await mediaRecoveryHealth(getD1()), {
      headers: { "cache-control": "no-store" },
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

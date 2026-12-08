import { logError } from "../../../../../../lib/server/log";
import {
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";
import { driveFileIdFrom } from "../../../../../../lib/domain/drive-video-link";
import { probeDriveVideo } from "../../../../../../lib/server/drive-video-import";
import { videoUploadProblem } from "../../../../../../lib/domain/upload-standard";
import { apiError } from "../../../../../../lib/server/request";
type Context = { params: Promise<{ slug: string }> };
/** Reads a link-shared Drive video's size and picture before it is imported. Nothing is stored. */
export async function POST(request: Request, context: Context) {
  const auth = await requireBrandChannel(request, (await context.params).slug, "brand_editor", {
    sameOrigin: true,
  });
  if (auth.response) return auth.response;
  try {
    const body = await readBoundedJson<Record<string, unknown>>(request, 2048);
    const fileId = driveFileIdFrom(body.driveLink);
    if (!fileId) return apiError("DRIVE_LINK_INVALID", "Paste a Google Drive file link.", 400);
    const video = await probeDriveVideo(fileId, request.signal);
    const orientation = video.width > video.height ? "landscape" : "portrait";
    return Response.json(
      {
        video: {
          driveFileId: fileId,
          ...video,
          orientation,
          format: orientation === "landscape" ? "film" : "story",
          problem: videoUploadProblem(
            video.width,
            video.height,
            video.durationSeconds,
            orientation,
          ),
        },
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("studio.drive-video.probe", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}

import { logError } from "../../../../../../../../lib/server/log";
import { existingOriginalAccess } from "../../../../../../../../lib/server/media-original-access";
import { uploadOriginalPartBytes } from "../../../../../../../../lib/server/media-originals";
import { brandStudioError, readBoundedJson } from "../../../../../../../../lib/server/brand-studio";
import { driveFileIdFrom } from "../../../../../../../../lib/domain/drive-video-link";
import { driveRange } from "../../../../../../../../lib/server/drive-video-import";
import { apiError } from "../../../../../../../../lib/server/request";
type Context = { params: Promise<{ originalId: string; partNumber: string }> };
/** Copies one 8 MB part of a link-shared Drive video into the retained original, server to server. */
export async function POST(request: Request, context: Context) {
  try {
    const { originalId, partNumber } = await context.params;
    const auth = await existingOriginalAccess(request, originalId);
    if (auth.response) return auth.response;
    const body = await readBoundedJson<Record<string, unknown>>(request, 2048);
    const fileId = driveFileIdFrom(body.driveLink);
    if (!fileId) return apiError("DRIVE_LINK_INVALID", "Paste a Google Drive file link.", 400);
    const part = Number(partNumber);
    const row = auth.upload;
    if (!Number.isSafeInteger(part) || part < 1 || part > row.total_parts)
      return apiError("ORIGINAL_PART_LENGTH", "The original part number is invalid.", 400);
    const start = (part - 1) * row.part_size;
    const end = Math.min(row.byte_size, start + row.part_size) - 1;
    const { bytes, total } = await driveRange(fileId, start, end, request.signal);
    if (total !== row.byte_size)
      return apiError(
        "DRIVE_LINK_CHANGED",
        "This Drive file is a different size. Start again.",
        409,
      );
    return Response.json(await uploadOriginalPartBytes(originalId, auth.scope, part, bytes), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("studio.originals.parts-from-drive", error, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}

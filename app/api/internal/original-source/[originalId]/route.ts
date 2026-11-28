import { logError } from "../../../../../lib/server/log";
import { getD1 } from "../../../../../db";
import { verifyStreamSourceSignature } from "../../../../../lib/server/cloudflare-stream";
import { getMediaBucket } from "../../../../../lib/server/storage";
import { serveR2Range } from "../../../../../lib/server/r2-range";
import { apiError } from "../../../../../lib/server/request";
import type { OriginalReceipt } from "../../../../../lib/server/media-originals";
type Context = { params: Promise<{ originalId: string }> };
async function serve(request: Request, context: Context, includeBody: boolean) {
  const { originalId } = await context.params;
  const url = new URL(request.url);
  try {
    if (
      !/^original_[a-f0-9-]{36}$/.test(originalId) ||
      !(await verifyStreamSourceSignature(
        `original:${originalId}`,
        Number(url.searchParams.get("exp")),
        url.searchParams.get("sig") ?? "",
      ))
    )
      return apiError(
        "ORIGINAL_SOURCE_UNAUTHORIZED",
        "The original source request is invalid or expired.",
        401,
      );
    const row = await getD1()
      .prepare(
        "SELECT * FROM media_original_receipts WHERE original_id=? AND organization_id='org_tngo'",
      )
      .bind(originalId)
      .first<OriginalReceipt>();
    if (!row)
      return apiError("ORIGINAL_SOURCE_UNAVAILABLE", "The original source is unavailable.", 404);
    const bucket = getMediaBucket();
    const head = await bucket.head(row.storage_key);
    if (
      !head ||
      head.size !== row.byte_size ||
      head.etag !== row.object_etag ||
      head.customMetadata?.original !== originalId ||
      head.customMetadata?.organization !== row.organization_id ||
      head.customMetadata?.scopeKind !== row.scope_kind ||
      head.customMetadata?.scopeId !== row.scope_id
    )
      return apiError(
        "ORIGINAL_SOURCE_CHANGED",
        "The verified original is unavailable or changed.",
        409,
      );
    return serveR2Range({
      request,
      bucket,
      storageKey: row.storage_key,
      mimeType: row.mime_type,
      includeBody,
      expectedEtag: row.object_etag,
      cacheControl: "private, no-store",
      headContentRange: true,
    });
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.original-source.serve", error, { request, status: 503 });
    return apiError(
      "ORIGINAL_SOURCE_UNAVAILABLE",
      "The original source is temporarily unavailable.",
      503,
    );
  }
}
export const GET = (request: Request, context: Context) => serve(request, context, true);
export const HEAD = (request: Request, context: Context) => serve(request, context, false);

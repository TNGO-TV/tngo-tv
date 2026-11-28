import { logError } from "./log";
import { Buffer } from "node:buffer";
import {
  AcademyStudioInputError,
  academyStudioError,
  type AcademyStudioPrincipal,
} from "./academy-studio";
import { requireSameOrigin } from "./request";
import {
  inspectChannelArtwork,
  normalizeArtworkMimeType,
  artworkFilenameMatches,
} from "./channel-artwork";
import { createAcademyH5pEditor } from "./academy-h5p-editor";
import type { H5pLibraryRelease } from "./academy-h5p-library-storage";

const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_FORM_BYTES = MAX_FILE_BYTES + 64 * 1024;
const invalid = (message: string, status = 400): never => {
  throw new AcademyStudioInputError("ACADEMY_H5P_IMAGE_INVALID", message, status);
};

async function imageForm(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;"))
    return invalid("Choose an image using the editor.");
  if (Number(request.headers.get("content-length")) > MAX_FORM_BYTES)
    return invalid("Image limit is 16 MB.", 413);
  const reader = request.body?.getReader();
  if (!reader) return invalid("Choose an image.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > MAX_FORM_BYTES) {
        await reader.cancel();
        return invalid("Image limit is 16 MB.", 413);
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return await new Response(body, {
      headers: { "content-type": request.headers.get("content-type")! },
    }).formData();
  } catch {
    return invalid("Choose an image using the editor.");
  }
}

/** Internal HTTP handler; not mounted until the complete asset/editor release
 * is ready. Principal and release come only from trusted server code. Recheck
 * native D1 membership on every upload, before reading its multipart body.
 * Video is deliberately handled by native signed-Mux upload, never this path.
 */
export async function uploadAcademyH5pImage(
  request: Request,
  bucket: R2Bucket,
  principal: AcademyStudioPrincipal,
  revisionId: string,
  release: H5pLibraryRelease,
) {
  const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { ...headers, allow: "POST" } });
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const capability = await createAcademyH5pEditor(bucket, principal, revisionId, release);
    const url = new URL(request.url);
    if (
      url.pathname !== `${capability.editor.config.baseUrl}/ajax` ||
      url.searchParams.get("action") !== "files"
    )
      return invalid("Upload action unavailable.");
    const form = await imageForm(request);
    if (
      [...form.keys()].some((key) => !["file", "field", "contentId"].includes(key)) ||
      form.getAll("file").length !== 1 ||
      form.getAll("field").length !== 1 ||
      form.getAll("contentId").length > 1
    )
      return invalid("Choose one image.");
    const file = form.get("file"),
      rawField = form.get("field"),
      contentId = form.get("contentId");
    if (
      contentId !== null &&
      contentId !== "" &&
      contentId !== "0" &&
      contentId !== capability.lessonId
    )
      return invalid("Lesson access required.", 404);
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > MAX_FILE_BYTES ||
      typeof rawField !== "string" ||
      rawField.length > 8192
    )
      return invalid("Choose a JPG, PNG or WebP image under 16 MB.");
    let field: { type?: unknown } | null;
    try {
      field = JSON.parse(rawField);
    } catch {
      return invalid("Image field unavailable.");
    }
    if (!field || typeof field !== "object" || field.type !== "image")
      return invalid("Use the course video uploader for video.");
    const bytes = new Uint8Array(await file.arrayBuffer()),
      image = inspectChannelArtwork(bytes);
    if (
      !image ||
      !artworkFilenameMatches(file.name, image) ||
      (file.type && normalizeArtworkMimeType(file.type) !== image.mimeType)
    )
      return invalid("Use a valid JPG, PNG or WebP image matching its filename and type.");
    const uploaded = await capability.editor.saveContentFile(
      capability.lessonId,
      { name: "image", type: "image" },
      {
        data: Buffer.from(bytes),
        mimetype: image.mimeType,
        name: `image.${image.extension}`,
        size: bytes.length,
      },
      capability.user,
    );
    return Response.json(uploaded, { headers });
  } catch (error) {
    const response = academyStudioError(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("academy.h5p.upload", error, { request, status: response.status });
    return response;
  }
}

import {
  AcademyStudioInputError,
  academyStudioError,
  type AcademyStudioPrincipal,
} from "./academy-studio";
import { createAcademyH5pEditor } from "./academy-h5p-editor";
import { h5pFilePath } from "./academy-h5p-content-storage";
import { parseByteRange } from "./r2-range";
import type { H5pLibraryRelease } from "./academy-h5p-library-storage";

/** Private authoring images only, never a learner/public draft URL. Reauthorize
 * for GET and HEAD alike. The generic H5P client sometimes drops #tmp, so a
 * content URL may fall back to this same actor's same draft temporary storage.
 */
export async function academyH5pImageResponse(
  request: Request,
  bucket: R2Bucket,
  principal: AcademyStudioPrincipal,
  revisionId: string,
  release: H5pLibraryRelease,
) {
  const headers = new Headers({
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "cross-origin-resource-policy": "same-origin",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; sandbox",
  });
  if (!["GET", "HEAD"].includes(request.method)) {
    headers.set("allow", "GET, HEAD");
    return new Response(null, { status: 405, headers });
  }
  const missing = () => {
    const responseHeaders = new Headers(headers);
    responseHeaders.delete("content-length");
    responseHeaders.delete("content-range");
    responseHeaders.set("content-type", "application/json");
    return Response.json(
      { error: "ACADEMY_IMAGE_UNAVAILABLE", message: "Image unavailable." },
      { status: 404, headers: responseHeaders },
    );
  };
  try {
    const { editor, user, lessonId } = await createAcademyH5pEditor(
      bucket,
      principal,
      revisionId,
      release,
    );
    const pathname = new URL(request.url).pathname,
      base = editor.config.baseUrl + "/";
    if (!pathname.startsWith(base)) return missing();
    const relative = pathname.slice(base.length),
      parts = relative.split("/");
    let filename: string, temporary: boolean;
    if (parts[0] === "temp-files") {
      filename = parts.slice(1).join("/");
      temporary = true;
    } else if (parts[0] === "content" && [lessonId, "0"].includes(parts[1])) {
      filename = parts.slice(2).join("/");
      temporary = parts[1] === "0";
    } else return missing();
    try {
      h5pFilePath(filename);
    } catch {
      return missing();
    }
    const extension = /\.([A-Za-z0-9]+)$/.exec(filename)?.[1].toLowerCase();
    const mime =
      extension === "png"
        ? "image/png"
        : extension === "jpg" || extension === "jpeg"
          ? "image/jpeg"
          : extension === "webp"
            ? "image/webp"
            : null;
    if (!mime) return missing();
    if (!temporary && !(await editor.contentStorage.fileExists(lessonId, filename)))
      temporary = true;
    const stats = temporary
      ? await editor.temporaryStorage.getFileStats(filename, user)
      : await editor.contentManager.getContentFileStats(lessonId, filename, user);
    const range = parseByteRange(request.headers.get("range"), stats.size);
    headers.set("accept-ranges", "bytes");
    if (range === "invalid") {
      headers.set("content-range", `bytes */${stats.size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("content-type", mime);
    headers.set("content-length", String(range?.length ?? stats.size));
    if (range) headers.set("content-range", `bytes ${range.offset}-${range.end}/${stats.size}`);
    if (request.method === "HEAD")
      return new Response(null, { status: range ? 206 : 200, headers });
    const source = temporary
      ? await editor.temporaryStorage.getFileStream(filename, user, range?.offset, range?.end)
      : await editor.contentManager.getContentFileStream(
          lessonId,
          filename,
          user,
          range?.offset,
          range?.end,
        );
    const iterator = source[Symbol.asyncIterator]();
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const next = await iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(new Uint8Array(next.value));
      },
      async cancel() {
        await iterator.return?.();
      },
    });
    return new Response(body, { status: range ? 206 : 200, headers });
  } catch (error) {
    return error instanceof AcademyStudioInputError ? academyStudioError(error) : missing();
  }
}

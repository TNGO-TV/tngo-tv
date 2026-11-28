import { logError } from "./log";
import { ContentMetadata } from "@lumieducation/h5p-server/build/src/ContentMetadata";
import type { ContentParameters, IContentMetadata, IUser } from "@lumieducation/h5p-server";
import {
  AcademyStudioInputError,
  academyStudioError,
  readAcademyStudioJson,
  type AcademyStudioPrincipal,
} from "./academy-studio";
import { requireSameOrigin } from "./request";
import { createAcademyH5pEditor } from "./academy-h5p-editor";
import { H5pDraftConflictError } from "./academy-h5p-atomic-storage";
import { H5pDraftAttachmentError } from "./academy-h5p-save-attachments";
import type { H5pLibraryRelease } from "./academy-h5p-library-storage";

const metadataKeys = new Set(Object.keys(new ContentMetadata()));
const MAX_BYTES = 2 * 1024 * 1024;
const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
const invalid = (message: string, status = 400): never => {
  throw new AcademyStudioInputError("ACADEMY_H5P_SAVE_INVALID", message, status);
};
const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
function safeMetadata(value: unknown, depth = 0, size = { nodes: 0 }): boolean {
  if (!value || typeof value !== "object") return true;
  if (depth > 64 || ++size.nodes > 20000) return false;
  return Object.entries(value).every(
    ([key, entry]) =>
      !["__proto__", "prototype", "constructor"].includes(key) &&
      safeMetadata(entry, depth + 1, size),
  );
}
function condition(request: Request) {
  const match = request.headers.get("if-match"),
    none = request.headers.get("if-none-match");
  if (match === null && none === null) return invalid("Refresh the lesson before saving.", 428);
  if (match !== null && none !== null) return invalid("Refresh the lesson before saving.");
  if (none !== null) return none === "*" ? null : invalid("Refresh the lesson before saving.");
  if (!match || !/^"[a-f0-9]{32}(?:-[1-9][0-9]{0,5})?"$/.test(match))
    return invalid("Refresh the lesson before saving.");
  return match.slice(1, -1);
}

/** Unmounted native authoring HTTP handler. Caller supplies only a trusted
 * authenticated principal and source-owned release, never request-body identity.
 * This writes a private draft; it cannot publish or grant learner progress.
 */
export async function saveAcademyH5pDraft(
  request: Request,
  bucket: R2Bucket,
  principal: AcademyStudioPrincipal,
  revisionId: string,
  release: H5pLibraryRelease,
) {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { ...headers, allow: "POST" } });
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const etag = condition(request),
      capability = await createAcademyH5pEditor(bucket, principal, revisionId, release, {
        etag,
        onUnsupported: () =>
          invalid(
            "Use the supported lesson content and complete each question before saving.",
            422,
          ),
      });
    if (new URL(request.url).pathname !== `${capability.editor.config.baseUrl}/save`)
      return invalid("Save action unavailable.");
    if (
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
    )
      return invalid("Use the lesson editor to save.", 415);
    const current = await bucket.head(capability.manifestKey);
    if (etag === null ? Boolean(current) : current?.etag !== etag)
      throw new H5pDraftConflictError();
    const body = await readAcademyStudioJson<{
      params: ContentParameters;
      metadata: IContentMetadata;
      library?: string;
    }>(request, MAX_BYTES);
    if (
      !object(body) ||
      !object(body.params) ||
      !object(body.metadata) ||
      typeof body.metadata.title !== "string" ||
      !body.metadata.title.trim() ||
      body.metadata.title.length > 255 ||
      !safeMetadata(body.metadata) ||
      Object.keys(body.metadata).some((key) => !metadataKeys.has(key)) ||
      Object.keys(body).some((key) => !["params", "metadata", "library"].includes(key))
    )
      return invalid("Check the lesson settings.");
    const main = capability.mainLibrary,
      library = `${main.machineName} ${main.majorVersion}.${main.minorVersion}`;
    if (body.library !== undefined && body.library !== library)
      return invalid("Lesson format changed.");
    // Pinned upstream runtime documents undefined for unsaved content, but its
    // declaration incorrectly types that argument as a mandatory string.
    const save = capability.editor.saveOrUpdateContent.bind(capability.editor) as (
      id: string | undefined,
      params: ContentParameters,
      metadata: IContentMetadata,
      mainLibrary: string,
      user: IUser,
    ) => Promise<string>;
    await save(
      etag === null ? undefined : capability.lessonId,
      body.params,
      body.metadata,
      library,
      capability.user,
    );
    if (!capability.commit) throw new Error("Atomic lesson storage unavailable");
    const result = await capability.commit();
    return Response.json(
      { id: capability.lessonId, saved: true },
      { headers: { ...headers, etag: result.httpEtag } },
    );
  } catch (error) {
    if (error instanceof H5pDraftConflictError)
      return academyStudioError(
        new AcademyStudioInputError("ACADEMY_H5P_SAVE_CONFLICT", error.message, 409),
      );
    if (error instanceof H5pDraftAttachmentError)
      return academyStudioError(
        new AcademyStudioInputError("ACADEMY_H5P_ATTACHMENT_UNAVAILABLE", error.message, 422),
      );
    if (error instanceof Error && error.message === "Metadata does not conform to schema.")
      return academyStudioError(
        new AcademyStudioInputError("ACADEMY_H5P_SAVE_INVALID", "Check the lesson settings.", 400),
      );
    const response = academyStudioError(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("academy.h5p.save", error, { request, status: response.status });
    return response;
  }
}

/** Read the complete saved manifest once so ETag, metadata and parameters can
 * never be assembled from different concurrent saves. Missing content stays
 * explicitly unsaved; no placeholder content or learner grant is fabricated.
 */
export async function readAcademyH5pDraft(
  request: Request,
  bucket: R2Bucket,
  principal: AcademyStudioPrincipal,
  revisionId: string,
  release: H5pLibraryRelease,
) {
  if (!["GET", "HEAD"].includes(request.method))
    return new Response(null, { status: 405, headers: { ...headers, allow: "GET, HEAD" } });
  try {
    const capability = await createAcademyH5pEditor(bucket, principal, revisionId, release);
    if (
      new URL(request.url).pathname !==
      `${capability.editor.config.baseUrl}/params/${capability.lessonId}`
    )
      return invalid("Lesson access required.", 404);
    const stored =
      request.method === "HEAD"
        ? await bucket.head(capability.manifestKey)
        : await bucket.get(capability.manifestKey);
    if (!stored) {
      const unsaved = { status: 404, headers: { ...headers, "x-tngo-draft-state": "unsaved" } };
      return request.method === "HEAD"
        ? new Response(null, unsaved)
        : Response.json({ error: "ACADEMY_H5P_UNSAVED", message: "Lesson not saved." }, unsaved);
    }
    if (stored.size > MAX_BYTES) return invalid("Lesson content unavailable.", 503);
    if (request.method === "HEAD")
      return new Response(null, { headers: { ...headers, etag: stored.httpEtag } });
    // R2 object-body narrowing: the GET branch always returned an object body.
    const body = stored as R2ObjectBody;
    let data: unknown;
    try {
      data = JSON.parse(await body.text());
    } catch {
      return invalid("Lesson content unavailable.", 503);
    }
    if (
      !object(data) ||
      !object(data.metadata) ||
      !object(data.parameters) ||
      data.metadata.mainLibrary !== capability.mainLibrary.machineName
    )
      return invalid("Lesson content unavailable.", 503);
    const main = capability.mainLibrary,
      dependencies = data.metadata.preloadedDependencies;
    if (
      !Array.isArray(dependencies) ||
      !dependencies.some(
        (item) =>
          object(item) &&
          item.machineName === main.machineName &&
          item.majorVersion === main.majorVersion &&
          item.minorVersion === main.minorVersion,
      )
    )
      return invalid("Lesson editor version changed.", 409);
    return Response.json(
      {
        h5p: data.metadata,
        library: `${main.machineName} ${main.majorVersion}.${main.minorVersion}`,
        params: { metadata: data.metadata, params: data.parameters },
      },
      { headers: { ...headers, etag: stored.httpEtag } },
    );
  } catch (error) {
    const response = academyStudioError(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("academy.h5p.save", error, { request, status: response.status });
    return response;
  }
}

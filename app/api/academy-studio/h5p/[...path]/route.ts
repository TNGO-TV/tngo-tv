import { readH5pBatch } from "../../../../../lib/server/academy-h5p-batch";
import { h5pReviewPreview } from "../../../../../lib/server/academy-h5p-review-preview";
import { env } from "cloudflare:workers";
import { initializeH5pWorkingCopy } from "../../../../../lib/server/academy-h5p-resume";
import { getD1 } from "../../../../../db";
import { studioScope } from "../../../../../lib/server/academy-d1-studio";
import {
  requireAcademyStudio,
  academyStudioError,
  readAcademyStudioJson,
  AcademyStudioInputError,
} from "../../../../../lib/server/academy-studio";
import { createH5pDraft, authorizeH5pDraft } from "../../../../../lib/server/academy-h5p-drafts";
import { academyH5pRelease } from "../../../../../lib/server/academy-h5p-release";
import { createAcademyH5pEditor } from "../../../../../lib/server/academy-h5p-editor";
import {
  readAcademyH5pAjax,
  readAcademyH5pLibraryBatch,
} from "../../../../../lib/server/academy-h5p-ajax";
import {
  readAcademyH5pDraft,
  saveAcademyH5pDraft,
} from "../../../../../lib/server/academy-h5p-save";
import { uploadAcademyH5pImage } from "../../../../../lib/server/academy-h5p-upload";
import { academyH5pImageResponse } from "../../../../../lib/server/academy-h5p-image-response";
import { h5pAssetResponse } from "../../../../../lib/server/academy-h5p-assets";
import { h5pEditorDocument } from "../../../../../lib/server/academy-h5p-document";
import { closeH5pDraft } from "../../../../../lib/server/academy-h5p-lifecycle";
import { reviewH5pDraft } from "../../../../../lib/server/academy-h5p-publication";
const privateJson = (value: unknown) =>
  Response.json(value, { headers: { "cache-control": "private, no-store" } });
type Context = { params: Promise<{ path: string[] }> };
async function handle(request: Request, context: Context) {
  const auth = await requireAcademyStudio(request, { sameOrigin: request.method === "POST" });
  if (auth.response) return auth.response;
  try {
    const { path } = await context.params;
    const [id, action] = path;
    const principal = auth.principal,
      bucket = env.BUCKET,
      release = academyH5pRelease;
    if (id === "drafts" && path.length === 1 && request.method === "POST") {
      const body = await readAcademyStudioJson<{ courseId: string; lessonId: string }>(
        request,
        2048,
      );
      await studioScope(principal, body.courseId);
      const current = await getD1()
        .prepare(
          `SELECT id FROM academy_h5p_drafts WHERE organization_id=? AND course_id=? AND lesson_id=? AND created_by=? AND release_id=? AND closed_at IS NULL AND expires_at>CURRENT_TIMESTAMP ORDER BY created_at DESC,id DESC LIMIT 1`,
        )
        .bind(
          principal.organizationId,
          body.courseId,
          body.lessonId,
          principal.accountUserId,
          release.id,
        )
        .first<{ id: string }>();
      // `saved`: whether the session holds saved content yet, so an editor never asks for
      // parameters that do not exist.
      const saved = async (id: string) =>
        Boolean(
          await bucket.head(
            `academy/h5p/${principal.organizationId}/${body.courseId}/${body.lessonId}/${id}/manifest.json`,
          ),
        );
      if (current) {
        await authorizeH5pDraft(principal, current.id, release.id);
        return privateJson({ ...current, saved: await saved(current.id) });
      }
      const draft = await createH5pDraft(principal, body.courseId, body.lessonId, release.id);
      await initializeH5pWorkingCopy(bucket, principal, draft.id);
      return privateJson({ ...draft, saved: await saved(draft.id) });
    }
    if (path.length < 2) return new Response(null, { status: 404 });
    if (action === "review-preview" && ["GET", "HEAD"].includes(request.method))
      return h5pReviewPreview(request, bucket, principal, id, path.slice(2));
    if (action === "review" && path.length === 2 && request.method === "POST")
      return privateJson(await reviewH5pDraft(request, bucket, principal, id));
    await authorizeH5pDraft(principal, id, release.id);
    if (request.method === "POST" && path.length === 2) {
      if (action === "submit") {
        const draft = await authorizeH5pDraft(principal, id, release.id);
        const key = `academy/h5p/${draft.organization_id}/${draft.course_id}/${draft.lesson_id}/${draft.id}/manifest.json`;
        const saved = await bucket.head(key);
        if (!saved || saved.httpEtag !== request.headers.get("if-match"))
          throw new AcademyStudioInputError(
            "ACADEMY_H5P_SAVE_CONFLICT",
            "The saved lesson changed. Reload before submitting.",
            409,
          );
        await getD1()
          .prepare(
            "UPDATE academy_h5p_drafts SET submitted_at=CURRENT_TIMESTAMP,submitted_etag=? WHERE id=? AND closed_at IS NULL",
          )
          .bind(saved.etag, id)
          .run();
        return privateJson({ submitted: true });
      }
      if (action === "save") return saveAcademyH5pDraft(request, bucket, principal, id, release);
      if (action === "close") {
        await closeH5pDraft(bucket, principal, id, release.id);
        return privateJson({ closed: true });
      }
      if (action === "ajax") {
        const query = new URL(request.url).searchParams;
        if (query.get("action") === "files")
          return uploadAcademyH5pImage(request, bucket, principal, id, release);
        // H5P's legacy batch requests are form encoded. Bound the raw bytes
        // before parsing; do not use an unrestricted upstream dispatcher.
        const raw = await readH5pBatch(request);
        return privateJson(
          await readAcademyH5pLibraryBatch(
            await createAcademyH5pEditor(bucket, principal, id, release),
            raw.action,
            raw.libraries,
            raw.language ?? null,
          ),
        );
      }
    }
    if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 });
    if (action === "editor" && path.length === 2) return h5pEditorDocument(bucket, principal, id);
    if (action === "params") return readAcademyH5pDraft(request, bucket, principal, id, release);
    if (action === "ajax")
      return privateJson(
        await readAcademyH5pAjax(
          await createAcademyH5pEditor(bucket, principal, id, release),
          new URL(request.url).searchParams,
        ),
      );
    if (["core", "editor", "libraries"].includes(action))
      return h5pAssetResponse(request, bucket, path.slice(1).join("/"));
    if (["temp-files", "content"].includes(action))
      return academyH5pImageResponse(request, bucket, principal, id, release);
    return new Response(null, { status: 404 });
  } catch (error) {
    return academyStudioError(
      error instanceof SyntaxError
        ? new AcademyStudioInputError("ACADEMY_H5P_INVALID", "Invalid editor request.", 400)
        : error,
    );
  }
}
export const GET = handle;
export const HEAD = handle;
export const POST = handle;

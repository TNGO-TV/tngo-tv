import { logError } from "../../../../../lib/server/log";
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
import {
  readAcademyH5pDraft,
  saveAcademyH5pDraft,
} from "../../../../../lib/server/academy-h5p-save";
import { uploadAcademyH5pImage } from "../../../../../lib/server/academy-h5p-upload";
import { academyH5pImageResponse } from "../../../../../lib/server/academy-h5p-image-response";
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
          `SELECT id,submitted_etag FROM academy_h5p_drafts WHERE organization_id=? AND course_id=? AND lesson_id=? AND created_by=? AND release_id=? AND closed_at IS NULL AND expires_at>CURRENT_TIMESTAMP ORDER BY created_at DESC,id DESC LIMIT 1`,
        )
        .bind(
          principal.organizationId,
          body.courseId,
          body.lessonId,
          principal.accountUserId,
          release.id,
        )
        .first<{ id: string; submitted_etag: string | null }>();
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
      return await h5pReviewPreview(request, bucket, principal, id, path.slice(2));
    if (action === "review" && path.length === 2 && request.method === "POST") {
      const { outcome = "cleared" } = await readAcademyStudioJson<{ outcome?: string }>(
        request,
        512,
      );
      if (outcome !== "cleared" && outcome !== "removed_illegal")
        throw new AcademyStudioInputError(
          "ACADEMY_H5P_REVIEW_INVALID",
          "Choose a content check outcome.",
          400,
        );
      return privateJson(await reviewH5pDraft(request, bucket, principal, id, outcome));
    }
    const authorizedDraft = await authorizeH5pDraft(principal, id, release.id);
    if (request.method === "POST" && path.length === 2) {
      if (action === "submit") {
        const draft = authorizedDraft;
        const key = `academy/h5p/${draft.organization_id}/${draft.course_id}/${draft.lesson_id}/${draft.id}/manifest.json`;
        const saved = await bucket.head(key);
        if (!saved || saved.httpEtag !== request.headers.get("if-match"))
          throw new AcademyStudioInputError(
            "ACADEMY_H5P_SAVE_CONFLICT",
            "The saved lesson changed. Reload before submitting.",
            409,
          );
        const updated = await getD1()
          .prepare(
            "UPDATE academy_h5p_drafts SET submitted_at=CURRENT_TIMESTAMP,submitted_etag=? WHERE id=? AND closed_at IS NULL AND expires_at>CURRENT_TIMESTAMP AND (submitted_etag IS ? OR submitted_etag=?)",
          )
          .bind(saved.etag, id, draft.submitted_etag, saved.etag)
          .run();
        if (!updated.meta.changes)
          throw new AcademyStudioInputError(
            "ACADEMY_H5P_SAVE_CONFLICT",
            "The editing session changed. Reopen the lesson.",
            409,
          );
        return privateJson({ submitted: true });
      }
      if (action === "save")
        return await saveAcademyH5pDraft(request, bucket, principal, id, release);
      if (action === "close") {
        await closeH5pDraft(bucket, principal, id, release.id);
        return privateJson({ closed: true });
      }
      if (action === "image")
        return await uploadAcademyH5pImage(request, bucket, principal, id, release);
    }
    if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 });
    if (action === "params")
      return await readAcademyH5pDraft(request, bucket, principal, id, release);
    if (["temp-files", "content"].includes(action))
      return await academyH5pImageResponse(request, bucket, principal, id, release);
    return new Response(null, { status: 404 });
  } catch (error) {
    const failureResponse = academyStudioError(
      error instanceof SyntaxError
        ? new AcademyStudioInputError("ACADEMY_H5P_INVALID", "Invalid editor request.", 400)
        : error,
    );
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("academy.h5p.handle", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
export const GET = handle;
export const HEAD = handle;
export const POST = handle;

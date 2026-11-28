import { getD1 } from "../../db";
import { studioScope } from "./academy-d1-studio";
import { academyH5pRelease } from "./academy-h5p-release";
import { AcademyStudioInputError, type AcademyStudioPrincipal } from "./academy-studio";
import { sha256Hex } from "./crypto";
import { h5pQuestions } from "./academy-h5p-assessment";
import { h5pReferences } from "./academy-h5p-save-attachments";
export type H5pSnapshot = {
  metadata: Record<string, unknown>;
  parameters: Record<string, unknown>;
  releaseId: string;
  video: { assetId: string; playbackId: string } | null;
  policy: { passMark: number; maxAttempts: number };
};
const invalid = (message: string, status = 409): never => {
  throw new AcademyStudioInputError("ACADEMY_H5P_REVIEW_REQUIRED", message, status);
};
export async function reviewH5pDraft(
  request: Request,
  bucket: R2Bucket,
  principal: AcademyStudioPrincipal,
  draftId: string,
) {
  if (!principal.isOwner) return invalid("TNGO review is required.", 403);
  const draft = await getD1()
    .prepare(
      `SELECT * FROM academy_h5p_drafts WHERE id=? AND organization_id=? AND release_id=? AND closed_at IS NULL AND expires_at>CURRENT_TIMESTAMP`,
    )
    .bind(draftId, principal.organizationId, academyH5pRelease.id)
    .first<{
      id: string;
      organization_id: string;
      course_id: string;
      lesson_id: string;
      created_by: string;
      main_library: string;
      submitted_etag: string | null;
    }>();
  if (!draft) return invalid("The editing session is unavailable.", 404);
  await studioScope(principal, draft.course_id);
  const manifestKey = `academy/h5p/${draft.organization_id}/${draft.course_id}/${draft.lesson_id}/${draft.id}/manifest.json`;
  const object = await bucket.get(manifestKey);
  if (
    !object ||
    object.size > 2 * 1024 * 1024 ||
    request.headers.get("if-match") !== object.httpEtag
  )
    return invalid("The saved lesson changed. Reload before review.");
  const data = await object.json<{
    metadata: Record<string, unknown>;
    parameters: Record<string, unknown>;
  }>();
  const questions = h5pQuestions(data.parameters);
  if (draft.main_library === "H5P.QuestionSet" && !questions.length)
    return invalid("Add assessed questions before review.", 422);
  const lesson = await getD1()
    .prepare(
      "SELECT mux_asset_id,mux_playback_id FROM lessons WHERE id=? AND course_id=? AND status<>'archived'",
    )
    .bind(draft.lesson_id, draft.course_id)
    .first<{ mux_asset_id: string | null; mux_playback_id: string | null }>();
  const video =
    lesson?.mux_asset_id && lesson.mux_playback_id
      ? { assetId: lesson.mux_asset_id, playbackId: lesson.mux_playback_id }
      : null;
  if (
    draft.main_library === "H5P.InteractiveVideo" &&
    (!video ||
      !JSON.stringify(data.parameters).includes(
        `https://tngo.tv/api/academy/h5p-video/${draft.lesson_id}`,
      ))
  )
    return invalid("Finish the native course video upload before review.", 422);
  const priorPolicy = await getD1()
    .prepare("SELECT pass_mark,max_attempts FROM quizzes WHERE lesson_id=?")
    .bind(draft.lesson_id)
    .first<{ pass_mark: number; max_attempts: number }>();
  const selectedPassMark =
    draft.main_library === "H5P.QuestionSet" && typeof data.parameters.passPercentage === "number"
      ? data.parameters.passPercentage
      : (priorPolicy?.pass_mark ?? 70);
  if (!Number.isInteger(selectedPassMark) || selectedPassMark < 1 || selectedPassMark > 100)
    return invalid("Choose a pass mark from 1 to 100.", 422);
  const snapshot: H5pSnapshot = {
    ...data,
    releaseId: academyH5pRelease.id,
    video,
    policy: { passMark: selectedPassMark, maxAttempts: priorPolicy?.max_attempts ?? 3 },
  };
  const body = JSON.stringify(snapshot),
    digest = await sha256Hex(body);
  const id = await sha256Hex(
    JSON.stringify([draft.organization_id, draft.course_id, draft.lesson_id, digest]),
  );
  const prefix = `academy/h5p/publications/${id}/`;
  for (const path of new Set(
    h5pReferences(
      data.parameters,
      video ? new Set([`https://tngo.tv/api/academy/h5p-video/${draft.lesson_id}`]) : new Set(),
    ).values(),
  )) {
    const source = await bucket.get(manifestKey.replace("manifest.json", "files/") + path);
    if (!source || source.size > 16 * 1024 * 1024)
      return invalid("A saved attachment is missing.", 422);
    const bytes = await source.arrayBuffer();
    const hash = await sha256Hex(bytes);
    const copied = await bucket.put(prefix + "files/" + path, bytes, {
      onlyIf: { etagDoesNotMatch: "*" },
      customMetadata: { sha256: hash },
    });
    if (!copied && (await bucket.head(prefix + "files/" + path))?.customMetadata?.sha256 !== hash)
      return invalid("Snapshot integrity failed.", 503);
  }
  const saved = await bucket.put(prefix + "manifest.json", body, {
    onlyIf: { etagDoesNotMatch: "*" },
    customMetadata: { sha256: digest },
  });
  if (!saved && (await bucket.head(prefix + "manifest.json"))?.customMetadata?.sha256 !== digest)
    return invalid("Snapshot integrity failed.", 503);
  // Reauthorize and recheck the version after copying, before establishing any
  // D1 publication authority. A concurrent edit cannot be approved accidentally.
  if (
    !(await getD1()
      .prepare(
        "SELECT id FROM academy_h5p_drafts WHERE id=? AND closed_at IS NULL AND expires_at>CURRENT_TIMESTAMP",
      )
      .bind(draftId)
      .first())
  )
    return invalid("The editing session closed during review.");
  await studioScope(principal, draft.course_id);
  if ((await bucket.head(manifestKey))?.etag !== object.etag)
    return invalid("The saved lesson changed during review.");
  const db = getD1();
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO academy_h5p_publications(id,organization_id,course_id,lesson_id,release_id,manifest_sha256,object_prefix,draft_id,reviewed_by)
      VALUES(?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        draft.organization_id,
        draft.course_id,
        draft.lesson_id,
        academyH5pRelease.id,
        digest,
        prefix,
        draftId,
        principal.accountUserId,
      ),
    db
      .prepare(
        "UPDATE lessons SET h5p_enabled=1,h5p_publication_id=?,version=version+1 WHERE id=? AND course_id=?",
      )
      .bind(id, draft.lesson_id, draft.course_id),
    db
      .prepare("INSERT OR IGNORE INTO quizzes(id,lesson_id) VALUES(?,?)")
      .bind(`h5p_${draft.lesson_id}`, draft.lesson_id),
  ]);
  return { publicationId: id, reviewed: true };
}

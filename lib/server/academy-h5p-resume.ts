import { getD1 } from "../../db";
import { authorizeH5pDraft } from "./academy-h5p-drafts";
import { academyH5pRelease } from "./academy-h5p-release";
import { h5pReferences } from "./academy-h5p-save-attachments";
import type { AcademyStudioPrincipal } from "./academy-studio";
/** A closed session stays closed. Copy its last committed working version into
 * a fresh isolated session, excluding failed-save files and expired uploads. */
export async function initializeH5pWorkingCopy(
  bucket: R2Bucket,
  principal: AcademyStudioPrincipal,
  id: string,
) {
  const draft = await authorizeH5pDraft(principal, id, academyH5pRelease.id);
  const earlier = await getD1()
    .prepare(
      `SELECT id FROM academy_h5p_drafts WHERE organization_id=? AND course_id=? AND lesson_id=? AND created_by=? AND release_id=? AND main_library=? AND id<>? AND NOT EXISTS (
        SELECT 1 FROM course_lesson_content_checks ck WHERE ck.draft_id=academy_h5p_drafts.id AND ck.outcome='removed_illegal'
      ) ORDER BY created_at DESC,id DESC LIMIT 10`,
    )
    .bind(
      draft.organization_id,
      draft.course_id,
      draft.lesson_id,
      principal.accountUserId,
      draft.release_id,
      draft.main_library,
      id,
    )
    .all<{ id: string }>();
  const root = `academy/h5p/${draft.organization_id}/${draft.course_id}/${draft.lesson_id}/`;
  for (const previous of earlier.results) {
    const manifest = await bucket.get(root + previous.id + "/manifest.json");
    if (!manifest || manifest.size > 2 * 1024 * 1024) continue;
    const body = await manifest.text(),
      saved = JSON.parse(body) as { parameters: unknown };
    for (const file of new Set(
      h5pReferences(
        saved.parameters,
        draft.muxReady
          ? new Set([`https://tngo.tv/api/academy/h5p-video/${draft.lesson_id}`])
          : new Set(),
      ).values(),
    )) {
      const object = await bucket.get(root + previous.id + "/files/" + file);
      if (!object || object.size > 16 * 1024 * 1024)
        throw new Error("Saved lesson attachment unavailable");
      await bucket.put(root + id + "/files/" + file, object.body, {
        onlyIf: { etagDoesNotMatch: "*" },
        customMetadata: object.customMetadata,
      });
    }
    await bucket.put(root + id + "/manifest.json", body, {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: "application/json" },
    });
    return;
  }
}

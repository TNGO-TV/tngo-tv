import { getD1 } from "../../db";
import { h5pReferences } from "./academy-h5p-save-attachments";
import { authorizeH5pDraft } from "./academy-h5p-drafts";
import type { AcademyStudioPrincipal } from "./academy-studio";

/** Close first, then collect. Keep tombstones: repeated sweeps also remove
 * objects from an upload which was in flight when its session was closed.
 * Published objects live under a different prefix and are never collected here.
 */
export async function closeH5pDraft(
  bucket: R2Bucket,
  principal: AcademyStudioPrincipal,
  id: string,
  releaseId: string,
) {
  await authorizeH5pDraft(principal, id, releaseId);
  await getD1()
    .prepare(
      "UPDATE academy_h5p_drafts SET closed_at=CURRENT_TIMESTAMP WHERE id=? AND created_by=? AND organization_id=?",
    )
    .bind(id, principal.accountUserId, principal.organizationId)
    .run();
  await collectH5pDrafts(getD1(), bucket, id);
}
export async function collectH5pDrafts(db: D1Database, bucket: R2Bucket, id?: string) {
  const rows = await db
    .prepare(
      `SELECT id,organization_id,course_id,lesson_id,cleanup_cursor FROM academy_h5p_drafts
    WHERE (closed_at IS NOT NULL OR expires_at<=CURRENT_TIMESTAMP) AND (? IS NULL OR id=?)
    ORDER BY last_cleaned_at,id LIMIT 100`,
    )
    .bind(id ?? null, id ?? null)
    .all<{
      id: string;
      organization_id: string;
      course_id: string;
      lesson_id: string;
      cleanup_cursor: string | null;
    }>();
  for (const row of rows.results) {
    const prefix = `academy/h5p/${row.organization_id}/${row.course_id}/${row.lesson_id}/${row.id}/`;
    const manifest = await bucket.get(prefix + "manifest.json");
    const retained = new Set([prefix + "manifest.json"]);
    if (manifest) {
      if (manifest.size > 2 * 1024 * 1024) continue; // Corrupt manifests require repair, never destructive guessing.
      try {
        const saved = await manifest.json<{ parameters: unknown }>();
        for (const file of h5pReferences(
          saved.parameters,
          new Set([`https://tngo.tv/api/academy/h5p-video/${row.lesson_id}`]),
        ).values())
          retained.add(prefix + "files/" + file);
      } catch {
        continue;
      }
    }
    const page = await bucket.list({
      prefix,
      limit: 1000,
      cursor: row.cleanup_cursor ?? undefined,
    });
    const orphans = page.objects
      .filter((object) => !retained.has(object.key))
      .map((object) => object.key);
    if (orphans.length) await bucket.delete(orphans);
    await db
      .prepare(
        "UPDATE academy_h5p_drafts SET closed_at=COALESCE(closed_at,CURRENT_TIMESTAMP),last_cleaned_at=CURRENT_TIMESTAMP,cleanup_cursor=? WHERE id=?",
      )
      .bind(page.truncated ? page.cursor : null, row.id)
      .run();
  }
  return rows.results.length;
}

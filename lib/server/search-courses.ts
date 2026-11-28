import { getD1 } from "../../db";
import { opaqueId } from "../domain/social";
/** T3 can append these statements to its existing publish/unpublish D1 batch. */
export function courseSearchStatements(courseId: string) {
  const id = opaqueId(courseId),
    db = getD1();
  return [
    db.prepare("DELETE FROM tngo_search_documents WHERE id=?").bind("d1-course:" + id),
    db
      .prepare(
        "INSERT INTO tngo_search_documents(id,kind,target_id,title,body) SELECT 'd1-course:'||id,'courses',id,title,summary FROM courses WHERE id=? AND organization_id='org_tngo' AND status='published'",
      )
      .bind(id),
  ];
}
export async function publicSearchCourse(id: string, native: boolean) {
  if (native)
    return getD1()
      .prepare(
        "SELECT slug,title FROM courses WHERE id=? AND organization_id='org_tngo' AND status='published'",
      )
      .bind(id)
      .first<{ slug: string; title: string }>();
  // Once native Academy exists it is authoritative; stale legacy candidates cannot reappear.
  if (
    await getD1()
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='courses'")
      .first()
  )
    return null;
  // Same D1 catalogue gates.
  return getD1()
    .prepare(
      `SELECT p.slug,p.title FROM academy_courses c JOIN programmes p ON p.id=c.programme_id AND p.organization_id=c.organization_id AND p.status='published' AND p.rights_confirmed=1
      JOIN channels i ON i.id=c.instructor_channel_id AND i.organization_id=c.organization_id AND i.channel_type='instructor' AND i.verification_status='verified' AND i.publishing_status='active'
      JOIN academy_instructor_profiles ip ON ip.channel_id=i.id AND ip.organization_id=c.organization_id AND ip.verification_status='verified' AND ip.status='active'
      JOIN channels a ON a.id=c.academy_channel_id AND a.organization_id=c.organization_id
      WHERE c.programme_id=? AND c.organization_id='org_tngo' AND c.status='published' AND c.published_at IS NOT NULL AND c.automatic_publish=0 AND c.automatic_syndication=0`,
    )
    .bind(id)
    .first<{ slug: string; title: string }>();
}

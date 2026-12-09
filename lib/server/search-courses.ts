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
/** Academy courses live in one table, `courses`; only published ones are found. */
export async function publicSearchCourse(id: string) {
  return getD1()
    .prepare(
      "SELECT slug,title FROM courses WHERE id=? AND organization_id='org_tngo' AND status='published'",
    )
    .bind(id)
    .first<{ slug: string; title: string }>();
}

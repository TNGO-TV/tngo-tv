/** "removed": the upload was removed as illegal (stored as 'needs_changes', see
 * lib/domain/content-check.ts). */
export type StudioMediaMail = {
  id: string;
  event: "published" | "removed";
  recipient: string;
  note: string;
  mediaId: string;
};
/** Thread 1 supplies the SES sender. This boundary is exercised with a local sender stub. */
export type StudioMediaSender = (
  message: StudioMediaMail & { subject: string; text: string },
) => Promise<void>;
export function studioMediaMailStatement(
  db: D1Database,
  input: { id: string; mediaId: string; event: StudioMediaMail["event"]; note: string; at: string },
) {
  return db
    .prepare(
      `INSERT OR IGNORE INTO studio_media_mail(id,media_id,organization_id,event,recipient_email,note,created_at)
    SELECT ?,media.id,media.organization_id,?,upload.initiated_by,?,?
    FROM official_channel_media media JOIN media_uploads upload ON upload.target_media_id=media.id AND upload.organization_id=media.organization_id AND upload.asset_id=media.archive_asset_id
    WHERE media.id=? AND media.organization_id='org_tngo' AND changes()=1`,
    )
    .bind(
      input.id,
      input.event === "removed" ? "needs_changes" : input.event,
      input.note,
      input.at,
      input.mediaId,
    );
}
export async function deliverStudioMediaMail(db: D1Database, sender: StudioMediaSender) {
  const rows = await db
    .prepare(
      "SELECT id,media_id AS mediaId,CASE event WHEN 'needs_changes' THEN 'removed' ELSE event END AS event,recipient_email AS recipient,note FROM studio_media_mail WHERE status='pending' ORDER BY created_at,id LIMIT 25",
    )
    .all<StudioMediaMail>();
  let sent = 0;
  for (const item of rows.results) {
    await sender({
      ...item,
      subject: item.event === "published" ? "Upload published" : "Upload removed",
      text:
        item.event === "published"
          ? "Your upload is published."
          : `Your upload was removed because it is illegal.\n\nReason: ${item.note}`,
    });
    await db
      .prepare(
        "UPDATE studio_media_mail SET status='sent',sent_at=? WHERE id=? AND status='pending'",
      )
      .bind(new Date().toISOString(), item.id)
      .run();
    sent++;
  }
  return { sent };
}

import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const rows = await getD1()
    .prepare(
      `SELECT submission.id,submission.version,submission.status,submission.review_note AS note,
    channel.slug,channel.name AS channelName,revision.title
    FROM creator_submissions submission JOIN channels channel ON channel.id=submission.channel_id AND channel.organization_id=submission.organization_id
    JOIN creator_submission_revisions revision ON revision.submission_id=submission.id AND revision.revision=submission.draft_revision
    WHERE submission.organization_id=? AND channel.channel_type='creator' AND submission.status IN ('submitted','changes_requested')
    ORDER BY submission.updated_at,submission.id LIMIT 200`,
    )
    .bind(auth.organizationId)
    .all();
  return Response.json(
    { items: rows.results },
    { headers: { "cache-control": "private, no-store" } },
  );
}

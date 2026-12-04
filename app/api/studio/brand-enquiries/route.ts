import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const url = new URL(request.url);
  const status = url.searchParams.get("status")?.trim() ?? "";
  const allowedStatus = new Set(["new", "reviewed", "forwarded", "closed", "spam"]);
  const filterStatus = allowedStatus.has(status) ? status : "";
  const result = await getD1()
    .prepare(
      `
      SELECT be.id, be.public_reference AS publicReference,
             be.recipient_label AS recipientLabel,
             be.recipient_email AS recipientEmail,
             be.sender_name AS senderName, be.reply_email AS replyEmail,
             be.country, be.subject, be.message, be.status, be.version,
             be.handled_by AS handledBy, be.handled_at AS handledAt,
             be.created_at AS createdAt, be.updated_at AS updatedAt,
             c.name AS channelName, c.slug AS channelSlug
      FROM brand_enquiries be
      JOIN channels c
        ON c.id = be.channel_id AND c.organization_id = be.organization_id
      WHERE be.organization_id = ? AND (? = '' OR be.status = ?)
      ORDER BY CASE be.status WHEN 'new' THEN 0 ELSE 1 END, be.created_at DESC
      LIMIT 100
    `,
    )
    .bind(auth.organizationId, filterStatus, filterStatus)
    .all();
  return Response.json(
    { enquiries: result.results },
    { headers: { "cache-control": "private, no-store" } },
  );
}

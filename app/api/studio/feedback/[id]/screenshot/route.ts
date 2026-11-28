import { getD1 } from "../../../../../../db";
import { requireInvitationOwner as requireStudioOwner } from "../../../../../../lib/server/invitations-auth";
import { getMediaBucket } from "../../../../../../lib/server/storage";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const { id } = await params;
  const row = await getD1()
    .prepare("SELECT screenshot_key key,screenshot_type type FROM member_feedback WHERE id=?")
    .bind(id)
    .first<{ key: string | null; type: string | null }>();
  const object = row?.key ? await getMediaBucket().get(row.key) : null;
  if (!object) return new Response(null, { status: 404 });
  return new Response(object.body, {
    headers: {
      "content-type": row!.type ?? "application/octet-stream",
      "content-disposition": "inline",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

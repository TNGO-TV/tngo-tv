import { getD1 } from "../../../../../../db";
import { getCustomerContext } from "../../../../../../lib/server/customer-context";
import { requireSameOrigin } from "../../../../../../lib/server/request";
import { getVerifiedBrandChannel } from "../../../../../../lib/server/founding-brand-channels";
const headers = { "cache-control": "private, no-store" };
type Context = { params: Promise<{ slug: string }> };
async function handle(request: Request, { params }: Context) {
  const user = getCustomerContext()?.user;
  if (!user) return Response.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401, headers });
  if (request.method !== "GET") {
    const denied = requireSameOrigin(request);
    if (denied) return denied;
  }
  const { slug } = await params,
    channel = await getVerifiedBrandChannel(slug);
  if (!channel) return Response.json({ error: "CHANNEL_NOT_FOUND" }, { status: 404, headers });
  const db = getD1();
  if (request.method === "PUT")
    await db
      .prepare(
        "INSERT OR IGNORE INTO brand_channel_follows (organization_id,channel_id,account_user_id) VALUES ('org_tngo',?,?)",
      )
      .bind(channel.id, user.accountUserId)
      .run();
  if (request.method === "DELETE")
    await db
      .prepare(
        "DELETE FROM brand_channel_follows WHERE organization_id='org_tngo' AND channel_id=? AND account_user_id=?",
      )
      .bind(channel.id, user.accountUserId)
      .run();
  const row = await db
    .prepare(
      "SELECT 1 AS following FROM brand_channel_follows WHERE organization_id='org_tngo' AND channel_id=? AND account_user_id=?",
    )
    .bind(channel.id, user.accountUserId)
    .first();
  return Response.json({ following: Boolean(row) }, { headers });
}
export const GET = handle;
export const PUT = handle;
export const DELETE = handle;

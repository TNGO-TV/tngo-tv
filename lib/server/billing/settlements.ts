import { json, type BillingRequest } from "./response";
import {
  connectBillingAccount,
  listBillingSettlements,
  payBillingSettlement,
} from "../billing-settlements";
import { requireStudioOwner } from "../studio";
export async function settlements({ db, user, mutation, scope, input, request }: BillingRequest) {
  if (!mutation) {
    if (scope === "creator-settlements")
      return json({ rows: await listBillingSettlements(db, user.accountUserId) });
    const auth = await requireStudioOwner(request);
    if (auth.response) return auth.response;
    return json({ rows: await listBillingSettlements(db, null) });
  }
  if (input.action === "connect") {
    const recipient = await db
      .prepare(
        "SELECT 1 FROM channel_memberships m JOIN channels c ON c.id=m.channel_id AND c.organization_id=m.organization_id WHERE m.account_user_id=? AND m.status='active' AND m.role IN('brand_admin','brand_editor') AND c.organization_id='org_tngo' AND c.channel_type IN('creator','instructor') LIMIT 1",
      )
      .bind(user.accountUserId)
      .first();
    if (!recipient) return json({ code: "CREATOR_REQUIRED" }, 403);
    return json(await connectBillingAccount(db, user.accountUserId, user.email));
  }
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  if (input.action === "pay") return json(await payBillingSettlement(db, String(input.id)));

  return json({ code: "INVALID_ACTION" }, 400);
}

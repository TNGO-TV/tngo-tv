import { json, type BillingRequest } from "./response";
import {
  billingOrders,
  createAdvertisingInvoice,
  startBillingPayment,
  cancelBillingOrder,
} from "../native-billing";
export async function advertising({ db, user, mutation, owner, input, request }: BillingRequest) {
  if (!mutation) {
    const rows = await billingOrders(
      db,
      owner ? null : user.accountUserId,
      new URL(request.url).searchParams.get("cursor"),
      "advertising",
    );
    return json({ rows, nextCursor: rows.nextCursor });
  }
  if (input.action === "create" && owner) return json(await createAdvertisingInvoice(db, input));
  if (input.action === "pay" && !owner)
    return json(await startBillingPayment(db, String(input.id), user.accountUserId, user.email));
  if (input.action === "cancel" && owner)
    return json(
      await cancelBillingOrder(db, String(input.id), user.accountUserId, true, "advertising"),
    );

  return json({ code: "INVALID_ACTION" }, 400);
}

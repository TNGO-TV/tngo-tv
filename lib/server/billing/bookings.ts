import { json, type BillingRequest } from "./response";
import {
  billingOrders,
  addAvailability,
  reserveBooking,
  startBillingPayment,
  cancelBillingOrder,
} from "../native-billing";
export async function bookings({ db, user, scope, input, instructor, mutation }: BillingRequest) {
  if (!mutation) {
    if (instructor)
      return json({
        rows: [
          ...(
            await db
              .prepare(
                "SELECT o.* FROM billing_orders o WHERE o.beneficiary_account_user_id=? ORDER BY o.created_at DESC LIMIT 100",
              )
              .bind(user.accountUserId)
              .all()
          ).results,
          ...(
            await db
              .prepare(
                "SELECT id,title,starts_at,ends_at,amount_minor,currency,'available' AS status FROM billing_availability s WHERE instructor_account_user_id=? AND active=1 AND NOT EXISTS(SELECT 1 FROM billing_orders o WHERE o.slot_id=s.id AND o.status NOT IN('cancelled','refunded','failed','expired')) ORDER BY starts_at LIMIT 100",
              )
              .bind(user.accountUserId)
              .all()
          ).results,
        ],
        availability: (
          await db
            .prepare(
              "SELECT * FROM billing_availability WHERE instructor_account_user_id=? ORDER BY starts_at DESC LIMIT 100",
            )
            .bind(user.accountUserId)
            .all()
        ).results,
      });
    return json({
      rows: (await billingOrders(db, user.accountUserId)).filter((o) => o.kind === "booking"),
    });
  }
  if (input.action === "availability" && instructor)
    return json(await addAvailability(db, user.accountUserId, input));
  if (input.action === "book" && scope === "bookings") {
    const order = await reserveBooking(db, user.accountUserId, String(input.slotId));
    return json(await startBillingPayment(db, order, user.accountUserId, user.email));
  }
  if (input.action === "pay" && scope === "bookings")
    return json(await startBillingPayment(db, String(input.id), user.accountUserId, user.email));
  if (input.action === "cancel") {
    if (instructor) {
      const slot = await db
        .prepare("SELECT id FROM billing_availability WHERE id=? AND instructor_account_user_id=?")
        .bind(input.id, user.accountUserId)
        .first();
      if (slot) {
        await db
          .prepare(
            "UPDATE billing_availability SET active=0 WHERE id=? AND instructor_account_user_id=?",
          )
          .bind(input.id, user.accountUserId)
          .run();
        return json({ status: "cancelled" });
      }
    }
    return json(await cancelBillingOrder(db, String(input.id), user.accountUserId));
  }

  return json({ code: "INVALID_ACTION" }, 400);
}

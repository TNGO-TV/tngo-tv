import { readPageCursor, cursorPage } from "../../domain/page-cursor";
import { CommerceError } from "../../domain/commerce-policy";
import { json, type BillingRequest } from "./response";
import {
  billingOrders,
  addAvailability,
  reserveBooking,
  startBillingPayment,
  cancelBillingOrder,
} from "../native-billing";
export async function bookings({
  db,
  user,
  scope,
  input,
  instructor,
  mutation,
  request,
}: BillingRequest) {
  if (!mutation) {
    if (instructor) {
      const key = `instructor:${user.accountUserId}`;
      const after = readPageCursor(new URL(request.url).searchParams.get("cursor"), key, () => {
        throw new CommerceError("INVALID_CURSOR", 400);
      });
      const found = (
        await db
          .prepare(
            `SELECT * FROM (
        SELECT id,title,amount_minor,currency,status,created_at AS page_at,'order:'||id AS page_key,NULL starts_at,NULL ends_at FROM billing_orders WHERE beneficiary_account_user_id=?
        UNION ALL SELECT id,title,amount_minor,currency,'available',starts_at,'slot:'||id,starts_at,ends_at FROM billing_availability s WHERE instructor_account_user_id=? AND active=1 AND NOT EXISTS(SELECT 1 FROM billing_orders o WHERE o.slot_id=s.id AND o.status NOT IN('cancelled','refunded','failed','expired'))
      ) WHERE (? IS NULL OR page_at<? OR (page_at=? AND page_key>?)) ORDER BY page_at DESC,page_key LIMIT 101`,
          )
          .bind(
            user.accountUserId,
            user.accountUserId,
            after?.[0] ?? null,
            after?.[0] ?? null,
            after?.[0] ?? null,
            after?.[1] ?? null,
          )
          .all<{ page_at: string; page_key: string; status: string }>()
      ).results;
      const rows = cursorPage(found, 100, key, (row) => [row.page_at, row.page_key]);
      return json({
        rows,
        availability: rows.filter((row) => row.status === "available"),
        nextCursor: rows.nextCursor,
      });
    }
    const rows = await billingOrders(
      db,
      user.accountUserId,
      new URL(request.url).searchParams.get("cursor"),
      "booking",
    );
    return json({ rows, nextCursor: rows.nextCursor });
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

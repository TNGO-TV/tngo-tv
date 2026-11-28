import { json, type BillingRequest } from "./response";
import { billingOrders } from "../native-billing";
import { listBillingSettlements } from "../billing-settlements";
export async function invoices({ db, user }: BillingRequest) {
  const orders = await billingOrders(db, user.accountUserId);
  const courses = (
    await db
      .prepare(
        "SELECT o.id,c.title,o.amount_minor,o.currency,o.status,o.created_at FROM academy_d1_checkouts o JOIN courses c ON c.id=o.course_id WHERE o.account_user_id=? ORDER BY o.created_at DESC LIMIT 100",
      )
      .bind(user.accountUserId)
      .all()
  ).results;
  const creatorInvoices = await listBillingSettlements(db, user.accountUserId);
  return json({ rows: [...orders, ...courses, ...creatorInvoices] });
}

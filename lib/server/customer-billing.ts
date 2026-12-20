import { CommerceError, assertMinorUnits } from "../domain/commerce-policy";

type Database = D1Database | D1DatabaseSession;
type BillingRow = {
  orderId: string;
  courseId: string;
  title: string;
  slug: string;
  amountMinor: number;
  status: string;
  createdAt: string;
  paidAt: string | null;
};
/**
 * Academy course purchases (academy_d1_checkouts, the only course checkout) for the exact verified
 * account subject, never an email or a request-supplied customer ID.
 */
export async function getCustomerBillingHistory(db: Database, accountUserId: string) {
  if (typeof window !== "undefined") throw new CommerceError("SERVER_ONLY", 403);
  if (
    typeof accountUserId !== "string" ||
    !/^(?:clerk:user_[A-Za-z0-9]+|trigger:[A-Za-z0-9._:-]{1,180})$/.test(accountUserId) ||

    accountUserId.length > 200
  )
    throw new CommerceError("ACCOUNT_REQUIRED", 401);
  const result = await db
    .prepare(
      `SELECT o.id AS orderId,o.course_id AS courseId,c.title,c.slug,
      o.amount_minor AS amountMinor,o.status,o.created_at AS createdAt,o.paid_at AS paidAt
    FROM academy_d1_checkouts o JOIN courses c ON c.id=o.course_id
    WHERE o.account_user_id=? AND o.currency='USD' AND o.status IN ('open','paid','refunded','disputed')
    ORDER BY o.created_at DESC,o.id DESC LIMIT 51`,
    )
    .bind(accountUserId)
    .all<BillingRow>();
  const orders = (result.results ?? []).slice(0, 50).map((row) => {
    assertMinorUnits(row.amountMinor);
    return {
      orderId: row.orderId,
      courseId: row.courseId,
      title: row.title,
      amountMinor: row.amountMinor,
      currency: "USD" as const,
      status: row.status,
      refundedMinor: row.status === "refunded" ? row.amountMinor : null,
      paymentVerified: row.status === "paid" && Boolean(row.paidAt),
      createdAt: row.createdAt,
      statusHref: "/academy/courses/" + encodeURIComponent(row.slug),
    };
  });
  return {
    orders,
    hasMore: (result.results ?? []).length > 50,
    invoices: { status: "not_connected" as const },
    subscriptionStatusHref: "/api/account/subscription" as const,
  };
}
export type CustomerBillingHistory = Awaited<ReturnType<typeof getCustomerBillingHistory>>;

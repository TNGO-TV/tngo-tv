import { CommerceError, assertMinorUnits } from "../domain/commerce-policy";
import { createCommittedAcademyOrderSource } from "./academy-order-source";

type Database = D1Database | D1DatabaseSession;
type BillingRow = {
  orderId: string;
  courseId: string;
  title: string;
  amountMinor: number;
  currency: string;
  mode: string;
  status: string;
  createdAt: string;
  updatedAt: string;
};
/** Exact verified account subject, never email or a request-supplied customer ID. */
export async function getCustomerBillingHistory(db: Database, accountUserId: string) {
  if (typeof window !== "undefined") throw new CommerceError("SERVER_ONLY", 403);
  if (
    typeof accountUserId !== "string" ||
    !/^clerk:user_[A-Za-z0-9]+$/.test(accountUserId) ||
    accountUserId.length > 200
  )
    throw new CommerceError("ACCOUNT_REQUIRED", 401);
  const result = await db
    .prepare(
      `SELECT o.id AS orderId,o.course_id AS courseId,p.title,
      o.price_minor AS amountMinor,o.currency,o.mode,o.status,o.created_at AS createdAt,o.updated_at AS updatedAt
    FROM academy_checkout_orders o JOIN programmes p ON p.id=o.course_id AND p.organization_id=o.organization_id
    WHERE o.organization_id='org_tngo' AND o.account_user_id=?
      AND o.provider='stripe' AND o.mode='test' AND o.currency='USD'
    ORDER BY o.created_at DESC,o.id DESC LIMIT 51`,
    )
    .bind(accountUserId)
    .all<BillingRow>();
  const source = createCommittedAcademyOrderSource({ db });
  const orders = [];
  for (const row of (result.results ?? []).slice(0, 50)) {
    assertMinorUnits(row.amountMinor);
    const terminal = ["paid", "refunded", "disputed"].includes(row.status);
    const proof = terminal ? await source.get(row.orderId) : null;
    if (proof && proof.accountUserId !== accountUserId)
      throw new CommerceError("BILLING_UNAVAILABLE", 503);
    orders.push({
      orderId: row.orderId,
      courseId: row.courseId,
      title: row.title,
      amountMinor: row.amountMinor,
      currency: "USD" as const,
      mode: "test" as const,
      status: terminal ? (proof?.nativePaymentStatus ?? "verification_pending") : row.status,
      refundedMinor: proof
        ? (proof.refundedMinor ?? (proof.nativePaymentStatus === "refunded" ? row.amountMinor : 0))
        : null,
      paymentVerified: Boolean(proof),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      statusHref: "/academy/checkout/" + encodeURIComponent(row.orderId),
    });
  }
  return {
    orders,
    hasMore: (result.results ?? []).length > 50,
    mode: "test" as const,
    invoices: { status: "not_connected" as const },
    subscriptionStatusHref: "/api/account/subscription" as const,
  };
}
export type CustomerBillingHistory = Awaited<ReturnType<typeof getCustomerBillingHistory>>;

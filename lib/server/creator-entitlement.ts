/**
 * Creator paid-service entitlement (Task 10).
 *
 * A creator channel may submit and release films only while one of its
 * USD 100/month subscriptions is provider-active AND its latest invoice is a
 * verified Stripe payment for the CURRENT period, not disputed and not fully
 * refunded. An unpaid, open, voided or uncollectible invoice never entitles.
 * Cancel-at-period-end keeps the paid period; access ends when it ends.
 *
 * The SQL fragment is used inside the same atomic statements that perform the
 * gated write, so a lapse between check and write cannot slip through.
 */
type Database = D1Database | D1DatabaseSession;

/** Binds, in order: channelId, nowSeconds, nowSeconds. */
export const creatorPaidEntitlementSql = `EXISTS (SELECT 1 FROM creator_subscriptions entitled_sub
 JOIN creator_subscription_invoices entitled_inv
  ON entitled_inv.id=entitled_sub.latest_invoice_id AND entitled_inv.subscription_id=entitled_sub.id
 WHERE entitled_sub.organization_id='org_tngo' AND entitled_sub.channel_id=? AND entitled_sub.status='active'
  AND entitled_inv.status='paid' AND entitled_inv.paid_minor=10000 AND entitled_inv.disputed=0
  AND entitled_inv.refunded_minor<entitled_inv.paid_minor AND entitled_inv.period_end=entitled_sub.current_period_end
  AND entitled_sub.current_period_start<=? AND entitled_sub.current_period_end>?)`;

export const nowSeconds = () => Math.floor(Date.now() / 1000);

export function creatorPaidEntitlementBinds(channelId: string, now = nowSeconds()) {
  return [channelId, now, now] as const;
}

export type CreatorEntitlement =
  { active: true; periodEnd: number } | { active: false; periodEnd: null };

/** Read-only check used for friendly errors and UI readiness; writes must also use the SQL guard. */
export async function getCreatorEntitlement(
  db: Database,
  channelId: string,
  now = nowSeconds(),
): Promise<CreatorEntitlement> {
  const row = await db
    .prepare(
      `SELECT MAX(entitled_sub.current_period_end) AS periodEnd ${creatorPaidEntitlementSql.slice("EXISTS (SELECT 1 ".length, -1)}`,
    )
    .bind(...creatorPaidEntitlementBinds(channelId, now))
    .first<{ periodEnd: number | null }>();
  const periodEnd = row?.periodEnd;
  return typeof periodEnd === "number" && Number.isSafeInteger(periodEnd)
    ? { active: true, periodEnd }
    : { active: false, periodEnd: null };
}

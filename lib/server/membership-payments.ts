type Event = { id: string; created: number; type: string; dataObject: Record<string, unknown> };
export async function reverseMembershipPayment(
  db: Pick<D1Database, "prepare" | "batch">,
  event: Event,
  hash: string,
  payment: { account: string; subscription: string },
) {
  const o = event.dataObject;
  const dispute = event.type === "charge.dispute.created" && o.object === "dispute";
  const refund =
    (event.type === "charge.refunded" && o.object === "charge" && Number(o.amount_refunded) > 0) ||
    (["refund.created", "refund.updated"].includes(event.type) &&
      o.object === "refund" &&
      o.status === "succeeded" &&
      Number(o.amount) > 0);
  if (o.livemode !== false || (!dispute && !refund)) return false;
  const status = dispute ? "disputed" : "refunded";
  await db.batch([
    db
      .prepare(
        `UPDATE memberships SET status=?,version=version+1 WHERE account_user_id=? AND stripe_subscription_id=?
    AND status NOT IN ('refunded','disputed') AND NOT EXISTS(SELECT 1 FROM membership_events WHERE stripe_event_id=?)`,
      )
      .bind(status, payment.account, payment.subscription, event.id),
    db
      .prepare(
        `INSERT INTO membership_events(stripe_event_id,account_user_id,stripe_subscription_id,payload_sha256,event_type,created)
    VALUES(?,?,?,?,?,?) ON CONFLICT(stripe_event_id) DO NOTHING`,
      )
      .bind(event.id, payment.account, payment.subscription, hash, event.type, event.created),
  ]);
  return true;
}

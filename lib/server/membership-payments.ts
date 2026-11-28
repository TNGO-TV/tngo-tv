import { cancelMembershipSubscription } from "./membership";
import { retrieveStripeTestObject } from "./stripe-academy";
type Payment = {
  charge: string;
  invoice: string;
  intent: string;
  account: string;
  subscription: string;
  amount: number;
};
type Event = { id: string; created: number; type: string; dataObject: Record<string, unknown> };
type Db = Pick<D1Database, "prepare" | "batch">;

export async function reverseMembershipPayment(
  db: Db,
  event: Event,
  hash: string,
  payment: Payment,
) {
  const { account, subscription } = payment;
  const receipt = db
    .prepare("SELECT payload_sha256 AS hash FROM membership_events WHERE stripe_event_id=?")
    .bind(event.id);
  const old = await receipt.first<{ hash: string }>();
  if (old && old.hash !== hash) throw new Error("Conflicting membership reversal");
  if (!old) {
    const o = event.dataObject;
    const dispute = event.type === "charge.dispute.created" && o.object === "dispute";
    const refund =
      (event.type === "charge.refunded" && o.object === "charge") ||
      (o.object === "refund" && o.status === "succeeded");
    if (o.livemode !== false || (o.payment_intent && o.payment_intent !== payment.intent))
      throw new Error("Invalid membership reversal");
    let full = false;
    if (refund) {
      const charge = await retrieveStripeTestObject<{
        id: string;
        object: string;
        livemode: boolean;
        payment_intent: string;
        amount_captured: number;
        amount_refunded: number;
      }>("/v1/charges/" + payment.charge);
      if (
        charge.id !== payment.charge ||
        charge.livemode !== false ||
        charge.object !== "charge" ||
        charge.payment_intent !== payment.intent ||
        charge.amount_captured !== payment.amount
      )
        throw new Error("Invalid membership charge");
      if (charge.amount_refunded === payment.amount) {
        // Stripe can collect the next invoice before its signed renewal reaches D1.
        const query = new URLSearchParams({ subscription, status: "paid", limit: "100" });
        do {
          const page = await retrieveStripeTestObject<{
            has_more: boolean;
            data: {
              id: string;
              object: string;
              livemode: boolean;
              status: string;
              amount_paid: number;
              subscription?: string;
              parent?: { subscription_details?: { subscription: string } };
            }[];
          }>("/v1/invoices?" + query);
          const latest = page.data.find((i) => i.amount_paid > 0);
          if (latest) {
            if (
              latest.object !== "invoice" ||
              latest.livemode !== false ||
              latest.status !== "paid" ||
              (latest.parent?.subscription_details?.subscription ?? latest.subscription) !==
                subscription
            )
              throw new Error("Invalid latest membership invoice");
            full = latest.id === payment.invoice;
            break;
          }
          const cursor = page.data.at(-1)?.id;
          if (!page.has_more || !cursor || cursor === query.get("starting_after"))
            throw new Error("Missing paid membership invoice");
          query.set("starting_after", cursor);
        } while (true);
      }
    }
    const reason = dispute ? "disputed" : "refunded";
    await db.batch([
      db
        .prepare(
          `INSERT INTO membership_reversals(event_id,subscription_id,reason,charge_id)
        SELECT ?,?,?,p.charge_id FROM membership_payments p JOIN memberships m ON m.stripe_subscription_id=p.stripe_subscription_id
        WHERE p.charge_id=? AND (? OR (? AND m.status<>'disputed' AND NOT EXISTS(SELECT 1 FROM membership_payments newer WHERE newer.stripe_subscription_id=p.stripe_subscription_id AND newer.period_end>p.period_end)))
        ON CONFLICT DO NOTHING`,
        )
        .bind(event.id, subscription, reason, payment.charge, Number(dispute), Number(full)),
      db
        .prepare(
          "UPDATE memberships SET status=?,version=version+1 WHERE stripe_subscription_id=? AND status<>? AND EXISTS(SELECT 1 FROM membership_reversals WHERE event_id=?) AND NOT EXISTS(SELECT 1 FROM membership_events WHERE stripe_event_id=?)",
        )
        .bind(reason, subscription, reason, event.id, event.id),
      db
        .prepare(
          "INSERT INTO membership_events(stripe_event_id,account_user_id,stripe_subscription_id,payload_sha256,event_type,created) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
        )
        .bind(event.id, account, subscription, hash, event.type, event.created),
    ]);
  }
  if ((await receipt.first<{ hash: string }>())?.hash !== hash)
    throw new Error("Conflicting membership reversal");
  await finishMembershipReversal(db, event.id);
}

export async function finishMembershipReversal(db: Db, eventId: string) {
  const pending = await db
    .prepare(
      "SELECT r.reason,r.subscription_id AS subscription,r.charge_id AS charge,p.account_user_id AS account FROM membership_reversals r JOIN membership_payments p ON p.charge_id=r.charge_id WHERE r.event_id=? AND r.finished=0",
    )
    .bind(eventId)
    .first<{ reason: string; subscription: string; account: string; charge: string }>();
  if (!pending) return;
  const { subscription, account } = pending;
  const sub = await retrieveStripeTestObject<{
    id: string;
    object: string;
    livemode: boolean;
    status: string;
    metadata: Record<string, string>;
  }>("/v1/subscriptions/" + subscription);
  if (
    sub.id !== subscription ||
    sub.object !== "subscription" ||
    sub.livemode !== false ||
    sub.metadata?.tngo_account_user_id !== account ||
    sub.metadata.tngo_plan_id !== "tngo_membership"
  )
    throw new Error("Invalid membership subscription");
  if (sub.status !== "canceled") await cancelMembershipSubscription(subscription);
  await db.batch([
    db
      .prepare(
        "UPDATE memberships SET status='canceled',version=version+1 WHERE stripe_subscription_id=? AND status='refunded' AND ?='refunded'",
      )
      .bind(subscription, pending.reason),
    db
      .prepare(
        "INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo','stripe',?,'membership_subscription',?,?,?) ON CONFLICT DO NOTHING",
      )
      .bind(
        "membership." + pending.reason + ":" + subscription,
        "membership." + pending.reason,
        subscription,
        eventId,
        JSON.stringify({ charge: pending.charge }),
      ),
    db.prepare("UPDATE membership_reversals SET finished=1 WHERE event_id=?").bind(eventId),
  ]);
}

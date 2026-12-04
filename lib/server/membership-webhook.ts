import { finishMembershipReversal } from "./membership-payments";
import { refundDuplicatePayment } from "./membership-refunds";
import { membershipCharge } from "./membership-charge";
import { membershipPlan, isMembershipPrice, cancelMembershipSubscription } from "./membership";
import { retrieveStripeTestObject } from "./stripe-academy";

type Event = { id: string; type: string; created: number; dataObject: Record<string, unknown> };
type Subscription = {
  id: string;
  object: string;
  livemode: boolean;
  customer: string;
  status: string;
  cancel_at_period_end: boolean;
  metadata: { tngo_plan_id?: string; tngo_account_user_id?: string };
  current_period_end?: number;
  items: {
    has_more: boolean;
    data: {
      price: { id: string; lookup_key: string; type: string; livemode: boolean };
      current_period_end?: number;
    }[];
  };
  latest_invoice: null | {
    id: string;
    object: string;
    livemode: boolean;
    customer: string;
    status: string;
    amount_paid: number;
    currency: string;
    lines: {
      data: {
        amount: number;
        period: { end: number };
        pricing?: { price_details?: { price: string } };
        price?: { id: string };
      }[];
    };
    subscription?: string;
    parent?: { subscription_details?: { subscription: string } };
  };
};
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

export function membershipEventSubscription(event: Event) {
  const object = event.dataObject;
  const subscriptionEvent =
    event.type.startsWith("customer.subscription.") && object.object === "subscription";
  const details = record(record(object.parent).subscription_details ?? object.subscription_details);
  const metadata = record(subscriptionEvent ? object.metadata : details.metadata);
  if (
    metadata.tngo_plan_id !== membershipPlan ||
    (!subscriptionEvent && !(event.type.startsWith("invoice.") && object.object === "invoice"))
  )
    return null;
  const id = subscriptionEvent ? object.id : (details.subscription ?? object.subscription);
  if (typeof id !== "string" || !/^sub_[A-Za-z0-9]+$/.test(id))
    throw new Error("Invalid membership subscription");
  return id;
}

export async function applyMembershipEvent(
  db: Pick<D1Database, "prepare" | "batch">,
  event: Event,
  subscriptionId: string,
  hash: string,
) {
  const receipt = db
    .prepare(
      "SELECT payload_sha256 AS hash, duplicate_action AS action, EXISTS(SELECT 1 FROM membership_reversals WHERE event_id=stripe_event_id AND finished=0) AS reversal FROM membership_events WHERE stripe_event_id=?",
    )
    .bind(event.id);
  const replay = await receipt.first<{ hash: string; action: string | null; reversal: number }>();
  if (replay) {
    if (replay.hash !== hash) throw new Error("Conflicting membership event");
    if (replay.reversal) await finishMembershipReversal(db, event.id);
    if (replay.action !== "pending") return;
  }
  const sub = await retrieveStripeTestObject<Subscription>(
    `/v1/subscriptions/${subscriptionId}?expand[]=latest_invoice`,
  );
  const account = sub.metadata?.tngo_account_user_id;
  const item = sub.items?.data?.[0];
  if (
    sub.livemode !== false ||
    sub.object !== "subscription" ||
    sub.id !== subscriptionId ||
    sub.metadata?.tngo_plan_id !== membershipPlan ||
    typeof account !== "string" ||
    !account ||
    typeof sub.customer !== "string" ||
    !/^cus_[A-Za-z0-9]+$/.test(sub.customer) ||
    sub.items.has_more ||
    sub.items.data.length !== 1 ||
    !isMembershipPrice(item?.price) ||
    typeof sub.cancel_at_period_end !== "boolean"
  )
    throw new Error("Invalid membership evidence");
  async function finishDuplicate() {
    const invoice = sub.latest_invoice;
    const paid = invoice?.status === "paid" && invoice.amount_paid > 0;
    if (
      paid &&
      (invoice.object !== "invoice" ||
        invoice.livemode !== false ||
        invoice.customer !== sub.customer ||
        (invoice.parent?.subscription_details?.subscription ?? invoice.subscription) !== sub.id ||
        !Number.isSafeInteger(invoice.amount_paid))
    )
      throw new Error("Invalid duplicate invoice");
    // Pin the paid invoice before cancellation can change latest_invoice.
    await db
      .prepare(
        "INSERT INTO membership_duplicate_resolutions(stripe_subscription_id,stripe_invoice_id,amount_paid) VALUES(?,?,?) ON CONFLICT DO NOTHING",
      )
      .bind(sub.id, paid ? invoice.id : null, paid ? invoice.amount_paid : 0)
      .run();
    const resolution = await db
      .prepare(
        "SELECT stripe_invoice_id AS invoice,amount_paid AS amount FROM membership_duplicate_resolutions WHERE stripe_subscription_id=?",
      )
      .bind(sub.id)
      .first<{ invoice: string | null; amount: number }>();
    if (!resolution) throw new Error("Missing duplicate resolution");
    if (!["canceled", "incomplete_expired"].includes(sub.status))
      await cancelMembershipSubscription(sub.id);
    if (resolution.invoice)
      await refundDuplicatePayment(sub.id, sub.customer, resolution.invoice, resolution.amount);
    const auditId = "membership.duplicate_cancelled:" + sub.id;
    await db.batch([
      db
        .prepare(
          `INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
        VALUES(?,'org_tngo','stripe','membership.duplicate_cancelled','membership_subscription',?,?,?) ON CONFLICT(id) DO NOTHING`,
        )
        .bind(auditId, sub.id, event.id, JSON.stringify({ refundedAmount: resolution.amount })),
      db
        .prepare(
          "UPDATE membership_events SET duplicate_action='done' WHERE stripe_event_id=? AND payload_sha256=? AND duplicate_action='pending'",
        )
        .bind(event.id, hash),
    ]);
  }
  if (replay) {
    await finishDuplicate();
    return;
  }
  const invoice = sub.latest_invoice;
  const end = item.current_period_end ?? sub.current_period_end;
  const paid =
    invoice?.object === "invoice" &&
    invoice.livemode === false &&
    invoice.customer === sub.customer &&
    (invoice.parent?.subscription_details?.subscription ?? invoice.subscription) === sub.id &&
    invoice.status === "paid" &&
    invoice.amount_paid > 0 &&
    invoice.lines?.data.some(
      (line) =>
        line.amount > 0 &&
        line.period.end === end &&
        (line.pricing?.price_details?.price ?? line.price?.id) === item.price.id,
    );
  const periodEnd = end && Number.isSafeInteger(end) ? new Date(end * 1000).toISOString() : null;
  const charge = paid && invoice ? await membershipCharge(invoice, sub.customer) : null;
  const status = charge?.disputed
    ? "disputed"
    : charge && charge.amountRefunded === invoice?.amount_paid
      ? "refunded"
      : sub.status === "active" && periodEnd
        ? "active"
        : ["unpaid", "canceled", "past_due"].includes(sub.status)
          ? sub.status
          : "inactive";
  // The receipt and state change commit together. On redelivery the first statement sees the receipt.
  await db.batch([
    db
      .prepare(
        `INSERT INTO memberships(account_user_id,status,current_period_end,cancel_at_period_end,stripe_customer_id,stripe_subscription_id,stripe_event_created,version)
      SELECT ?,?,?,?,?,?,?,1 WHERE NOT EXISTS(SELECT 1 FROM membership_events WHERE stripe_event_id=?)
        AND NOT EXISTS(SELECT 1 FROM membership_events WHERE stripe_subscription_id=? AND duplicate_action IS NOT NULL)
        AND NOT EXISTS(SELECT 1 FROM membership_reversals WHERE subscription_id=?)
        AND (? OR EXISTS(SELECT 1 FROM memberships WHERE account_user_id=? AND stripe_subscription_id=? AND stripe_customer_id=?))
      ON CONFLICT(account_user_id) DO UPDATE SET status=CASE WHEN excluded.status='past_due' AND memberships.status NOT IN ('active','past_due') THEN 'inactive' ELSE excluded.status END,
        current_period_end=CASE WHEN excluded.status='past_due' THEN memberships.current_period_end ELSE excluded.current_period_end END,
        cancel_at_period_end=excluded.cancel_at_period_end,stripe_customer_id=excluded.stripe_customer_id,
        stripe_subscription_id=excluded.stripe_subscription_id,stripe_event_created=excluded.stripe_event_created,version=memberships.version+1
      WHERE excluded.stripe_event_created>=memberships.stripe_event_created AND
        ((memberships.status NOT IN ('refunded','disputed') AND memberships.stripe_subscription_id=excluded.stripe_subscription_id AND memberships.stripe_customer_id=excluded.stripe_customer_id)
         OR (memberships.status='canceled' AND ? AND excluded.status='active'))`,
      )
      .bind(
        account,
        status,
        periodEnd,
        sub.cancel_at_period_end ? 1 : 0,
        sub.customer,
        sub.id,
        event.created,
        event.id,
        sub.id,
        sub.id,
        paid && ["active", "disputed", "refunded"].includes(status) ? 1 : 0,
        account,
        sub.id,
        sub.customer,
        paid ? 1 : 0,
      ),
    ...(charge && invoice
      ? [
          db
            .prepare(
              "INSERT INTO membership_payments(charge_id,payment_intent_id,invoice_id,stripe_subscription_id,account_user_id,period_end,amount) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM memberships WHERE account_user_id=? AND stripe_subscription_id=?) ON CONFLICT(charge_id) DO NOTHING",
            )
            .bind(
              charge.id,
              charge.intent,
              invoice.id,
              sub.id,
              account,
              periodEnd,
              invoice.amount_paid,
              account,
              sub.id,
            ),
        ]
      : []),
    ...(charge && (status === "refunded" || status === "disputed")
      ? [
          db
            .prepare(
              "INSERT INTO membership_reversals(event_id,subscription_id,charge_id,reason) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM memberships WHERE account_user_id=? AND stripe_subscription_id=? AND status=?) ON CONFLICT DO NOTHING",
            )
            .bind(event.id, sub.id, charge.id, status, account, sub.id, status),
        ]
      : []),
    db
      .prepare(
        `INSERT INTO membership_events(stripe_event_id,account_user_id,stripe_subscription_id,payload_sha256,event_type,created,duplicate_action)
      VALUES(?,?,?,?,?,?,CASE WHEN EXISTS(SELECT 1 FROM memberships WHERE account_user_id=?
        AND stripe_subscription_id<>? AND status<>'canceled') AND NOT EXISTS(SELECT 1 FROM membership_reversals WHERE subscription_id=?) THEN 'pending' END) ON CONFLICT(stripe_event_id) DO NOTHING`,
      )
      .bind(event.id, account, sub.id, hash, event.type, event.created, account, sub.id, sub.id),
  ]);
  // The losing subscription and its pending cancellation are recorded in the same D1 transaction.
  // A failed provider request is retried before acknowledging the signed event.
  const committed = await receipt.first<{
    hash: string;
    action: string | null;
    reversal: number;
  }>();
  if (committed?.hash !== hash) throw new Error("Conflicting membership event");
  if (committed.reversal) await finishMembershipReversal(db, event.id);
  if (committed.action === "pending") await finishDuplicate();
}

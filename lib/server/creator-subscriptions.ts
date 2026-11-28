import { logError } from "./log";
import { CommerceError, allocateGrossRevenue } from "../domain/commerce-policy";
import { sha256Hex } from "./crypto";
import { getCustomerContext } from "./customer-context";
import { stripeTestConfigurationStatus } from "./stripe-academy";
import {
  CREATOR_SUBSCRIPTION_PLAN_ID,
  createCreatorStripeCheckout,
  cancelCreatorStripeSubscription,
  creatorCheckoutUrl,
  retrieveCreatorStripeObject,
  stripeId,
  stripeObject,
} from "./stripe-creator-subscription";
import {
  validateCreatorCheckout,
  validateCreatorSubscription,
  validateCreatorInvoice,
  validateCreatorPayment,
  invoiceSubscriptionId,
  type CreatorSubscriptionRow,
  type CreatorSubscriptionEvidence,
  type CreatorInvoiceEvidence,
} from "./creator-subscription-evidence";
type Database = D1Database | D1DatabaseSession;
type Account = { accountUserId: string; email: string };
type Observation = { eventId: string; eventType: string; payloadSha256: string; created: number };
type InvoiceRow = {
  id: string;
  subscription_id: string;
  status: string;
  paid_minor: number;
  refunded_minor: number;
  disputed: number;
  period_start: number;
  period_end: number;
  stripe_payment_intent_id: string | null;
  stripe_charge_id: string | null;
  source_sha256: string;
  version: number;
  created_at: string;
};
export const CREATOR_BILLING_TOPIC = "tngo.creator.billing.inactive";
const json = (value: unknown) => JSON.stringify(value);
const localIdValid = (value: unknown): value is string =>
  typeof value === "string" && /^creator_sub_[a-f0-9]{64}$/.test(value);
const terminal = (status: string) =>
  ["canceled", "incomplete_expired", "checkout_expired"].includes(status);
function assertAccount(user: Account) {
  const actual = getCustomerContext()?.user;
  if (
    typeof window !== "undefined" ||
    !actual ||
    actual.accountUserId !== user.accountUserId ||
    actual.email !== user.email ||
    !/^clerk:user_[A-Za-z0-9]+$/.test(user.accountUserId) ||
    user.accountUserId.length > 200
  )
    throw new CommerceError("ACCOUNT_REQUIRED", 401);
}
const creatorFrom = `FROM channels c JOIN channel_memberships m ON m.channel_id=c.id AND m.organization_id=c.organization_id
 JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id
 WHERE c.organization_id='org_tngo' AND c.channel_type='creator' AND c.verification_status='verified'
 AND c.publishing_status='active' AND w.status='active' AND m.account_user_id=? AND m.user_email=?
 AND m.role IN ('brand_admin','brand_editor') AND m.status='active'`;
async function creatorChannel(db: Database, user: Account) {
  return db
    .prepare("SELECT c.id " + creatorFrom + " ORDER BY c.id LIMIT 1")
    .bind(user.accountUserId, user.email)
    .first<{ id: string }>();
}
export async function loadCreatorSubscription(db: Database, id: string) {
  if (!localIdValid(id)) return null;
  return db
    .prepare(
      "SELECT * FROM creator_subscriptions WHERE id=? AND organization_id='org_tngo' AND mode='test'",
    )
    .bind(id)
    .first<CreatorSubscriptionRow>();
}
async function owned(db: Database, id: string, user: Account) {
  assertAccount(user);
  const row = await loadCreatorSubscription(db, id);
  if (!row || row.account_user_id !== user.accountUserId)
    throw new CommerceError("SUBSCRIPTION_NOT_FOUND", 404);
  return row;
}
function auditAndOutbox(
  db: Database,
  id: string,
  row: CreatorSubscriptionRow | { id: string; user_email: string },
  action: string,
  payload: string,
  at: string,
) {
  return [
    db
      .prepare(
        `INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
   VALUES (?,'org_tngo',?,?,'creator_subscription',?,?,?)`,
      )
      .bind(id, row.user_email, action, row.id, id, payload),
    db
      .prepare(
        `INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
   VALUES (?,'org_tngo',?,'creator_subscription',?,?,?)`,
      )
      .bind(id, CREATOR_BILLING_TOPIC, row.id, payload, at),
    db
      .prepare(
        `SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o
   ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id AND o.payload_json=a.payload_json
   WHERE a.id=? AND a.organization_id='org_tngo' AND o.topic=? AND a.payload_json=?)
   THEN 1 ELSE json_extract('incomplete creator billing receipt','$') END`,
      )
      .bind(id, CREATOR_BILLING_TOPIC, payload),
  ];
}
export async function startCreatorSubscription(db: Database, user: Account, input: unknown) {
  assertAccount(user);
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
  const value = input as Record<string, unknown>;
  if (
    Object.keys(value).sort().join(" ") !== "acceptedTerms action requestId" ||
    value.action !== "start" ||
    value.acceptedTerms !== CREATOR_SUBSCRIPTION_PLAN_ID ||
    typeof value.requestId !== "string" ||
    !/^[A-Za-z0-9_-]{16,100}$/.test(value.requestId)
  )
    throw new CommerceError("INVALID_SUBSCRIPTION_REQUEST");
  const channel = await creatorChannel(db, user);
  if (!channel) throw new CommerceError("CREATOR_MEMBERSHIP_REQUIRED", 403);
  if (!stripeTestConfigurationStatus().checkoutConfigured)
    throw new CommerceError("CREATOR_CHECKOUT_NOT_CONFIGURED", 503);
  const id =
    "creator_sub_" + (await sha256Hex(json(["org_tngo", user.accountUserId, value.requestId])));
  let row = await loadCreatorSubscription(db, id);
  if (!row)
    row = await db
      .prepare(
        `SELECT * FROM creator_subscriptions WHERE organization_id='org_tngo' AND account_user_id=?
  AND status NOT IN ('canceled','incomplete_expired','checkout_expired') ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(user.accountUserId)
      .first<CreatorSubscriptionRow>();
  if (!row) {
    const at = new Date().toISOString(),
      hash = await sha256Hex(
        json([
          "org_tngo",
          1,
          1,
          user.accountUserId,
          channel.id,
          CREATOR_SUBSCRIPTION_PLAN_ID,
          10000,
          "USD",
          "month",
        ]),
      );
    const payload = json({
      subscriptionId: id,
      accountUserId: user.accountUserId,
      channelId: channel.id,
      mode: "test",
      planId: CREATOR_SUBSCRIPTION_PLAN_ID,
      amountMinor: 10000,
      currency: "USD",
      acceptedTermsAt: at,
      action: "checkout_requested",
    });
    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO creator_subscriptions(id,channel_id,account_user_id,user_email,accepted_terms_at,
      create_idempotency_key,create_request_sha256,created_at,updated_at)
     SELECT ?,c.id,?,?,?,?,?,?,? ` +
              creatorFrom +
              " AND c.id=?",
          )
          .bind(
            id,
            user.accountUserId,
            user.email,
            at,
            value.requestId,
            hash,
            at,
            at,
            user.accountUserId,
            user.email,
            channel.id,
          ),
        ...auditAndOutbox(
          db,
          "creator_start_" + id,
          { id, user_email: user.email },
          "creator.subscription.requested",
          payload,
          at,
        ),
        db
          .prepare(
            `SELECT CASE WHEN EXISTS(SELECT 1 FROM creator_subscriptions WHERE id=? AND account_user_id=?)
     THEN 1 ELSE json_extract('creator membership changed','$') END`,
          )
          .bind(id, user.accountUserId),
      ]);
    } catch (error) {
      row = await db
        .prepare(
          `SELECT * FROM creator_subscriptions WHERE organization_id='org_tngo' AND account_user_id=?
     AND (id=? OR status NOT IN ('canceled','incomplete_expired','checkout_expired')) ORDER BY created_at DESC LIMIT 1`,
        )
        .bind(user.accountUserId, id)
        .first<CreatorSubscriptionRow>();
      if (!row) {
        if (!(error instanceof Error && error.name === "AbortError"))
          logError("payments.creator.start", error, { status: 503 });
        throw new CommerceError("SUBSCRIPTION_START_UNAVAILABLE", 503);
      }
    }
    row ??= await loadCreatorSubscription(db, id);
  }
  if (!row || row.account_user_id !== user.accountUserId)
    throw new CommerceError("SUBSCRIPTION_SCOPE_CHANGED", 409);
  if (
    !(await db
      .prepare("SELECT c.id " + creatorFrom + " AND c.id=?")
      .bind(user.accountUserId, user.email, row.channel_id)
      .first())
  )
    throw new CommerceError("CREATOR_MEMBERSHIP_REQUIRED", 403);
  if (row.status !== "creating")
    return {
      subscriptionId: row.id,
      checkoutUrl: row.status === "checkout_open" ? creatorCheckoutUrl(row.checkout_url) : null,
      replayed: true,
    };
  // Stripe only guarantees checkout idempotency retention for at least 24h.
  if (Date.now() - Date.parse(row.created_at) > 23 * 60 * 60 * 1000)
    throw new CommerceError("CHECKOUT_RECONCILIATION_REQUIRED", 409);
  const remote = await createCreatorStripeCheckout({
    id: row.id,
    accountUserId: row.account_user_id,
    channelId: row.channel_id,
    email: row.user_email,
  });
  const session = validateCreatorCheckout(remote, row);
  if (session.status !== "open") throw new CommerceError("CHECKOUT_RECONCILIATION_REQUIRED", 409);
  await db
    .prepare(
      `UPDATE creator_subscriptions SET stripe_checkout_session_id=?,checkout_url=?,status='checkout_open',
  version=version+1,updated_at=? WHERE id=? AND version=? AND status='creating'`,
    )
    .bind(session.id, session.url, new Date().toISOString(), row.id, row.version)
    .run();
  const saved = await loadCreatorSubscription(db, row.id);
  if (!saved || saved.stripe_checkout_session_id !== session.id)
    throw new CommerceError("SUBSCRIPTION_CHANGED", 409);
  return {
    subscriptionId: saved.id,
    checkoutUrl: saved.status === "checkout_open" ? creatorCheckoutUrl(saved.checkout_url) : null,
    replayed: false,
  };
}

async function invoiceEvidence(
  value: Record<string, unknown>,
  sub: CreatorSubscriptionEvidence,
): Promise<CreatorInvoiceEvidence> {
  const base = validateCreatorInvoice(value, sub);
  let payment = {
    paymentIntentId: null as string | null,
    chargeId: null as string | null,
    refundedMinor: 0,
    disputed: false,
  };
  const sources: unknown[] = [value];
  if (base.paidMinor === 10000) {
    const payments = await retrieveCreatorStripeObject(
      "/v1/invoice_payments?invoice=" + base.id + "&limit=10&status=paid",
    );
    const list = payments.data;
    if (!Array.isArray(list) || list.length !== 1)
      throw new CommerceError("CREATOR_PAYMENT_EVIDENCE_REQUIRED", 503);
    const pointer = stripeObject(stripeObject(list[0]).payment);
    const pi = await retrieveCreatorStripeObject(
      "/v1/payment_intents/" + stripeId(pointer.payment_intent, "pi_"),
    );
    const charge = await retrieveCreatorStripeObject(
      "/v1/charges/" + stripeId(pi.latest_charge, "ch_"),
    );
    payment = validateCreatorPayment(base.id, sub.customerId, payments, pi, charge);
    sources.push(payments, pi, charge);
  }
  return { ...base, ...payment, sourceSha256: await sha256Hex(json(sources)) };
}
async function replayEvent(db: Database, event: Observation) {
  const prior = await db
    .prepare(
      "SELECT payload_sha256 AS hash,observed_sha256 AS observed,outcome FROM creator_subscription_events WHERE event_id=?",
    )
    .bind(event.eventId)
    .first<{ hash: string; observed: string; outcome: string }>();
  if (!prior) return null;
  if (prior.hash !== event.payloadSha256) throw new CommerceError("CREATOR_EVENT_CONFLICT", 409);
  const id = "creator_event_" + (await sha256Hex(event.eventId));
  const receipt = await db
    .prepare(
      `SELECT a.payload_json AS payload FROM audit_events a JOIN outbox_events o
  ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id AND o.payload_json=a.payload_json
  WHERE a.id=? AND a.organization_id='org_tngo' AND a.action='creator.subscription.observed' AND o.topic=?`,
    )
    .bind(id, CREATOR_BILLING_TOPIC)
    .first<{ payload: string }>();
  if (!receipt || (await sha256Hex(receipt.payload)) !== prior.observed)
    throw new CommerceError("CREATOR_RECEIPT_UNAVAILABLE", 503);
  return { accepted: true, replayed: true, outcome: prior.outcome };
}
async function applyEvidence(
  db: Database,
  row: CreatorSubscriptionRow,
  sub: CreatorSubscriptionEvidence,
  invoice: CreatorInvoiceEvidence | null,
  event: Observation,
) {
  const replay = await replayEvent(db, event);
  if (replay) return replay;
  if (
    (row.stripe_subscription_id && row.stripe_subscription_id !== sub.providerId) ||
    (row.stripe_customer_id && row.stripe_customer_id !== sub.customerId)
  )
    throw new CommerceError("SUBSCRIPTION_SCOPE_CHANGED", 409);
  const existingInvoice = invoice
    ? await db
        .prepare("SELECT * FROM creator_subscription_invoices WHERE id=?")
        .bind(invoice.id)
        .first<InvoiceRow>()
    : null;
  if (
    existingInvoice &&
    (existingInvoice.subscription_id !== row.id ||
      existingInvoice.period_start !== invoice!.periodStart ||
      existingInvoice.period_end !== invoice!.periodEnd)
  )
    throw new CommerceError("INVOICE_SCOPE_CHANGED", 409);
  const updateSub =
    event.created >= row.last_event_created &&
    (!terminal(row.status) || row.status === sub.status) &&
    (!row.current_period_end || sub.periodEnd >= row.current_period_end) &&
    !(row.cancel_at_period_end === 1 && !sub.cancelAtPeriodEnd && sub.status !== "canceled");
  const at = new Date().toISOString(),
    receiptId = "creator_event_" + (await sha256Hex(event.eventId));
  const payload = json({
    schemaVersion: 1,
    subscriptionId: row.id,
    organizationId: "org_tngo",
    companyId: 1,
    websiteId: 1,
    mode: "test",
    eventId: event.eventId,
    eventType: event.eventType,
    providerCreated: event.created,
    subscription: sub,
    invoice,
    allocation: invoice?.paidMinor
      ? allocateGrossRevenue("creator_subscription", invoice.paidMinor, invoice.refundedMinor)
      : null,
    settlement: invoice?.disputed ? "held" : "unreleased",
    accountingAuthority: "tngo",
    remotePosting: "not_requested",
  });
  const observed = await sha256Hex(payload);
  const statements = [
    db
      .prepare(
        `INSERT INTO creator_subscription_events(event_id,subscription_id,event_type,payload_sha256,observed_sha256,outcome,provider_created,created_at)
   VALUES (?,?,?,?,?,?,?,?)`,
      )
      .bind(
        event.eventId,
        row.id,
        event.eventType,
        event.payloadSha256,
        observed,
        updateSub ? "applied" : "observed",
        event.created,
        at,
      ),
  ];
  if (updateSub)
    statements.push(
      db
        .prepare(
          `UPDATE creator_subscriptions SET status=?,stripe_subscription_id=?,stripe_customer_id=?,
  latest_invoice_id=?,current_period_start=?,current_period_end=?,cancel_at_period_end=?,last_event_created=?,version=version+1,updated_at=?
  WHERE id=? AND version=?`,
        )
        .bind(
          sub.status,
          sub.providerId,
          sub.customerId,
          sub.latestInvoiceId,
          sub.periodStart,
          sub.periodEnd,
          sub.cancelAtPeriodEnd ? 1 : 0,
          event.created,
          at,
          row.id,
          row.version,
        ),
    );
  if (invoice) {
    if (existingInvoice)
      statements.push(
        db
          .prepare(
            `UPDATE creator_subscription_invoices SET status=?,paid_minor=?,refunded_minor=?,
   disputed=?,stripe_payment_intent_id=?,stripe_charge_id=?,source_sha256=?,version=version+1,updated_at=?
   WHERE id=? AND subscription_id=? AND version=?`,
          )
          .bind(
            invoice.status,
            invoice.paidMinor,
            invoice.refundedMinor,
            invoice.disputed ? 1 : 0,
            invoice.paymentIntentId,
            invoice.chargeId,
            invoice.sourceSha256,
            at,
            invoice.id,
            row.id,
            existingInvoice.version,
          ),
      );
    else
      statements.push(
        db
          .prepare(
            `INSERT INTO creator_subscription_invoices(id,subscription_id,status,period_start,period_end,paid_minor,
   refunded_minor,disputed,stripe_payment_intent_id,stripe_charge_id,source_sha256,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .bind(
            invoice.id,
            row.id,
            invoice.status,
            invoice.periodStart,
            invoice.periodEnd,
            invoice.paidMinor,
            invoice.refundedMinor,
            invoice.disputed ? 1 : 0,
            invoice.paymentIntentId,
            invoice.chargeId,
            invoice.sourceSha256,
            at,
            at,
          ),
      );
    statements.push(
      db
        .prepare(
          `SELECT CASE WHEN EXISTS(SELECT 1 FROM creator_subscription_invoices WHERE id=? AND subscription_id=? AND version=? AND source_sha256=?)
   THEN 1 ELSE json_extract('creator invoice changed','$') END`,
        )
        .bind(invoice.id, row.id, (existingInvoice?.version ?? 0) + 1, invoice.sourceSha256),
    );
  }
  statements.push(
    ...auditAndOutbox(db, receiptId, row, "creator.subscription.observed", payload, at),
  );
  statements.push(
    db
      .prepare(
        `SELECT CASE WHEN EXISTS(SELECT 1 FROM creator_subscriptions WHERE id=? AND version=?)
  AND EXISTS(SELECT 1 FROM creator_subscription_events WHERE event_id=? AND observed_sha256=?)
  THEN 1 ELSE json_extract('creator subscription changed','$') END`,
      )
      .bind(row.id, row.version + (updateSub ? 1 : 0), event.eventId, observed),
  );
  if (sub.cancelAtPeriodEnd || sub.status === "canceled")
    statements.push(
      db
        .prepare(
          `UPDATE creator_subscription_commands SET status='confirmed',confirmed_at=?
  WHERE subscription_id=? AND status='pending'`,
        )
        .bind(at, row.id),
    );
  try {
    await db.batch(statements);
  } catch (error) {
    const raced = await replayEvent(db, event);
    if (raced) return raced;
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.creator.reconcile", error, { status: 503 });
    throw new CommerceError("SUBSCRIPTION_RECONCILIATION_RETRY", 503);
  }
  return { accepted: true, replayed: false, outcome: updateSub ? "applied" : "observed" };
}
async function observeProviderSubscription(
  db: Database,
  row: CreatorSubscriptionRow,
  provider: Record<string, unknown>,
  event: Observation,
  invoiceObject?: Record<string, unknown>,
) {
  const sub = validateCreatorSubscription(provider, row);
  if (!row.stripe_checkout_session_id) throw new CommerceError("CHECKOUT_BINDING_PENDING", 503);
  const checkout = validateCreatorCheckout(
    await retrieveCreatorStripeObject(
      "/v1/checkout/sessions/" + stripeId(row.stripe_checkout_session_id, "cs_test_"),
    ),
    row,
  );
  if (
    checkout.status !== "complete" ||
    checkout.providerId !== sub.providerId ||
    checkout.customerId !== sub.customerId
  )
    throw new CommerceError("CHECKOUT_BINDING_INVALID", 503);
  const invoice = await invoiceEvidence(
    invoiceObject ?? (await retrieveCreatorStripeObject("/v1/invoices/" + sub.latestInvoiceId)),
    sub,
  );
  return applyEvidence(db, row, sub, invoice, event);
}
async function expireCreatorCheckout(
  db: Database,
  row: CreatorSubscriptionRow,
  event: Observation,
) {
  const replay = await replayEvent(db, event);
  if (replay) return replay;
  if (row.stripe_subscription_id || row.status === "checkout_expired")
    return { accepted: true, status: row.status };
  const at = new Date().toISOString(),
    payload = json({
      subscriptionId: row.id,
      mode: "test",
      state: "checkout_expired",
      eventId: event.eventId,
    });
  const observed = await sha256Hex(payload),
    receiptId = "creator_event_" + (await sha256Hex(event.eventId));
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO creator_subscription_events(event_id,subscription_id,event_type,payload_sha256,observed_sha256,outcome,provider_created,created_at)
   VALUES (?,?,?,?,?,'applied',?,?)`,
        )
        .bind(
          event.eventId,
          row.id,
          event.eventType,
          event.payloadSha256,
          observed,
          event.created,
          at,
        ),
      db
        .prepare(
          `UPDATE creator_subscriptions SET status='checkout_expired',version=version+1,updated_at=?
   WHERE id=? AND version=? AND stripe_subscription_id IS NULL`,
        )
        .bind(at, row.id, row.version),
      ...auditAndOutbox(db, receiptId, row, "creator.subscription.observed", payload, at),
      db
        .prepare(
          `SELECT CASE WHEN EXISTS(SELECT 1 FROM creator_subscriptions WHERE id=? AND status='checkout_expired' AND version=?)
   AND EXISTS(SELECT 1 FROM creator_subscription_events WHERE event_id=? AND observed_sha256=?)
   THEN 1 ELSE json_extract('creator expiry conflict','$') END`,
        )
        .bind(row.id, row.version + 1, event.eventId, observed),
    ]);
  } catch (error) {
    const raced = await replayEvent(db, event);
    if (raced) return raced;
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.creator.reconcile", error, { status: 503 });
    throw new CommerceError("SUBSCRIPTION_RECONCILIATION_RETRY", 503);
  }
  return { accepted: true, status: "checkout_expired" };
}
export async function refreshCreatorSubscription(db: Database, user: Account, id: string) {
  const row = await owned(db, id, user);
  if (!row.stripe_checkout_session_id)
    throw new CommerceError("CHECKOUT_RECONCILIATION_REQUIRED", 409);
  const remote = await retrieveCreatorStripeObject(
    "/v1/checkout/sessions/" + stripeId(row.stripe_checkout_session_id, "cs_test_"),
  );
  const checkout = validateCreatorCheckout(remote, row);
  if (checkout.status !== "complete") {
    if (checkout.status === "expired") {
      const hash = await sha256Hex(json([row.id, remote]));
      return expireCreatorCheckout(db, row, {
        eventId: "expire_" + hash,
        eventType: "customer.checkout_expired",
        payloadSha256: hash,
        created: Math.floor(Date.now() / 1000),
      });
    }
    return { accepted: true, status: checkout.status };
  }
  const provider = await retrieveCreatorStripeObject("/v1/subscriptions/" + checkout.providerId);
  const eventHash = await sha256Hex(
    json([row.id, row.version, provider, Math.floor(Date.now() / 1000)]),
  );
  return observeProviderSubscription(db, row, provider, {
    eventId: "poll_" + eventHash,
    eventType: "customer.refresh",
    payloadSha256: eventHash,
    created: Math.floor(Date.now() / 1000),
  });
}
export async function cancelCreatorSubscription(db: Database, user: Account, id: string) {
  let row = await owned(db, id, user);
  if (terminal(row.status) || row.cancel_at_period_end)
    return { accepted: true, status: "confirmed" };
  if (!row.stripe_subscription_id) throw new CommerceError("SUBSCRIPTION_NOT_STARTED", 409);
  const commandId = "creator_cancel_" + row.id,
    at = new Date().toISOString();
  const command = await db
    .prepare("SELECT id FROM creator_subscription_commands WHERE id=?")
    .bind(commandId)
    .first();
  if (!command) {
    const payload = json({
      subscriptionId: row.id,
      accountUserId: user.accountUserId,
      mode: "test",
      action: "cancel_at_period_end",
      state: "pending",
    });
    try {
      await db.batch([
        db
          .prepare(
            "INSERT INTO creator_subscription_commands(id,subscription_id,account_user_id,created_at) VALUES (?,?,?,?)",
          )
          .bind(commandId, row.id, user.accountUserId, at),
        ...auditAndOutbox(
          db,
          commandId,
          row,
          "creator.subscription.cancellation_requested",
          payload,
          at,
        ),
        db
          .prepare(
            `SELECT CASE WHEN EXISTS(SELECT 1 FROM creator_subscription_commands WHERE id=? AND account_user_id=?)
    THEN 1 ELSE json_extract('creator cancellation request incomplete','$') END`,
          )
          .bind(commandId, user.accountUserId),
      ]);
    } catch (error) {
      if (
        !(await db
          .prepare("SELECT id FROM creator_subscription_commands WHERE id=? AND account_user_id=?")
          .bind(commandId, user.accountUserId)
          .first())
      ) {
        if (!(error instanceof Error && error.name === "AbortError"))
          logError("payments.creator.cancel", error, { status: 503 });
        throw new CommerceError("CANCELLATION_REQUEST_UNAVAILABLE", 503);
      }
    }
  }
  await cancelCreatorStripeSubscription(row.stripe_subscription_id, row.id);
  row = await owned(db, id, user);
  const remote = await retrieveCreatorStripeObject(
    "/v1/subscriptions/" + row.stripe_subscription_id,
  );
  const sub = validateCreatorSubscription(remote, row);
  if (!sub.cancelAtPeriodEnd && sub.status !== "canceled")
    throw new CommerceError("CANCELLATION_CONFIRMATION_PENDING", 503);
  const hash = await sha256Hex(json([commandId, remote]));
  // A customer can stop renewal even if invoice/payment reads are temporarily
  // unavailable. The already-bound subscription and customer identity are rechecked;
  // no invoice, paid balance or entitlement is inferred from cancellation.
  await applyEvidence(db, row, sub, null, {
    eventId: "cancel_" + hash,
    eventType: "customer.cancel_at_period_end",
    payloadSha256: hash,
    created: Math.floor(Date.now() / 1000),
  });
  return { accepted: true, status: "confirmed" };
}

export async function getCreatorSubscriptionBilling(db: Database, user: Account) {
  assertAccount(user);
  const channel = await creatorChannel(db, user);
  const rows = await db
    .prepare(
      "SELECT * FROM creator_subscriptions WHERE organization_id='org_tngo' AND account_user_id=? ORDER BY created_at DESC,id DESC LIMIT 11",
    )
    .bind(user.accountUserId)
    .all<CreatorSubscriptionRow>();
  const subscriptions = [];
  for (const row of (rows.results ?? []).slice(0, 10)) {
    const invoices = await db
      .prepare(
        "SELECT * FROM creator_subscription_invoices WHERE subscription_id=? ORDER BY period_end DESC,id DESC LIMIT 25",
      )
      .bind(row.id)
      .all<InvoiceRow>();
    const latest = await db
      .prepare("SELECT * FROM creator_subscription_invoices WHERE id=? AND subscription_id=?")
      .bind(row.latest_invoice_id, row.id)
      .first<InvoiceRow>();
    const command = await db
      .prepare("SELECT status FROM creator_subscription_commands WHERE subscription_id=?")
      .bind(row.id)
      .first<{ status: string }>();
    let status = row.status;
    if (status === "active")
      status =
        !latest || latest.status !== "paid" || latest.period_end !== row.current_period_end
          ? "payment_pending"
          : latest.disputed
            ? "payment_disputed"
            : latest.refunded_minor === latest.paid_minor
              ? "payment_refunded"
              : Number(row.current_period_start) > Math.floor(Date.now() / 1000)
                ? "period_not_started"
                : Number(row.current_period_end) <= Math.floor(Date.now() / 1000)
                  ? "period_ended"
                  : "active";
    subscriptions.push({
      id: row.id,
      status,
      providerStatus: row.status,
      version: row.version,
      priceMinor: 10000,
      currency: "USD",
      interval: "month",
      periodStart: row.current_period_start,
      periodEnd: row.current_period_end,
      cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
      cancellation: command?.status ?? "not_requested",
      checkoutAvailable: row.status === "checkout_open",
      invoices: (invoices.results ?? []).map((i) => ({
        id: i.id,
        status: i.disputed
          ? "disputed"
          : i.refunded_minor === i.paid_minor && i.paid_minor > 0
            ? "refunded"
            : i.refunded_minor > 0
              ? "partially_refunded"
              : i.status,
        periodStart: i.period_start,
        periodEnd: i.period_end,
        totalMinor: 10000,
        paidMinor: i.paid_minor,
        refundedMinor: i.refunded_minor,
        currency: "USD",
        accountingAuthority: "tngo",
      })),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }
  return {
    planId: CREATOR_SUBSCRIPTION_PLAN_ID,
    priceMinor: 10000,
    currency: "USD",
    interval: "month",
    mode: "test",
    eligible: Boolean(channel),
    checkoutConfigured: stripeTestConfigurationStatus().checkoutConfigured,
    canStart:
      Boolean(channel) &&
      stripeTestConfigurationStatus().checkoutConfigured &&
      !subscriptions.some((s) => !terminal(s.providerStatus)),
    subscriptions,
    hasMore: (rows.results ?? []).length > 10,
    instructorMonthlyFeeMinor: 0,
    instructorDataRateMinor: null,
  };
}
export type CreatorSubscriptionBilling = Awaited<ReturnType<typeof getCreatorSubscriptionBilling>>;

export async function processCreatorSubscriptionWebhook(
  db: Database,
  event: { id: string; type: string; created: number; dataObject: Record<string, unknown> },
  payloadSha256: string,
) {
  const observation = {
    eventId: event.id,
    eventType: event.type,
    payloadSha256,
    created: event.created,
  };
  const previous = await replayEvent(db, observation);
  if (previous) return previous;
  let row: CreatorSubscriptionRow | null = null,
    provider: Record<string, unknown> | null = null,
    invoice: Record<string, unknown> | undefined;
  if (event.type.startsWith("customer.subscription.")) {
    provider = await retrieveCreatorStripeObject(
      "/v1/subscriptions/" + stripeId(event.dataObject.id, "sub_"),
    );
    const id = stripeObject(provider.metadata).tngo_creator_subscription_id;
    if (!localIdValid(id)) return null;
    row = await loadCreatorSubscription(db, id);
  } else if (event.type.startsWith("invoice.")) {
    invoice = await retrieveCreatorStripeObject(
      "/v1/invoices/" + stripeId(event.dataObject.id, "in_"),
    );
    const id = invoiceSubscriptionId(invoice);
    if (!id) return null;
    provider = await retrieveCreatorStripeObject("/v1/subscriptions/" + id);
    const local = stripeObject(provider.metadata).tngo_creator_subscription_id;
    if (!localIdValid(local)) return null;
    row = await loadCreatorSubscription(db, local);
  } else if (event.type === "charge.refunded" || event.type.startsWith("charge.dispute.")) {
    const chargeId =
      event.type === "charge.refunded"
        ? stripeId(event.dataObject.id, "ch_")
        : typeof event.dataObject.charge === "string"
          ? stripeId(event.dataObject.charge, "ch_")
          : stripeId(
              (
                await retrieveCreatorStripeObject(
                  "/v1/disputes/" + stripeId(event.dataObject.id, "dp_"),
                )
              ).charge,
              "ch_",
            );
    const found = await db
      .prepare(
        "SELECT subscription_id,id FROM creator_subscription_invoices WHERE stripe_charge_id=?",
      )
      .bind(chargeId)
      .first<{ subscription_id: string; id: string }>();
    if (!found) return null;
    row = await loadCreatorSubscription(db, found.subscription_id);
    if (!row?.stripe_subscription_id) throw new CommerceError("SUBSCRIPTION_BINDING_PENDING", 503);
    provider = await retrieveCreatorStripeObject("/v1/subscriptions/" + row.stripe_subscription_id);
    invoice = await retrieveCreatorStripeObject("/v1/invoices/" + found.id);
  } else if (
    event.type.startsWith("checkout.session.") &&
    event.dataObject.mode === "subscription"
  ) {
    const checkout = await retrieveCreatorStripeObject(
      "/v1/checkout/sessions/" + stripeId(event.dataObject.id, "cs_test_"),
    );
    const local = stripeObject(checkout.metadata).tngo_creator_subscription_id;
    if (!localIdValid(local)) return null;
    row = await loadCreatorSubscription(db, local);
    if (!row) throw new CommerceError("SUBSCRIPTION_BINDING_PENDING", 503);
    const validated = validateCreatorCheckout(checkout, row);
    if (validated.status === "expired") return expireCreatorCheckout(db, row, observation);
    if (validated.status !== "complete")
      return { accepted: true, replayed: false, outcome: "checkout_not_complete" };
    provider = await retrieveCreatorStripeObject("/v1/subscriptions/" + validated.providerId);
  } else return null;
  if (!row || !provider) throw new CommerceError("SUBSCRIPTION_BINDING_PENDING", 503);
  return observeProviderSubscription(db, row, provider, observation, invoice);
}

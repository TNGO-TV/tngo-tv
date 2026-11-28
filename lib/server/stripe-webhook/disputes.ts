import { retrieveStripeTestObject } from "../stripe-academy";
import {
  ORGANIZATION_ID,
  STRIPE_ACTOR,
  WebhookTransientError,
  recordIgnoredEvent,
  insertReceivedEvent,
  runExactBatch,
  loadOrderByPaymentIntent,
  loadPurchaseEntitlement,
  expandableId,
  stripeId,
  liveObjectError,
} from "./shared";
import {
  type StripeWebhookEvent,
  type CheckoutOrder,
  type StripeDispute,
  type VersionedEntitlementRow,
  type WebhookDecision,
} from "./types";

export async function handleDisputeEvent(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
): Promise<WebhookDecision> {
  const eventDisputeId = stripeId(event.dataObject.id);
  if (!eventDisputeId || !/^dp_[A-Za-z0-9]+$/.test(eventDisputeId)) {
    return recordIgnoredEvent(db, event, payloadSha256, event.objectId, null, "dispute_id_invalid");
  }

  const dispute = await retrieveStripeTestObject<StripeDispute>(`/v1/disputes/${eventDisputeId}`);
  if (dispute.livemode === true) throw liveObjectError();
  const paymentIntentId = expandableId(dispute.payment_intent);
  const chargeId = expandableId(dispute.charge);
  if (
    dispute.object !== "dispute" ||
    dispute.id !== eventDisputeId ||
    typeof dispute.status !== "string" ||
    !Number.isSafeInteger(dispute.amount) ||
    Number(dispute.amount) <= 0 ||
    typeof dispute.currency !== "string" ||
    !paymentIntentId ||
    !/^pi_[A-Za-z0-9]+$/.test(paymentIntentId) ||
    !chargeId ||
    !/^ch_[A-Za-z0-9]+$/.test(chargeId)
  ) {
    throw new WebhookTransientError("Stripe returned an invalid Dispute.");
  }

  const order = await loadOrderByPaymentIntent(db, paymentIntentId);
  if (!order) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventDisputeId,
      null,
      "dispute_order_not_found",
    );
  }
  if (
    order.stripePaymentIntentId !== paymentIntentId ||
    dispute.currency !== order.currency.toLowerCase() ||
    (order.stripeChargeId !== null && order.stripeChargeId !== chargeId)
  ) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventDisputeId,
      order.id,
      "dispute_order_mismatch",
    );
  }

  const outcomeCode =
    event.type === "charge.dispute.created"
      ? "dispute_created"
      : dispute.status === "won"
        ? "dispute_won_held"
        : dispute.status === "lost"
          ? "dispute_lost"
          : null;
  if (!outcomeCode) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventDisputeId,
      order.id,
      "dispute_closed_state_invalid",
    );
  }

  if (order.status !== "paid" && order.status !== "disputed" && order.status !== "refunded") {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventDisputeId,
      order.id,
      `dispute_after_${order.status}`,
    );
  }

  const entitlement = await loadPurchaseEntitlement(db, order);
  if (!entitlement) {
    throw new WebhookTransientError("The disputed purchase entitlement is missing.");
  }
  if (entitlement.status === "active" && (order.status === "paid" || order.status === "disputed")) {
    return applyDisputedOrder(
      db,
      event,
      payloadSha256,
      dispute,
      order,
      entitlement,
      paymentIntentId,
      chargeId,
      outcomeCode,
    );
  }
  if (
    entitlement.status === "revoked" &&
    (order.status === "disputed" || order.status === "refunded")
  ) {
    return recordDisputeObservation(
      db,
      event,
      payloadSha256,
      dispute,
      order,
      entitlement,
      outcomeCode,
    );
  }

  throw new WebhookTransientError("The dispute access hold cannot be reconciled safely.");
}

async function applyDisputedOrder(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
  dispute: StripeDispute,
  order: CheckoutOrder,
  entitlement: VersionedEntitlementRow,
  paymentIntentId: string,
  chargeId: string,
  outcomeCode: string,
): Promise<WebhookDecision> {
  const now = new Date().toISOString();
  const auditId = `audit_stripe_${event.id}`;
  const expectedOrderVersion = Number(order.version) + 1;
  const expectedEntitlementVersion = Number(entitlement.version) + 1;
  const sourceReference = `academy_checkout:${order.id}`;
  const auditPayload = JSON.stringify({
    eventId: event.id,
    eventType: event.type,
    disputeId: dispute.id,
    disputeStatus: dispute.status,
    orderId: order.id,
    paymentIntentId,
    chargeId,
    entitlementId: entitlement.id,
    amountMinor: Number(dispute.amount),
    currency: order.currency,
    payloadSha256,
  });

  await runExactBatch(
    db,
    [
      insertReceivedEvent(db, event, payloadSha256, String(dispute.id), order.id, now),
      db
        .prepare(
          `
        UPDATE academy_checkout_orders
        SET status = 'disputed',
            stripe_charge_id = COALESCE(stripe_charge_id, ?),
            disputed_at = COALESCE(disputed_at, ?), updated_at = ?,
            version = version + 1
        WHERE id = ? AND organization_id = ? AND version = ? AND status = ?
          AND stripe_payment_intent_id = ?
          AND (stripe_charge_id IS NULL OR stripe_charge_id = ?)
      `,
        )
        .bind(
          chargeId,
          now,
          now,
          order.id,
          ORGANIZATION_ID,
          Number(order.version),
          order.status,
          paymentIntentId,
          chargeId,
        ),
      db
        .prepare(
          `
        UPDATE academy_entitlements
        SET status = 'revoked', revoked_by = ?, revoked_at = ?, updated_at = ?,
            version = version + 1
        WHERE id = ? AND organization_id = ? AND course_id = ?
          AND account_user_id = ? AND user_email = ? AND grant_type = 'purchase'
          AND source_reference = ? AND status = 'active' AND version = ?
      `,
        )
        .bind(
          STRIPE_ACTOR,
          now,
          now,
          entitlement.id,
          ORGANIZATION_ID,
          order.courseId,
          order.accountUserId,
          order.userEmail,
          sourceReference,
          Number(entitlement.version),
        ),
      db
        .prepare(
          `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, ?, 'academy_checkout_order', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM academy_checkout_orders orders
          WHERE orders.id = ? AND orders.organization_id = ?
            AND orders.status = 'disputed' AND orders.version = ?
            AND orders.stripe_payment_intent_id = ?
            AND orders.stripe_charge_id = ?
        ) AND EXISTS (
          SELECT 1 FROM academy_entitlements entitlement
          WHERE entitlement.id = ? AND entitlement.organization_id = ?
            AND entitlement.course_id = ? AND entitlement.account_user_id = ?
            AND entitlement.user_email = ? AND entitlement.grant_type = 'purchase'
            AND entitlement.source_reference = ? AND entitlement.status = 'revoked'
            AND entitlement.version = ? AND entitlement.revoked_by = ?
        )
      `,
        )
        .bind(
          auditId,
          ORGANIZATION_ID,
          STRIPE_ACTOR,
          outcomeCode === "dispute_created"
            ? "academy.checkout.disputed"
            : outcomeCode === "dispute_lost"
              ? "academy.checkout.dispute_lost"
              : "academy.checkout.dispute_won_held",
          order.id,
          `stripe:${event.id}`,
          auditPayload,
          now,
          order.id,
          ORGANIZATION_ID,
          expectedOrderVersion,
          paymentIntentId,
          chargeId,
          entitlement.id,
          ORGANIZATION_ID,
          order.courseId,
          order.accountUserId,
          order.userEmail,
          sourceReference,
          expectedEntitlementVersion,
          STRIPE_ACTOR,
        ),
      db
        .prepare(
          `
        UPDATE academy_payment_events
        SET status = CASE WHEN
          EXISTS (
            SELECT 1 FROM academy_checkout_orders orders
            WHERE orders.id = ? AND orders.organization_id = ?
              AND orders.status = 'disputed' AND orders.version = ?
              AND orders.stripe_payment_intent_id = ?
              AND orders.stripe_charge_id = ?
          ) AND EXISTS (
            SELECT 1 FROM academy_entitlements entitlement
            WHERE entitlement.id = ? AND entitlement.organization_id = ?
              AND entitlement.course_id = ? AND entitlement.account_user_id = ?
              AND entitlement.user_email = ? AND entitlement.grant_type = 'purchase'
              AND entitlement.source_reference = ? AND entitlement.status = 'revoked'
              AND entitlement.version = ? AND entitlement.revoked_by = ?
          ) AND EXISTS (
            SELECT 1 FROM audit_events audit WHERE audit.id = ?
          ) THEN 'applied' ELSE 'invalid' END,
          outcome_code = ?, processed_at = ?, version = version + 1
        WHERE event_id = ? AND payload_sha256 = ? AND status = 'received'
          AND version = 1
      `,
        )
        .bind(
          order.id,
          ORGANIZATION_ID,
          expectedOrderVersion,
          paymentIntentId,
          chargeId,
          entitlement.id,
          ORGANIZATION_ID,
          order.courseId,
          order.accountUserId,
          order.userEmail,
          sourceReference,
          expectedEntitlementVersion,
          STRIPE_ACTOR,
          auditId,
          outcomeCode,
          now,
          event.id,
          payloadSha256,
        ),
    ],
    [1, 1, 1, 1, 1],
  );

  return { status: "applied", outcomeCode, orderId: order.id };
}

async function recordDisputeObservation(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
  dispute: StripeDispute,
  order: CheckoutOrder,
  entitlement: VersionedEntitlementRow,
  outcomeCode: string,
): Promise<WebhookDecision> {
  const now = new Date().toISOString();
  const auditId = `audit_stripe_${event.id}`;
  const sourceReference = `academy_checkout:${order.id}`;
  const auditPayload = JSON.stringify({
    eventId: event.id,
    eventType: event.type,
    disputeId: dispute.id,
    disputeStatus: dispute.status,
    orderId: order.id,
    orderStatus: order.status,
    entitlementId: entitlement.id,
    entitlementStatus: entitlement.status,
    orderMutation: false,
    entitlementMutation: false,
    payloadSha256,
  });

  await runExactBatch(
    db,
    [
      insertReceivedEvent(db, event, payloadSha256, String(dispute.id), order.id, now),
      db
        .prepare(
          `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, ?,
               'academy_checkout_order', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM academy_checkout_orders orders
          WHERE orders.id = ? AND orders.organization_id = ?
            AND orders.status = ? AND orders.version = ?
        ) AND EXISTS (
          SELECT 1 FROM academy_entitlements entitlement
          WHERE entitlement.id = ? AND entitlement.organization_id = ?
            AND entitlement.course_id = ? AND entitlement.account_user_id = ?
            AND entitlement.user_email = ? AND entitlement.grant_type = 'purchase'
            AND entitlement.source_reference = ? AND entitlement.status = 'revoked'
            AND entitlement.version = ? AND entitlement.revoked_by = ?
        )
      `,
        )
        .bind(
          auditId,
          ORGANIZATION_ID,
          STRIPE_ACTOR,
          outcomeCode === "dispute_won_held"
            ? "academy.checkout.dispute_won_held"
            : outcomeCode === "dispute_lost"
              ? "academy.checkout.dispute_lost"
              : "academy.checkout.dispute_observed",
          order.id,
          `stripe:${event.id}`,
          auditPayload,
          now,
          order.id,
          ORGANIZATION_ID,
          order.status,
          Number(order.version),
          entitlement.id,
          ORGANIZATION_ID,
          order.courseId,
          order.accountUserId,
          order.userEmail,
          sourceReference,
          Number(entitlement.version),
          STRIPE_ACTOR,
        ),
      db
        .prepare(
          `
        UPDATE academy_payment_events
        SET status = CASE WHEN
          EXISTS (
            SELECT 1 FROM academy_checkout_orders orders
            WHERE orders.id = ? AND orders.organization_id = ?
              AND orders.status = ? AND orders.version = ?
          ) AND EXISTS (
            SELECT 1 FROM academy_entitlements entitlement
            WHERE entitlement.id = ? AND entitlement.organization_id = ?
              AND entitlement.course_id = ? AND entitlement.account_user_id = ?
              AND entitlement.user_email = ? AND entitlement.grant_type = 'purchase'
              AND entitlement.source_reference = ? AND entitlement.status = 'revoked'
              AND entitlement.version = ? AND entitlement.revoked_by = ?
          ) AND EXISTS (
            SELECT 1 FROM audit_events audit WHERE audit.id = ?
          ) THEN 'applied' ELSE 'invalid' END,
          outcome_code = ?, processed_at = ?, version = version + 1
        WHERE event_id = ? AND payload_sha256 = ? AND status = 'received'
          AND version = 1
      `,
        )
        .bind(
          order.id,
          ORGANIZATION_ID,
          order.status,
          Number(order.version),
          entitlement.id,
          ORGANIZATION_ID,
          order.courseId,
          order.accountUserId,
          order.userEmail,
          sourceReference,
          Number(entitlement.version),
          STRIPE_ACTOR,
          auditId,
          outcomeCode,
          now,
          event.id,
          payloadSha256,
        ),
    ],
    [1, 1, 1],
  );

  return { status: "applied", outcomeCode, orderId: order.id };
}

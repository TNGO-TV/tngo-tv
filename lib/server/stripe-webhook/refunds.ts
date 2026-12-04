import { logError } from "../log";
import { retrieveStripeTestObject } from "../stripe-academy";
import {
  ORGANIZATION_ID,
  STRIPE_ACTOR,
  WebhookTransientError,
  recordIgnoredEvent,
  insertReceivedEvent,
  runExactBatch,
  loadOrderByPaymentIntent,
  expandableId,
  stripeId,
  liveObjectError,
} from "./shared";
import {
  type JsonObject,
  type StripeWebhookEvent,
  type CheckoutOrder,
  type StripeRefund,
  type EntitlementRow,
  type WebhookDecision,
} from "./types";

export async function handleRefundEvent(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
): Promise<WebhookDecision> {
  const eventRefundId = stripeId(event.dataObject.id);
  if (!eventRefundId || !/^re_[A-Za-z0-9]+$/.test(eventRefundId)) {
    return recordIgnoredEvent(db, event, payloadSha256, event.objectId, null, "refund_id_invalid");
  }

  const refund = await retrieveStripeTestObject<StripeRefund>(`/v1/refunds/${eventRefundId}`);
  if (refund.livemode === true) throw liveObjectError();
  const paymentIntentId = expandableId(refund.payment_intent);
  if (
    refund.object !== "refund" ||
    refund.id !== eventRefundId ||
    typeof refund.status !== "string" ||
    !Number.isSafeInteger(refund.amount) ||
    Number(refund.amount) <= 0 ||
    typeof refund.currency !== "string"
  ) {
    throw new WebhookTransientError("Stripe returned an invalid Refund.");
  }
  if (!paymentIntentId || !/^pi_[A-Za-z0-9]+$/.test(paymentIntentId)) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventRefundId,
      null,
      "refund_payment_intent_missing",
    );
  }

  const order = await loadOrderByPaymentIntent(db, paymentIntentId);
  if (!order) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventRefundId,
      null,
      "refund_order_not_found",
    );
  }
  if (
    order.stripePaymentIntentId !== paymentIntentId ||
    refund.currency !== order.currency.toLowerCase()
  ) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventRefundId,
      order.id,
      "refund_order_mismatch",
    );
  }

  if (event.type === "refund.failed") {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventRefundId,
      order.id,
      "refund_failed_ignored",
    );
  }

  if (refund.status !== "succeeded") {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventRefundId,
      order.id,
      refundOutcome(refund.status),
    );
  }
  if (order.status === "refunded") {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventRefundId,
      order.id,
      "order_already_refunded",
    );
  }
  if (order.status !== "paid" && order.status !== "disputed") {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventRefundId,
      order.id,
      `refund_after_${order.status}`,
    );
  }

  const history = await appliedRefundHistory(db, order);
  const existingAmount = history.amounts.get(eventRefundId);
  if (existingAmount !== undefined) {
    if (existingAmount !== Number(refund.amount))
      throw new WebhookTransientError("Refund identity changed.");
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventRefundId,
      order.id,
      "refund_already_recorded",
    );
  }
  if (Number(refund.amount) > Number(order.priceMinor) - history.total) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventRefundId,
      order.id,
      "refund_amount_invalid",
    );
  }
  const total = history.total + Number(refund.amount);
  if (total < Number(order.priceMinor))
    return applyPartialRefund(db, event, payloadSha256, refund, order, paymentIntentId, total);
  return applyFullRefund(db, event, payloadSha256, refund, order, paymentIntentId);
}

type AppliedRefundHistory = { total: number; amounts: Map<string, number> };

async function appliedRefundHistory(
  db: D1Database,
  order: CheckoutOrder,
): Promise<AppliedRefundHistory> {
  const result = await db
    .prepare(
      `
    SELECT e.object_id AS refundId, e.payload_sha256 AS payloadSha256, a.payload_json AS payload
    FROM academy_payment_events e LEFT JOIN audit_events a
      ON a.id='audit_stripe_'||e.event_id AND a.organization_id=e.organization_id
      AND a.entity_id=e.checkout_order_id AND a.entity_type='academy_checkout_order'
      AND a.request_id='stripe:'||e.event_id AND a.actor_email='stripe:test'
      AND a.action IN ('academy.checkout.partially_refunded','academy.checkout.refunded')
    WHERE e.organization_id='org_tngo' AND e.checkout_order_id=? AND e.provider='stripe'
      AND e.mode='test' AND e.livemode=0 AND e.status='applied' AND e.version=2
      AND e.event_type IN ('refund.created','refund.updated')
      AND e.outcome_code IN ('partial_refund_recorded','full_refund_revoked')
    ORDER BY e.event_id LIMIT 1001
  `,
    )
    .bind(order.id)
    .all<{ refundId: string; payloadSha256: string; payload: string | null }>();
  const rows = result.results ?? [],
    amounts = new Map<string, number>();
  let total = 0;
  if (rows.length > 1000)
    throw new WebhookTransientError("Refund history requires reconciliation.");
  for (const row of rows) {
    let payload: JsonObject;
    try {
      payload = JSON.parse(row.payload ?? "null");
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        logError("payments.refund.evidence", error, { status: 503 });
      throw new WebhookTransientError("Refund evidence is unavailable.");
    }
    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      payload.refundId !== row.refundId ||
      payload.orderId !== order.id ||
      payload.courseId !== order.courseId ||
      payload.paymentIntentId !== order.stripePaymentIntentId ||
      payload.currency !== order.currency ||
      payload.payloadSha256 !== row.payloadSha256 ||
      !/^[a-f0-9]{64}$/.test(row.payloadSha256) ||
      !/^re_[A-Za-z0-9]+$/.test(row.refundId) ||
      amounts.has(row.refundId) ||
      !Number.isSafeInteger(payload.amountMinor) ||
      Number(payload.amountMinor) <= 0 ||
      Number(payload.amountMinor) > Number(order.priceMinor) - total
    )
      throw new WebhookTransientError("Refund evidence requires reconciliation.");
    total += Number(payload.amountMinor);
    amounts.set(row.refundId, Number(payload.amountMinor));
  }
  return { total, amounts };
}

async function applyPartialRefund(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
  refund: StripeRefund,
  order: CheckoutOrder,
  paymentIntentId: string,
  cumulativeRefundedMinor: number,
): Promise<WebhookDecision> {
  const now = new Date().toISOString(),
    auditId = `audit_stripe_${event.id}`,
    nextVersion = Number(order.version) + 1;
  const payload = JSON.stringify({
    eventId: event.id,
    eventType: event.type,
    refundId: refund.id,
    orderId: order.id,
    courseId: order.courseId,
    paymentIntentId,
    amountMinor: Number(refund.amount),
    cumulativeRefundedMinor,
    currency: order.currency,
    payloadSha256,
  });
  await runExactBatch(
    db,
    [
      insertReceivedEvent(db, event, payloadSha256, String(refund.id), order.id, now),
      db
        .prepare(
          `UPDATE academy_checkout_orders SET updated_at=?,version=version+1
      WHERE id=? AND organization_id='org_tngo' AND version=? AND status=? AND stripe_payment_intent_id=?
      AND NOT EXISTS(SELECT 1 FROM academy_payment_events WHERE organization_id='org_tngo'
        AND checkout_order_id=? AND object_id=? AND status='applied'
        AND outcome_code IN ('partial_refund_recorded','full_refund_revoked'))`,
        )
        .bind(
          now,
          order.id,
          Number(order.version),
          order.status,
          paymentIntentId,
          order.id,
          String(refund.id),
        ),
      db
        .prepare(
          `INSERT INTO audit_events
      (id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
      SELECT ?,'org_tngo','stripe:test','academy.checkout.partially_refunded','academy_checkout_order',?,?,?,?
      WHERE changes()=1 AND EXISTS(SELECT 1 FROM academy_checkout_orders WHERE id=? AND organization_id='org_tngo'
        AND version=? AND status=? AND stripe_payment_intent_id=? AND updated_at=?)`,
        )
        .bind(
          auditId,
          order.id,
          `stripe:${event.id}`,
          payload,
          now,
          order.id,
          nextVersion,
          order.status,
          paymentIntentId,
          now,
        ),
      db
        .prepare(
          `UPDATE academy_payment_events SET status=CASE WHEN
      EXISTS(SELECT 1 FROM academy_checkout_orders WHERE id=? AND organization_id='org_tngo'
        AND version=? AND status=? AND stripe_payment_intent_id=? AND updated_at=?)
      AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo' AND payload_json=?)
      THEN 'applied' ELSE 'invalid' END,outcome_code='partial_refund_recorded',processed_at=?,version=version+1
      WHERE event_id=? AND payload_sha256=? AND status='received' AND version=1`,
        )
        .bind(
          order.id,
          nextVersion,
          order.status,
          paymentIntentId,
          now,
          auditId,
          payload,
          now,
          event.id,
          payloadSha256,
        ),
    ],
    [1, 1, 1, 1],
  );
  return { status: "applied", outcomeCode: "partial_refund_recorded", orderId: order.id };
}

async function applyFullRefund(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
  refund: StripeRefund,
  order: CheckoutOrder,
  paymentIntentId: string,
): Promise<WebhookDecision> {
  const sourceReference = `academy_checkout:${order.id}`;
  const entitlement = await db
    .prepare(
      `
    SELECT id, status, revoked_by AS revokedBy
    FROM academy_entitlements
    WHERE organization_id = ? AND course_id = ? AND account_user_id = ?
      AND user_email = ? AND grant_type = 'purchase'
      AND source_reference = ?
    LIMIT 1
  `,
    )
    .bind(ORGANIZATION_ID, order.courseId, order.accountUserId, order.userEmail, sourceReference)
    .first<EntitlementRow & { revokedBy: string | null }>();
  if (!entitlement || !["active", "revoked"].includes(entitlement.status)) {
    throw new WebhookTransientError("The paid entitlement cannot be revoked safely.");
  }

  const now = new Date().toISOString();
  const auditId = `audit_stripe_${event.id}`;
  const expectedOrderVersion = Number(order.version) + 1;
  const expectedEntitlementVersionRow = await db
    .prepare(
      `
    SELECT version FROM academy_entitlements WHERE id = ? LIMIT 1
  `,
    )
    .bind(entitlement.id)
    .first<{ version: number }>();
  if (!expectedEntitlementVersionRow) {
    throw new WebhookTransientError("The paid entitlement changed during refund handling.");
  }
  const shouldRevoke = entitlement.status === "active";
  const expectedRevokedBy = shouldRevoke ? STRIPE_ACTOR : entitlement.revokedBy;
  const expectedEntitlementVersion =
    Number(expectedEntitlementVersionRow.version) + (shouldRevoke ? 1 : 0);
  const auditPayload = JSON.stringify({
    eventId: event.id,
    eventType: event.type,
    refundId: refund.id,
    orderId: order.id,
    courseId: order.courseId,
    paymentIntentId,
    entitlementId: entitlement.id,
    amountMinor: Number(refund.amount),
    currency: order.currency,
    payloadSha256,
  });

  await runExactBatch(
    db,
    [
      insertReceivedEvent(db, event, payloadSha256, String(refund.id), order.id, now),
      db
        .prepare(
          `
        UPDATE academy_checkout_orders
        SET status = 'refunded', refunded_at = COALESCE(refunded_at, ?),
            updated_at = ?, version = version + 1
        WHERE id = ? AND organization_id = ? AND version = ? AND status = ?
          AND stripe_payment_intent_id = ?
      `,
        )
        .bind(
          now,
          now,
          order.id,
          ORGANIZATION_ID,
          Number(order.version),
          order.status,
          paymentIntentId,
        ),
      ...(shouldRevoke
        ? [
            db
              .prepare(
                `
        UPDATE academy_entitlements
        SET status = 'revoked', revoked_by = ?, revoked_at = ?, updated_at = ?,
            version = version + 1
        WHERE changes()=1 AND id = ? AND organization_id = ? AND status = 'active'
          AND version = ? AND source_reference = ?
      `,
              )
              .bind(
                STRIPE_ACTOR,
                now,
                now,
                entitlement.id,
                ORGANIZATION_ID,
                Number(expectedEntitlementVersionRow.version),
                sourceReference,
              ),
          ]
        : []),
      db
        .prepare(
          `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, 'academy.checkout.refunded', 'academy_checkout_order', ?,
               ?, ?, ?
        WHERE changes()=1 AND EXISTS (
          SELECT 1 FROM academy_checkout_orders orders
          WHERE orders.id = ? AND orders.organization_id = ?
            AND orders.status = 'refunded' AND orders.version = ?
            AND orders.stripe_payment_intent_id = ?
        ) AND EXISTS (
          SELECT 1 FROM academy_entitlements entitlement
          WHERE entitlement.id = ? AND entitlement.organization_id = ?
            AND entitlement.status = 'revoked' AND entitlement.version = ?
            AND entitlement.revoked_by IS ?
        )
      `,
        )
        .bind(
          auditId,
          ORGANIZATION_ID,
          STRIPE_ACTOR,
          order.id,
          `stripe:${event.id}`,
          auditPayload,
          now,
          order.id,
          ORGANIZATION_ID,
          expectedOrderVersion,
          paymentIntentId,
          entitlement.id,
          ORGANIZATION_ID,
          expectedEntitlementVersion,
          expectedRevokedBy,
        ),
      db
        .prepare(
          `
        UPDATE academy_payment_events
        SET status = CASE WHEN
          EXISTS (
            SELECT 1 FROM academy_checkout_orders orders
            WHERE orders.id = ? AND orders.organization_id = ?
              AND orders.status = 'refunded' AND orders.version = ?
              AND orders.stripe_payment_intent_id = ?
          ) AND EXISTS (
            SELECT 1 FROM academy_entitlements entitlement
            WHERE entitlement.id = ? AND entitlement.organization_id = ?
              AND entitlement.status = 'revoked' AND entitlement.version = ?
              AND entitlement.revoked_by IS ?
          ) AND EXISTS (
            SELECT 1 FROM audit_events audit WHERE audit.id = ?
          ) THEN 'applied' ELSE 'invalid' END,
          outcome_code = 'full_refund_revoked', processed_at = ?,
          version = version + 1
        WHERE event_id = ? AND payload_sha256 = ? AND status = 'received'
          AND version = 1
      `,
        )
        .bind(
          order.id,
          ORGANIZATION_ID,
          expectedOrderVersion,
          paymentIntentId,
          entitlement.id,
          ORGANIZATION_ID,
          expectedEntitlementVersion,
          expectedRevokedBy,
          auditId,
          now,
          event.id,
          payloadSha256,
        ),
    ],
    [1, 1, ...(shouldRevoke ? [1] : []), 1, 1],
  );

  return {
    status: "applied",
    outcomeCode: "full_refund_revoked",
    orderId: order.id,
  };
}

function refundOutcome(status: string) {
  switch (status) {
    case "pending":
      return "refund_pending_ignored";
    case "requires_action":
      return "refund_requires_action_ignored";
    case "failed":
      return "refund_failed_ignored";
    case "canceled":
      return "refund_canceled_ignored";
    default:
      return "refund_status_ignored";
  }
}

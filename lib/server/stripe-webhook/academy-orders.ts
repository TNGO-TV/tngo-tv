import { retrieveStripeTestObject } from "../stripe-academy";
import {
  ORGANIZATION_ID,
  STRIPE_ACTOR,
  WebhookTransientError,
  recordIgnoredEvent,
  insertReceivedEvent,
  runExactBatch,
  loadOrderById,
  expandableId,
  opaqueReference,
  stripeId,
  isObject,
  liveObjectError,
} from "./shared";
import {
  type StripeWebhookEvent,
  type CheckoutOrder,
  type CheckoutSession,
  type EnrollmentBinding,
  type EntitlementRow,
  type WebhookDecision,
} from "./types";

export async function handleCheckoutEvent(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
): Promise<WebhookDecision> {
  const eventSessionId = stripeId(event.dataObject.id);
  if (!eventSessionId || !/^cs_test_[A-Za-z0-9]+$/.test(eventSessionId)) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      event.objectId,
      null,
      "checkout_session_id_invalid",
    );
  }

  const session = await retrieveStripeTestObject<CheckoutSession>(
    `/v1/checkout/sessions/${eventSessionId}`,
  );
  if (session.livemode === true) throw liveObjectError();
  if (
    session.object !== "checkout.session" ||
    session.id !== eventSessionId ||
    session.livemode !== false
  ) {
    throw new WebhookTransientError("Stripe returned an invalid Checkout Session.");
  }

  const referenceId = opaqueReference(session.client_reference_id);
  if (!referenceId) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventSessionId,
      null,
      "checkout_reference_invalid",
    );
  }

  const order = await loadOrderById(db, referenceId);
  if (!order) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventSessionId,
      null,
      "checkout_order_not_found",
    );
  }

  if (order.stripeCheckoutSessionId === null && order.status === "creating") {
    throw new WebhookTransientError("The local Checkout Session is still being recorded.");
  }

  const mismatch = checkoutMismatch(order, session);
  if (mismatch) {
    return recordIgnoredEvent(db, event, payloadSha256, eventSessionId, order.id, mismatch);
  }

  const paymentIntentId = expandableId(session.payment_intent);
  if (
    session.payment_status === "paid" &&
    (event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded")
  ) {
    if (session.status !== "complete") {
      return recordIgnoredEvent(
        db,
        event,
        payloadSha256,
        eventSessionId,
        order.id,
        "paid_checkout_not_complete",
      );
    }
    if (!paymentIntentId || !/^pi_[A-Za-z0-9]+$/.test(paymentIntentId)) {
      throw new WebhookTransientError("The paid Checkout Session has no PaymentIntent.");
    }
    if (order.status === "paid") {
      return recordIgnoredEvent(
        db,
        event,
        payloadSha256,
        eventSessionId,
        order.id,
        "order_already_paid",
      );
    }
    if (order.status === "refunded" || order.status === "disputed") {
      return recordIgnoredEvent(
        db,
        event,
        payloadSha256,
        eventSessionId,
        order.id,
        "paid_event_after_access_hold",
      );
    }
    if (order.status !== "open" && order.status !== "processing") {
      throw new WebhookTransientError("The paid order is not in a payable local state.");
    }
    return applyPaidCheckout(db, event, payloadSha256, session, order, paymentIntentId);
  }

  if (event.type === "checkout.session.completed") {
    if (session.status !== "complete" || session.payment_status !== "unpaid") {
      return recordIgnoredEvent(
        db,
        event,
        payloadSha256,
        eventSessionId,
        order.id,
        "checkout_completion_state_invalid",
      );
    }
    if (order.status === "open") {
      return applyCheckoutLifecycle(
        db,
        event,
        payloadSha256,
        order,
        eventSessionId,
        paymentIntentId,
        "processing",
        null,
        "checkout_processing",
      );
    }
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventSessionId,
      order.id,
      `completion_after_${order.status}`,
    );
  }

  if (event.type === "checkout.session.async_payment_succeeded") {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventSessionId,
      order.id,
      "async_success_state_invalid",
    );
  }

  if (event.type === "checkout.session.async_payment_failed") {
    if (session.status !== "complete" || session.payment_status !== "unpaid") {
      return recordIgnoredEvent(
        db,
        event,
        payloadSha256,
        eventSessionId,
        order.id,
        "async_failure_state_invalid",
      );
    }
    if (order.status === "open" || order.status === "processing") {
      return applyCheckoutLifecycle(
        db,
        event,
        payloadSha256,
        order,
        eventSessionId,
        paymentIntentId,
        "failed",
        "stripe_async_payment_failed",
        "async_payment_failed",
      );
    }
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventSessionId,
      order.id,
      `async_failure_after_${order.status}`,
    );
  }

  if (session.status !== "expired" || session.payment_status === "paid") {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      eventSessionId,
      order.id,
      "checkout_expiry_state_invalid",
    );
  }
  if (order.status === "open" || order.status === "processing") {
    return applyCheckoutLifecycle(
      db,
      event,
      payloadSha256,
      order,
      eventSessionId,
      paymentIntentId,
      "expired",
      "stripe_checkout_expired",
      "checkout_expired",
    );
  }
  return recordIgnoredEvent(
    db,
    event,
    payloadSha256,
    eventSessionId,
    order.id,
    `expiry_after_${order.status}`,
  );
}

function checkoutMismatch(order: CheckoutOrder, session: CheckoutSession) {
  const metadata = isObject(session.metadata) ? session.metadata : null;
  if (
    order.organizationId !== ORGANIZATION_ID ||
    order.provider !== "stripe" ||
    order.mode !== "test" ||
    session.mode !== "payment" ||
    session.client_reference_id !== order.id ||
    session.id !== order.stripeCheckoutSessionId ||
    !metadata ||
    metadata.academy_order_id !== order.id ||
    metadata.academy_course_id !== order.courseId ||
    metadata.academy_account_user_id !== order.accountUserId
  ) {
    return "checkout_identity_mismatch";
  }
  if (
    !Number.isSafeInteger(session.amount_total) ||
    Number(session.amount_total) !== Number(order.priceMinor) ||
    session.currency !== order.currency.toLowerCase()
  ) {
    return "checkout_amount_mismatch";
  }
  if (
    typeof session.payment_status !== "string" ||
    !["paid", "unpaid", "no_payment_required"].includes(session.payment_status)
  ) {
    return "checkout_payment_status_invalid";
  }
  const paymentIntentId = expandableId(session.payment_intent);
  if (order.stripePaymentIntentId !== null && paymentIntentId !== order.stripePaymentIntentId) {
    return "checkout_payment_intent_mismatch";
  }
  return null;
}

async function applyPaidCheckout(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
  session: CheckoutSession,
  order: CheckoutOrder,
  paymentIntentId: string,
): Promise<WebhookDecision> {
  const sourceReference = `academy_checkout:${order.id}`;
  const [sourceEntitlement, activeEntitlement, enrollment] = await Promise.all([
    db
      .prepare(
        `
      SELECT id, status
      FROM academy_entitlements
      WHERE organization_id = ? AND grant_type = 'purchase'
        AND source_reference = ?
      LIMIT 1
    `,
      )
      .bind(ORGANIZATION_ID, sourceReference)
      .first<EntitlementRow>(),
    db
      .prepare(
        `
      SELECT id, status
      FROM academy_entitlements
      WHERE organization_id = ? AND course_id = ? AND status = 'active'
        AND account_user_id = ? AND user_email = ?
      LIMIT 1
    `,
      )
      .bind(ORGANIZATION_ID, order.courseId, order.accountUserId, order.userEmail)
      .first<EntitlementRow>(),
    db
      .prepare(
        `
      SELECT enrollment.id, enrollment.entitlement_id AS entitlementId,
             entitlement.status AS entitlementStatus,
             enrollment.account_user_id AS accountUserId,
             enrollment.user_email AS userEmail, enrollment.status,
             enrollment.completed_at AS completedAt,
             enrollment.withdrawn_at AS withdrawnAt, enrollment.version
      FROM academy_enrollments enrollment
      LEFT JOIN academy_entitlements entitlement
        ON entitlement.id = enrollment.entitlement_id
       AND entitlement.organization_id = enrollment.organization_id
      WHERE enrollment.organization_id = ? AND enrollment.course_id = ?
        AND enrollment.account_user_id = ?
      LIMIT 1
    `,
      )
      .bind(ORGANIZATION_ID, order.courseId, order.accountUserId)
      .first<EnrollmentBinding>(),
  ]);

  if (sourceEntitlement || activeEntitlement) {
    throw new WebhookTransientError("A conflicting purchase entitlement already exists.");
  }
  if (
    enrollment &&
    (enrollment.accountUserId !== order.accountUserId ||
      enrollment.userEmail !== order.userEmail ||
      (enrollment.entitlementId !== null &&
        enrollment.entitlementStatus !== "revoked" &&
        enrollment.entitlementStatus !== "expired"))
  ) {
    throw new WebhookTransientError("The existing enrollment cannot be rebound safely.");
  }

  const now = new Date().toISOString();
  const entitlementId = `academy_entitlement_${crypto.randomUUID()}`;
  const enrollmentId = enrollment?.id ?? `academy_enrollment_${crypto.randomUUID()}`;
  const auditId = `audit_stripe_${event.id}`;
  const expectedOrderVersion = Number(order.version) + 1;
  const expectedEnrollmentVersion = enrollment ? Number(enrollment.version) + 1 : 1;
  const expectedEnrollmentStatus =
    enrollment?.status === "withdrawn" ? "active" : (enrollment?.status ?? "active");
  const expectedCompletedAt =
    enrollment?.status === "withdrawn" ? null : (enrollment?.completedAt ?? null);
  const expectedWithdrawnAt =
    enrollment?.status === "withdrawn" ? null : (enrollment?.withdrawnAt ?? null);
  const auditPayload = JSON.stringify({
    eventId: event.id,
    eventType: event.type,
    checkoutSessionId: session.id,
    orderId: order.id,
    courseId: order.courseId,
    accountUserId: order.accountUserId,
    paymentIntentId,
    entitlementId,
    enrollmentId,
    previousEnrollmentStatus: enrollment?.status ?? null,
    enrollmentStatus: expectedEnrollmentStatus,
    completedAt: expectedCompletedAt,
    withdrawnAt: expectedWithdrawnAt,
    amountMinor: Number(order.priceMinor),
    currency: order.currency,
    payloadSha256,
  });

  const enrollmentMutation = enrollment
    ? db
        .prepare(
          `
        UPDATE academy_enrollments
        SET entitlement_id = ?,
            status = CASE WHEN status = 'withdrawn' THEN 'active' ELSE status END,
            completed_at = CASE WHEN status = 'withdrawn' THEN NULL ELSE completed_at END,
            withdrawn_at = CASE WHEN status = 'withdrawn' THEN NULL ELSE withdrawn_at END,
            updated_by = ?, updated_at = ?, version = version + 1
        WHERE id = ? AND organization_id = ? AND course_id = ?
          AND account_user_id = ? AND user_email = ? AND version = ?
          AND entitlement_id IS ? AND status = ?
          AND completed_at IS ? AND withdrawn_at IS ?
          AND (entitlement_id IS NULL OR EXISTS (
            SELECT 1 FROM academy_entitlements previous
            WHERE previous.id = academy_enrollments.entitlement_id
              AND previous.organization_id = ? AND previous.course_id = ?
              AND previous.account_user_id = ? AND previous.user_email = ?
              AND previous.status IN ('revoked', 'expired')
          ))
      `,
        )
        .bind(
          entitlementId,
          STRIPE_ACTOR,
          now,
          enrollment.id,
          ORGANIZATION_ID,
          order.courseId,
          order.accountUserId,
          order.userEmail,
          Number(enrollment.version),
          enrollment.entitlementId,
          enrollment.status,
          enrollment.completedAt,
          enrollment.withdrawnAt,
          ORGANIZATION_ID,
          order.courseId,
          order.accountUserId,
          order.userEmail,
        )
    : db
        .prepare(
          `
        INSERT INTO academy_enrollments
          (id, organization_id, course_id, entitlement_id, account_user_id,
           user_email, status, enrolled_at, completed_at, withdrawn_at,
           created_by, updated_by, version, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'active', ?, NULL, NULL, ?, ?, 1, ?, ?)
      `,
        )
        .bind(
          enrollmentId,
          ORGANIZATION_ID,
          order.courseId,
          entitlementId,
          order.accountUserId,
          order.userEmail,
          now,
          order.userEmail,
          order.userEmail,
          now,
          now,
        );

  await runExactBatch(
    db,
    [
      insertReceivedEvent(db, event, payloadSha256, String(session.id), order.id, now),
      db
        .prepare(
          `
        UPDATE academy_checkout_orders
        SET status = 'paid',
            stripe_payment_intent_id = COALESCE(stripe_payment_intent_id, ?),
            failure_code = NULL, paid_at = COALESCE(paid_at, ?),
            updated_at = ?, version = version + 1
        WHERE id = ? AND organization_id = ? AND provider = 'stripe'
          AND mode = 'test' AND version = ? AND status = ?
          AND stripe_checkout_session_id = ?
          AND (stripe_payment_intent_id IS NULL OR stripe_payment_intent_id = ?)
      `,
        )
        .bind(
          paymentIntentId,
          now,
          now,
          order.id,
          ORGANIZATION_ID,
          Number(order.version),
          order.status,
          session.id,
          paymentIntentId,
        ),
      db
        .prepare(
          `
        INSERT INTO academy_entitlements
          (id, organization_id, course_id, account_user_id, user_email,
           grant_type, source_reference, status, starts_at, expires_at,
           granted_by, revoked_by, revoked_at, version, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'purchase', ?, 'active', ?, NULL, ?, NULL,
                NULL, 1, ?, ?)
      `,
        )
        .bind(
          entitlementId,
          ORGANIZATION_ID,
          order.courseId,
          order.accountUserId,
          order.userEmail,
          sourceReference,
          now,
          STRIPE_ACTOR,
          now,
          now,
        ),
      enrollmentMutation,
      db
        .prepare(
          `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, ?, ?, 'academy.checkout.paid', 'academy_checkout_order', ?,
               ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM academy_checkout_orders orders
          WHERE orders.id = ? AND orders.organization_id = ?
            AND orders.status = 'paid' AND orders.version = ?
            AND orders.stripe_payment_intent_id = ?
        ) AND EXISTS (
          SELECT 1 FROM academy_entitlements entitlement
          WHERE entitlement.id = ? AND entitlement.organization_id = ?
            AND entitlement.source_reference = ? AND entitlement.status = 'active'
        ) AND EXISTS (
          SELECT 1 FROM academy_enrollments enrollment
          WHERE enrollment.id = ? AND enrollment.organization_id = ?
            AND enrollment.entitlement_id = ?
            AND enrollment.status = ? AND enrollment.version = ?
            AND enrollment.completed_at IS ? AND enrollment.withdrawn_at IS ?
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
          entitlementId,
          ORGANIZATION_ID,
          sourceReference,
          enrollmentId,
          ORGANIZATION_ID,
          entitlementId,
          expectedEnrollmentStatus,
          expectedEnrollmentVersion,
          expectedCompletedAt,
          expectedWithdrawnAt,
        ),
      db
        .prepare(
          `
        UPDATE academy_payment_events
        SET status = CASE WHEN
          EXISTS (
            SELECT 1 FROM academy_checkout_orders orders
            WHERE orders.id = ? AND orders.organization_id = ?
              AND orders.status = 'paid' AND orders.version = ?
              AND orders.stripe_payment_intent_id = ?
          ) AND EXISTS (
            SELECT 1 FROM academy_entitlements entitlement
            WHERE entitlement.id = ? AND entitlement.organization_id = ?
              AND entitlement.source_reference = ? AND entitlement.status = 'active'
          ) AND EXISTS (
          SELECT 1 FROM academy_enrollments enrollment
          WHERE enrollment.id = ? AND enrollment.organization_id = ?
            AND enrollment.entitlement_id = ?
            AND enrollment.status = ? AND enrollment.version = ?
            AND enrollment.completed_at IS ? AND enrollment.withdrawn_at IS ?
          ) AND EXISTS (
            SELECT 1 FROM audit_events audit WHERE audit.id = ?
          ) THEN 'applied' ELSE 'invalid' END,
          outcome_code = 'paid_entitlement_granted', processed_at = ?,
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
          entitlementId,
          ORGANIZATION_ID,
          sourceReference,
          enrollmentId,
          ORGANIZATION_ID,
          entitlementId,
          expectedEnrollmentStatus,
          expectedEnrollmentVersion,
          expectedCompletedAt,
          expectedWithdrawnAt,
          auditId,
          now,
          event.id,
          payloadSha256,
        ),
    ],
    [1, 1, 1, 1, 1, 1],
  );

  return {
    status: "applied",
    outcomeCode: "paid_entitlement_granted",
    orderId: order.id,
  };
}

async function applyCheckoutLifecycle(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
  order: CheckoutOrder,
  checkoutSessionId: string,
  paymentIntentId: string | null,
  nextStatus: "processing" | "failed" | "expired",
  failureCode: string | null,
  outcomeCode: string,
): Promise<WebhookDecision> {
  if (
    paymentIntentId !== null &&
    (!/^pi_[A-Za-z0-9]+$/.test(paymentIntentId) ||
      (order.stripePaymentIntentId !== null && order.stripePaymentIntentId !== paymentIntentId))
  ) {
    return recordIgnoredEvent(
      db,
      event,
      payloadSha256,
      checkoutSessionId,
      order.id,
      "checkout_payment_intent_mismatch",
    );
  }

  const now = new Date().toISOString();
  const auditId = `audit_stripe_${event.id}`;
  const expectedOrderVersion = Number(order.version) + 1;
  const action =
    nextStatus === "processing"
      ? "academy.checkout.processing"
      : nextStatus === "failed"
        ? "academy.checkout.failed"
        : "academy.checkout.expired";
  const auditPayload = JSON.stringify({
    eventId: event.id,
    eventType: event.type,
    orderId: order.id,
    checkoutSessionId,
    paymentIntentId,
    previousStatus: order.status,
    status: nextStatus,
    failureCode,
    payloadSha256,
  });

  const orderMutation = paymentIntentId
    ? db
        .prepare(
          `
        UPDATE academy_checkout_orders
        SET status = ?, failure_code = ?,
            stripe_payment_intent_id = COALESCE(stripe_payment_intent_id, ?),
            updated_at = ?, version = version + 1
        WHERE id = ? AND organization_id = ? AND version = ? AND status = ?
          AND stripe_checkout_session_id = ?
          AND (stripe_payment_intent_id IS NULL OR stripe_payment_intent_id = ?)
      `,
        )
        .bind(
          nextStatus,
          failureCode,
          paymentIntentId,
          now,
          order.id,
          ORGANIZATION_ID,
          Number(order.version),
          order.status,
          checkoutSessionId,
          paymentIntentId,
        )
    : db
        .prepare(
          `
        UPDATE academy_checkout_orders
        SET status = ?, failure_code = ?, updated_at = ?, version = version + 1
        WHERE id = ? AND organization_id = ? AND version = ? AND status = ?
          AND stripe_checkout_session_id = ?
      `,
        )
        .bind(
          nextStatus,
          failureCode,
          now,
          order.id,
          ORGANIZATION_ID,
          Number(order.version),
          order.status,
          checkoutSessionId,
        );

  await runExactBatch(
    db,
    [
      insertReceivedEvent(db, event, payloadSha256, checkoutSessionId, order.id, now),
      orderMutation,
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
            AND orders.status = ? AND orders.version = ?
        )
      `,
        )
        .bind(
          auditId,
          ORGANIZATION_ID,
          STRIPE_ACTOR,
          action,
          order.id,
          `stripe:${event.id}`,
          auditPayload,
          now,
          order.id,
          ORGANIZATION_ID,
          nextStatus,
          expectedOrderVersion,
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
          nextStatus,
          expectedOrderVersion,
          auditId,
          outcomeCode,
          now,
          event.id,
          payloadSha256,
        ),
    ],
    [1, 1, 1, 1],
  );

  return { status: "applied", outcomeCode, orderId: order.id };
}

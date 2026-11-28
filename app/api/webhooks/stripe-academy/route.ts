import { applyBillingEvent } from "../../../../lib/server/native-billing";
import {
  applyBillingTransfer,
  reverseBillingSettlement,
} from "../../../../lib/server/billing-settlements";
import { fulfilD1PaymentEvent } from "../../../../lib/server/academy-d1-checkout";
import { processCreatorSubscriptionWebhook } from "../../../../lib/server/creator-subscriptions";
import { getD1 } from "../../../../db";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError } from "../../../../lib/server/request";
import {
  requireStripeTestWebhookSecret,
  retrieveStripeTestObject,
  StripeAcademyError,
  verifyStripeTestWebhook,
} from "../../../../lib/server/stripe-academy";

const ORGANIZATION_ID = "org_tngo";
const STRIPE_ACTOR = "stripe:test";
const MAXIMUM_WEBHOOK_BYTES = 256 * 1024;

const checkoutEventTypes = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
]);

// Closed selection excludes preview/upcoming invoices and unrelated billing events.
const creatorLifecycleEventTypes = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.finalized",
  "invoice.voided",
  "invoice.marked_uncollectible",
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.closed",
]);

const refundEventTypes = new Set(["refund.created", "refund.updated", "refund.failed"]);

const disputeEventTypes = new Set(["charge.dispute.created", "charge.dispute.closed"]);

type JsonObject = Record<string, unknown>;

type StripeWebhookEvent = {
  id: string;
  type: string;
  livemode: false;
  created: number;
  dataObject: JsonObject;
  objectId: string;
};

type PaymentEventRow = {
  payloadSha256: string;
  status: "received" | "applied" | "ignored" | "failed";
  outcomeCode: string | null;
};

type CheckoutOrderStatus =
  "creating" | "open" | "processing" | "paid" | "expired" | "failed" | "refunded" | "disputed";

type CheckoutOrder = {
  id: string;
  organizationId: string;
  courseId: string;
  accountUserId: string;
  userEmail: string;
  provider: string;
  mode: string;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
  stripeChargeId: string | null;
  priceMinor: number;
  currency: string;
  status: CheckoutOrderStatus;
  version: number;
};

type CheckoutSession = JsonObject & {
  id?: unknown;
  object?: unknown;
  livemode?: unknown;
  mode?: unknown;
  status?: unknown;
  payment_status?: unknown;
  payment_intent?: unknown;
  client_reference_id?: unknown;
  metadata?: unknown;
  amount_total?: unknown;
  currency?: unknown;
};

type StripeRefund = JsonObject & {
  id?: unknown;
  object?: unknown;
  livemode?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
  payment_intent?: unknown;
};

type StripeDispute = JsonObject & {
  id?: unknown;
  object?: unknown;
  livemode?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
  payment_intent?: unknown;
  charge?: unknown;
};

type EnrollmentBinding = {
  id: string;
  entitlementId: string | null;
  entitlementStatus: "active" | "revoked" | "expired" | null;
  accountUserId: string;
  userEmail: string;
  status: "active" | "completed" | "withdrawn";
  completedAt: string | null;
  withdrawnAt: string | null;
  version: number;
};

type EntitlementRow = {
  id: string;
  status: "active" | "revoked" | "expired";
};

type VersionedEntitlementRow = EntitlementRow & {
  version: number;
};

type WebhookDecision = {
  status: "applied" | "ignored";
  outcomeCode: string;
  orderId: string | null;
};

class WebhookRequestError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "WebhookRequestError";
    this.code = code;
    this.status = status;
  }
}

class WebhookTransientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebhookTransientError";
  }
}

export async function POST(request: Request) {
  let rawBody: string;
  try {
    rawBody = await readCappedRawBody(request, MAXIMUM_WEBHOOK_BYTES);
  } catch (reason) {
    if (reason instanceof WebhookRequestError) {
      return apiError(reason.code, reason.message, reason.status);
    }
    return apiError(
      "STRIPE_WEBHOOK_BODY_UNAVAILABLE",
      "The Stripe webhook body could not be read.",
      400,
    );
  }

  let verified = false;
  try {
    requireStripeTestWebhookSecret();
    verified = await verifyStripeTestWebhook(rawBody, request.headers.get("stripe-signature"));
  } catch {
    return apiError(
      "STRIPE_TEST_WEBHOOK_NOT_CONFIGURED",
      "Payment confirmation is not configured yet.",
      503,
    );
  }
  if (!verified) {
    return apiError("STRIPE_WEBHOOK_UNAUTHORIZED", "The Stripe webhook signature is invalid.", 401);
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(rawBody) as unknown;
  } catch {
    return apiError("STRIPE_WEBHOOK_INVALID", "The Stripe webhook body is invalid.", 400);
  }

  const parsed = parseStripeEvent(decoded);
  if (parsed === "live") {
    return apiError(
      "STRIPE_LIVE_EVENT_FORBIDDEN",
      "Live Stripe events are not permitted on the Academy test webhook.",
      400,
    );
  }
  if (!parsed) {
    return apiError("STRIPE_WEBHOOK_INVALID", "The Stripe webhook event is invalid.", 400);
  }
  const event = parsed;
  try {
    const shopDatabase = getD1();
    const shopReader =
      typeof shopDatabase.withSession === "function"
        ? shopDatabase.withSession("first-primary")
        : shopDatabase;
    if (event.type.startsWith("customer.subscription.") || event.type.startsWith("invoice.")) {
      const details = event.dataObject.subscription_details as
        { metadata?: JsonObject } | undefined;
      const parent = event.dataObject.parent as
        { subscription_details?: typeof details } | undefined;
      const metadata = event.dataObject.metadata as JsonObject | undefined;
      if (
        metadata?.tngo_plan_id === "tngo_membership" ||
        (parent?.subscription_details ?? details)?.metadata?.tngo_plan_id === "tngo_membership"
      ) {
        const { membershipEventSubscription, applyMembershipEvent } =
          await import("../../../../lib/server/membership-webhook");
        const id = membershipEventSubscription(event);
        if (id) {
          await applyMembershipEvent(shopReader, event, id, await sha256Hex(rawBody));
          return Response.json({ received: true }, { headers: { "cache-control": "no-store" } });
        }
      }
    }
    const shopMetadata = event.dataObject.metadata;
    const shopOrderId =
      shopMetadata && typeof shopMetadata === "object"
        ? (shopMetadata as Record<string, unknown>).shop_order_id
        : null;
    const shopReversal = event.type.startsWith("refund.") || event.type.startsWith("charge.");
    const shopBound =
      typeof shopOrderId === "string" ||
      (shopReversal &&
        (await shopReader
          .prepare(
            "SELECT id FROM shop_orders WHERE stripe_charge_id=? OR stripe_intent_id=? LIMIT 1",
          )
          .bind(
            typeof event.dataObject.charge === "string"
              ? event.dataObject.charge
              : event.type === "charge.refunded"
                ? event.objectId
                : "",
            typeof event.dataObject.payment_intent === "string"
              ? event.dataObject.payment_intent
              : "",
          )
          .first()));
    if (shopBound) {
      const { fulfilShopPaymentEvent } = await import("../../../../lib/server/shop-stripe");
      const shop = await fulfilShopPaymentEvent(event, await sha256Hex(rawBody), shopReader);
      if (shop) return Response.json(shop, { headers: { "cache-control": "no-store" } });
    }
    const billingMetadata = event.dataObject.metadata as Record<string, unknown> | undefined;
    if (
      ["transfer.created", "transfer.reversed", "transfer.updated"].includes(event.type) &&
      typeof billingMetadata?.billing_settlement_id === "string"
    ) {
      const transfer = await applyBillingTransfer(getD1(), event.dataObject);
      if (transfer) return Response.json(transfer, { headers: { "cache-control": "no-store" } });
    }
    const billingReference = typeof billingMetadata?.billing_order_id === "string";
    const billingReversal =
      ["charge.refunded", "charge.dispute.created"].includes(event.type) &&
      typeof event.dataObject.payment_intent === "string" &&
      (await getD1()
        .prepare("SELECT id FROM billing_orders WHERE stripe_payment_intent_id=?")
        .bind(event.dataObject.payment_intent)
        .first());
    const billing =
      billingReference || billingReversal
        ? await applyBillingEvent(getD1(), event, await sha256Hex(rawBody))
        : null;
    if (billing) {
      const held = await getD1()
        .prepare(
          "SELECT id FROM billing_settlements WHERE status='held' AND stripe_transfer_id IS NOT NULL",
        )
        .all<{ id: string }>();
      for (const row of held.results) await reverseBillingSettlement(getD1(), row.id);
      return Response.json(billing, { headers: { "cache-control": "no-store" } });
    }
    const d1 = await fulfilD1PaymentEvent(event, await sha256Hex(rawBody));
    if (d1) return Response.json(d1, { headers: { "cache-control": "no-store" } });
  } catch {
    return transientResponse();
  }

  let payloadSha256: string;
  let db: D1Database;
  try {
    payloadSha256 = await sha256Hex(rawBody);
    db = getD1();
  } catch {
    return transientResponse();
  }

  try {
    // Reuse the existing verified webhook endpoint and secret. Subscription
    // evidence is isolated from Academy course payment/access mutations.
    if (
      creatorLifecycleEventTypes.has(event.type) ||
      (checkoutEventTypes.has(event.type) && event.dataObject.mode === "subscription")
    ) {
      const creator = await processCreatorSubscriptionWebhook(db, event, payloadSha256);
      if (creator)
        return Response.json(creator, { headers: { "cache-control": "private, no-store" } });
    }
    const existing = await loadPaymentEvent(db, event.id);
    const replay = existingEventResponse(existing, payloadSha256, event.id);
    if (replay) return replay;

    let decision: WebhookDecision;
    if (checkoutEventTypes.has(event.type)) {
      decision = await handleCheckoutEvent(db, event, payloadSha256);
    } else if (refundEventTypes.has(event.type)) {
      decision = await handleRefundEvent(db, event, payloadSha256);
    } else if (disputeEventTypes.has(event.type)) {
      decision = await handleDisputeEvent(db, event, payloadSha256);
    } else {
      decision = await recordIgnoredEvent(
        db,
        event,
        payloadSha256,
        event.objectId,
        null,
        "event_type_unhandled",
      );
    }

    return Response.json(
      {
        accepted: true,
        eventId: event.id,
        status: decision.status,
        outcome: decision.outcomeCode,
        orderId: decision.orderId,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (reason) {
    if (reason instanceof WebhookRequestError) {
      return apiError(reason.code, reason.message, reason.status);
    }
    if (reason instanceof StripeAcademyError) {
      return apiError(reason.code, reason.message, Math.max(500, reason.status));
    }

    try {
      const raced = await loadPaymentEvent(db, event.id);
      const replay = existingEventResponse(raced, payloadSha256, event.id);
      if (replay) return replay;
    } catch {
      // The common transient response below also covers a failed replay lookup.
    }

    console.error("Stripe Academy webhook processing failed", {
      eventId: event.id,
      eventType: event.type,
      errorType:
        reason instanceof WebhookTransientError
          ? reason.name
          : reason instanceof Error
            ? reason.name
            : "unknown",
    });
    return transientResponse();
  }
}

async function readCappedRawBody(request: Request, maximumBytes: number) {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const normalized = contentLength.trim();
    if (!/^\d+$/.test(normalized)) {
      throw new WebhookRequestError(
        "STRIPE_WEBHOOK_LENGTH_INVALID",
        "The Stripe webhook content length is invalid.",
        400,
      );
    }
    if (BigInt(normalized) > BigInt(maximumBytes)) {
      throw new WebhookRequestError(
        "STRIPE_WEBHOOK_TOO_LARGE",
        "The Stripe webhook body is too large.",
        413,
      );
    }
  }

  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        await reader.cancel();
        throw new WebhookRequestError(
          "STRIPE_WEBHOOK_TOO_LARGE",
          "The Stripe webhook body is too large.",
          413,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new WebhookRequestError(
      "STRIPE_WEBHOOK_ENCODING_INVALID",
      "The Stripe webhook body must be valid UTF-8.",
      400,
    );
  }
}

function parseStripeEvent(value: unknown): StripeWebhookEvent | "live" | null {
  if (!isObject(value) || value.object !== "event") return null;
  if (value.livemode === true) return "live";
  if (value.livemode !== false) return null;
  if (
    typeof value.id !== "string" ||
    !/^evt_[A-Za-z0-9]+$/.test(value.id) ||
    typeof value.type !== "string" ||
    value.type.length < 1 ||
    value.type.length > 200 ||
    !/^[a-z0-9_.]+$/.test(value.type) ||
    !Number.isSafeInteger(value.created) ||
    Number(value.created) < 0 ||
    !isObject(value.data) ||
    !isObject(value.data.object)
  ) {
    return null;
  }

  const dataObject = value.data.object;
  const objectId = stripeId(dataObject.id) ?? value.id;
  return {
    id: value.id,
    type: value.type,
    livemode: false,
    created: Number(value.created),
    dataObject,
    objectId,
  };
}

async function handleCheckoutEvent(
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

async function handleRefundEvent(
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
    } catch {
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

async function handleDisputeEvent(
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

async function recordIgnoredEvent(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
  objectId: string,
  checkoutOrderId: string | null,
  outcomeCode: string,
): Promise<WebhookDecision> {
  const now = new Date().toISOString();
  await runExactBatch(
    db,
    [
      insertReceivedEvent(
        db,
        event,
        payloadSha256,
        normalizedObjectId(objectId, event.id),
        checkoutOrderId,
        now,
      ),
      db
        .prepare(
          `
        UPDATE academy_payment_events
        SET status = 'ignored', outcome_code = ?, processed_at = ?,
            version = version + 1
        WHERE event_id = ? AND payload_sha256 = ? AND status = 'received'
          AND version = 1
      `,
        )
        .bind(outcomeCode, now, event.id, payloadSha256),
    ],
    [1, 1],
  );
  return { status: "ignored", outcomeCode, orderId: checkoutOrderId };
}

function insertReceivedEvent(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
  objectId: string,
  checkoutOrderId: string | null,
  receivedAt: string,
) {
  return db
    .prepare(
      `
    INSERT INTO academy_payment_events
      (event_id, organization_id, checkout_order_id, provider, mode,
       event_type, object_id, payload_sha256, livemode, status, outcome_code,
       received_at, processed_at, version)
    VALUES (?, ?, ?, 'stripe', 'test', ?, ?, ?, 0, 'received', NULL, ?, NULL, 1)
  `,
    )
    .bind(
      event.id,
      ORGANIZATION_ID,
      checkoutOrderId,
      event.type,
      normalizedObjectId(objectId, event.id),
      payloadSha256,
      receivedAt,
    );
}

async function runExactBatch(
  db: D1Database,
  statements: D1PreparedStatement[],
  expectedChanges: number[],
) {
  const results = await db.batch(statements);
  if (
    results.length !== expectedChanges.length ||
    results.some(
      (result, index) =>
        !result.success || Number(result.meta.changes ?? -1) !== expectedChanges[index],
    )
  ) {
    throw new WebhookTransientError("The Stripe event batch was not applied exactly once.");
  }
}

async function loadPaymentEvent(db: D1Database, eventId: string) {
  return db
    .prepare(
      `
    SELECT payload_sha256 AS payloadSha256, status,
           outcome_code AS outcomeCode
    FROM academy_payment_events
    WHERE event_id = ?
    LIMIT 1
  `,
    )
    .bind(eventId)
    .first<PaymentEventRow>();
}

function existingEventResponse(
  existing: PaymentEventRow | null,
  payloadSha256: string,
  eventId: string,
) {
  if (!existing) return null;
  if (existing.payloadSha256 !== payloadSha256) {
    return apiError(
      "STRIPE_EVENT_PAYLOAD_CONFLICT",
      "That Stripe event ID was already received with different content.",
      409,
    );
  }
  if (existing.status === "received") return transientResponse();
  return Response.json(
    {
      accepted: true,
      replayed: true,
      eventId,
      status: existing.status,
      outcome: existing.outcomeCode,
    },
    { headers: { "cache-control": "no-store" } },
  );
}

async function loadOrderById(db: D1Database, orderId: string) {
  return db
    .prepare(
      `${orderSelect()}
    WHERE orders.id = ? AND orders.organization_id = ?
      AND orders.provider = 'stripe' AND orders.mode = 'test'
    LIMIT 1
  `,
    )
    .bind(orderId, ORGANIZATION_ID)
    .first<CheckoutOrder>();
}

async function loadOrderByPaymentIntent(db: D1Database, paymentIntentId: string) {
  return db
    .prepare(
      `${orderSelect()}
    WHERE orders.stripe_payment_intent_id = ?
      AND orders.organization_id = ? AND orders.provider = 'stripe'
      AND orders.mode = 'test'
    LIMIT 1
  `,
    )
    .bind(paymentIntentId, ORGANIZATION_ID)
    .first<CheckoutOrder>();
}

async function loadPurchaseEntitlement(db: D1Database, order: CheckoutOrder) {
  return db
    .prepare(
      `
    SELECT id, status, version
    FROM academy_entitlements
    WHERE organization_id = ? AND course_id = ? AND account_user_id = ?
      AND user_email = ? AND grant_type = 'purchase'
      AND source_reference = ?
    LIMIT 1
  `,
    )
    .bind(
      ORGANIZATION_ID,
      order.courseId,
      order.accountUserId,
      order.userEmail,
      `academy_checkout:${order.id}`,
    )
    .first<VersionedEntitlementRow>();
}

function orderSelect() {
  return `
    SELECT orders.id, orders.organization_id AS organizationId,
           orders.course_id AS courseId,
           orders.account_user_id AS accountUserId,
           orders.user_email AS userEmail, orders.provider, orders.mode,
           orders.stripe_checkout_session_id AS stripeCheckoutSessionId,
           orders.stripe_payment_intent_id AS stripePaymentIntentId,
           orders.stripe_charge_id AS stripeChargeId,
           orders.price_minor AS priceMinor, orders.currency, orders.status,
           orders.version
    FROM academy_checkout_orders orders
  `;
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

function expandableId(value: unknown) {
  if (typeof value === "string") return stripeId(value);
  return isObject(value) ? stripeId(value.id) : null;
}

function opaqueReference(value: unknown) {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value)) {
    return null;
  }
  return value;
}

function stripeId(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > 255 ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value)
  ) {
    return null;
  }
  return value;
}

function normalizedObjectId(value: string, fallback: string) {
  return stripeId(value) ?? fallback;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function liveObjectError() {
  return new WebhookRequestError(
    "STRIPE_LIVE_OBJECT_FORBIDDEN",
    "Live Stripe objects are not permitted on the Academy test webhook.",
    400,
  );
}

function transientResponse() {
  return Response.json(
    {
      error: "STRIPE_WEBHOOK_RETRY",
      message: "The Stripe event could not be committed safely; retrying is safe.",
    },
    {
      status: 503,
      headers: { "cache-control": "no-store", "retry-after": "30" },
    },
  );
}

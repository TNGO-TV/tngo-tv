import { apiError } from "../request";
import {
  type JsonObject,
  type StripeWebhookEvent,
  type PaymentEventRow,
  type CheckoutOrder,
  type VersionedEntitlementRow,
  type WebhookDecision,
} from "./types";
import { wroteRows } from "../d1-changes";

export const ORGANIZATION_ID = "org_tngo";

export const STRIPE_ACTOR = "stripe:test";

export class WebhookRequestError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "WebhookRequestError";
    this.code = code;
    this.status = status;
  }
}

export class WebhookTransientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebhookTransientError";
  }
}

export async function recordIgnoredEvent(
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

export function insertReceivedEvent(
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

export async function runExactBatch(
  db: D1Database,
  statements: D1PreparedStatement[],
  expectedChanges: number[],
) {
  const results = await db.batch(statements);
  if (
    results.length !== expectedChanges.length ||
    results.some(
      (result, index) =>
        !result.success ||
        // D1 adds trigger-written rows to meta.changes: 0 stays exact, anything else is a floor.
        (expectedChanges[index] === 0
          ? Number(result.meta.changes ?? -1) !== 0
          : !wroteRows(result, expectedChanges[index])),
    )
  ) {
    throw new WebhookTransientError("The Stripe event batch was not applied exactly once.");
  }
}

export async function loadPaymentEvent(db: D1Database, eventId: string) {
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

export function existingEventResponse(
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

export async function loadOrderById(db: D1Database, orderId: string) {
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

export async function loadOrderByPaymentIntent(db: D1Database, paymentIntentId: string) {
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

export async function loadPurchaseEntitlement(db: D1Database, order: CheckoutOrder) {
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

export function expandableId(value: unknown) {
  if (typeof value === "string") return stripeId(value);
  return isObject(value) ? stripeId(value.id) : null;
}

export function opaqueReference(value: unknown) {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value)) {
    return null;
  }
  return value;
}

export function stripeId(value: unknown) {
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

export function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function liveObjectError() {
  return new WebhookRequestError(
    "STRIPE_LIVE_OBJECT_FORBIDDEN",
    "Live Stripe objects are not permitted on the Academy test webhook.",
    400,
  );
}

export function transientResponse() {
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

import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import {
  logStripeFailure,
  requireStripeTestApiKey,
  accountSiteOrigin,
  retrieveStripeTestObject,
} from "./stripe-academy";
import { academyFailure, rawCourse, d1CourseAccess } from "./academy-d1";
import { sha256Hex } from "./crypto";
type Checkout = {
  id: string;
  course_id: string;
  account_user_id: string;
  amount_minor: number;
  stripe_session_id: string | null;
  stripe_intent_id: string | null;
  status: string;
};
type Session = {
  id: string;
  object: string;
  livemode: boolean;
  status: string;
  payment_status: string;
  amount_total: number;
  currency: string;
  client_secret: string;
  payment_intent: string | { id: string };
  metadata: Record<string, string>;
};
async function sessionRequest(
  path: string,
  body?: URLSearchParams,
  key?: string,
): Promise<Session> {
  const secret = requireStripeTestApiKey();
  const response = await fetch(`https://api.stripe.com/v1/checkout/sessions${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${secret}`,
      "Stripe-Version": "2026-03-25.dahlia",
      ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      ...(key ? { "idempotency-key": key } : {}),
    },
    body,
    signal: AbortSignal.timeout(15000),
  });
  try {
    if (!response.ok) return academyFailure("Payment unavailable.", 503);
    const s = (await response.json()) as Session;
    if (s.object !== "checkout.session" || s.livemode !== false)
      return academyFailure("Payment unavailable.", 409);
    return s;
  } catch (error) {
    if ((error as { status?: number })?.status !== 409) logStripeFailure(response, error);
    throw error;
  }
}
export async function createD1Checkout(input: {
  courseId: string;
  email: string;
  accountUserId: string;
  requestKey: string;
}) {
  const publishableKey = env.STRIPE_TEST_PUBLISHABLE_KEY?.trim();
  if (!publishableKey?.startsWith("pk_test_") || env.STRIPE_TEST_CHECKOUT_ENABLED !== "true")
    return academyFailure("Checkout unavailable.", 503);
  if (!/^[A-Za-z0-9-]{16,100}$/.test(input.requestKey))
    return academyFailure("Invalid checkout.", 400);
  const c = await rawCourse(input.courseId);
  if (!c || c.price_minor <= 0 || (await d1CourseAccess(c.id, input.accountUserId)))
    return academyFailure("Course checkout unavailable.", 409);
  const db = getD1(),
    id = `checkout_${await sha256Hex(`${input.accountUserId}:${c.id}:${input.requestKey}`)}`;
  await db
    .prepare(
      "INSERT OR IGNORE INTO academy_d1_checkouts(id,course_id,account_user_id,request_key,amount_minor) VALUES(?,?,?,?,?)",
    )
    .bind(id, c.id, input.accountUserId, input.requestKey, c.price_minor)
    .run();
  const order = await db
    .prepare("SELECT * FROM academy_d1_checkouts WHERE id=?")
    .bind(id)
    .first<Checkout>();
  if (
    !order ||
    order.amount_minor !== c.price_minor ||
    !["creating", "open"].includes(order.status)
  )
    return academyFailure("Restart checkout.", 409);
  const body = new URLSearchParams({
    mode: "payment",
    ui_mode: "elements",
    return_url: `${accountSiteOrigin()}/academy/purchase/${encodeURIComponent(c.id)}?session_id={CHECKOUT_SESSION_ID}`,
    client_reference_id: id,
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(order.amount_minor),
    "line_items[0][price_data][product_data][name]": c.title.slice(0, 200),
    "line_items[0][quantity]": "1",
    "payment_method_types[0]": "card",
    "adaptive_pricing[enabled]": "false",
    "metadata[tngo_flow]": "academy_d1",
    "metadata[checkout_id]": id,
    "metadata[course_id]": c.id,
    "metadata[account_user_id]": input.accountUserId,
    "payment_intent_data[metadata][tngo_flow]": "academy_d1",
    "payment_intent_data[metadata][checkout_id]": id,
    "payment_intent_data[metadata][course_id]": c.id,
    "payment_intent_data[metadata][account_user_id]": input.accountUserId,
  });
  if (input.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email))
    body.set("customer_email", input.email);
  const s = order.stripe_session_id
    ? await sessionRequest(`/${encodeURIComponent(order.stripe_session_id)}`)
    : await sessionRequest("", body, id);
  if (
    !s.client_secret ||
    s.amount_total !== order.amount_minor ||
    s.currency !== "usd" ||
    s.metadata.checkout_id !== id
  )
    return academyFailure("Payment unavailable.", 409);
  await db
    .prepare(
      "UPDATE academy_d1_checkouts SET stripe_session_id=?,status='open' WHERE id=? AND status IN ('creating','open') AND (stripe_session_id IS NULL OR stripe_session_id=?)",
    )
    .bind(s.id, id, s.id)
    .run();
  return {
    publishableKey,
    email: input.email,
    clientSecret: s.client_secret,
    sessionId: s.id,
    adaptivePricingAllowed: false,
    order: {
      id,
      name: c.title,
      amount: order.amount_minor,
      subtotal: order.amount_minor,
      tax: 0,
      currency: "USD",
    },
  };
}
export async function confirmD1Checkout(sessionOrIntent: string, userId: string) {
  const db = getD1();
  const order = await db
    .prepare(
      "SELECT * FROM academy_d1_checkouts WHERE account_user_id=? AND (stripe_session_id=? OR stripe_intent_id=?)",
    )
    .bind(userId, sessionOrIntent, sessionOrIntent)
    .first<Checkout>();
  if (!order || !order.stripe_session_id) return academyFailure("Payment not found.", 404);
  // Browser confirmation only reads entitlement created by the verified webhook.
  const access = await d1CourseAccess(order.course_id, userId),
    c = await rawCourse(order.course_id);
  if (order.status !== "paid" || !access || !c)
    return academyFailure("Payment processing. Check again shortly.", 409);
  return {
    order: {
      id: order.id,
      name: c.title,
      amount: order.amount_minor,
      subtotal: order.amount_minor,
      tax: 0,
      currency: "USD",
    },
    course: { id: c.id, title: c.title, slug: c.slug },
    enrolled: true,
  };
}
export async function fulfilD1PaymentEvent(
  event: { id: string; type: string; objectId: string; dataObject: Record<string, unknown> },
  payloadHash: string,
) {
  const db = getD1();
  if (
    [
      "charge.refunded",
      "refund.created",
      "refund.updated",
      "charge.dispute.created",
      "charge.dispute.closed",
    ].includes(event.type)
  ) {
    const ref = event.dataObject.payment_intent;
    const intent =
      typeof ref === "string"
        ? ref
        : ref && typeof ref === "object" && "id" in ref
          ? String(ref.id)
          : "";
    if (!/^pi_[A-Za-z0-9]+$/.test(intent)) return null;
    const order = await db
      .prepare("SELECT * FROM academy_d1_checkouts WHERE stripe_intent_id=?")
      .bind(intent)
      .first<Checkout>();
    if (!order) return null;
    const pi = await retrieveStripeTestObject<{
      object: string;
      livemode: boolean;
      latest_charge: { paid: boolean; amount_refunded: number; disputed: boolean } | null;
    }>(`/v1/payment_intents/${encodeURIComponent(intent)}?expand%5B%5D=latest_charge`);
    if (pi.object !== "payment_intent" || pi.livemode !== false || !pi.latest_charge)
      return academyFailure("Payment evidence invalid.", 409);
    const status = pi.latest_charge.disputed
      ? "disputed"
      : pi.latest_charge.amount_refunded > 0
        ? "refunded"
        : null;
    if (status)
      await db.batch([
        db.prepare("UPDATE academy_d1_checkouts SET status=? WHERE id=?").bind(status, order.id),
        db
          .prepare(
            "UPDATE enrolments SET status='revoked',completed_at=NULL WHERE stripe_session_id=? AND source='stripe'",
          )
          .bind(order.stripe_session_id),
      ]);
    return { received: true };
  }
  const metadata = event.dataObject.metadata as Record<string, string> | undefined;
  if (metadata?.tngo_flow !== "academy_d1") return null;
  if (
    ![
      "checkout.session.completed",
      "checkout.session.async_payment_succeeded",
      "payment_intent.succeeded",
    ].includes(event.type)
  )
    return { received: true, ignored: true };
  const order = await db
    .prepare("SELECT * FROM academy_d1_checkouts WHERE id=?")
    .bind(metadata.checkout_id)
    .first<Checkout>();
  if (
    !order ||
    !order.stripe_session_id ||
    metadata.account_user_id !== order.account_user_id ||
    metadata.course_id !== order.course_id
  )
    return academyFailure("Payment binding invalid.", 409);
  const prior = await db
    .prepare("SELECT payload_sha256 FROM academy_d1_payment_events WHERE id=?")
    .bind(event.id)
    .first<{ payload_sha256: string }>();
  if (prior) {
    if (prior.payload_sha256 !== payloadHash) return academyFailure("Payment event conflict.", 409);
    return { received: true, replayed: true };
  }
  const session = await sessionRequest(`/${encodeURIComponent(order.stripe_session_id)}`);
  const intentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id;
  if (
    !intentId ||
    !/^pi_[A-Za-z0-9]+$/.test(intentId) ||
    session.status !== "complete" ||
    session.payment_status !== "paid" ||
    session.amount_total !== order.amount_minor ||
    session.currency !== "usd" ||
    session.metadata.checkout_id !== order.id ||
    session.metadata.account_user_id !== order.account_user_id ||
    session.metadata.course_id !== order.course_id ||
    (event.type === "payment_intent.succeeded" && event.objectId !== intentId)
  )
    return academyFailure("Payment evidence invalid.", 409);
  const pi = await retrieveStripeTestObject<{
    object: string;
    livemode: boolean;
    status: string;
    amount: number;
    amount_received: number;
    currency: string;
    latest_charge: {
      paid: boolean;
      refunded: boolean;
      amount_refunded: number;
      disputed: boolean;
    } | null;
  }>(`/v1/payment_intents/${encodeURIComponent(intentId)}?expand%5B%5D=latest_charge`);
  if (
    pi.object !== "payment_intent" ||
    pi.livemode !== false ||
    pi.status !== "succeeded" ||
    pi.amount !== order.amount_minor ||
    pi.amount_received !== order.amount_minor ||
    pi.currency !== "usd" ||
    !pi.latest_charge?.paid ||
    pi.latest_charge.refunded ||
    pi.latest_charge.amount_refunded > 0 ||
    pi.latest_charge.disputed
  )
    return academyFailure("Payment evidence invalid.", 409);
  if (!["creating", "open", "paid"].includes(order.status))
    return academyFailure("Payment closed.", 409);
  await db.batch([
    db
      .prepare(
        "UPDATE academy_d1_checkouts SET status='paid',stripe_intent_id=?,paid_at=COALESCE(paid_at,CURRENT_TIMESTAMP) WHERE id=? AND status IN ('creating','open','paid')",
      )
      .bind(intentId, order.id),
    db
      .prepare(
        "INSERT OR IGNORE INTO enrolments(id,course_id,account_user_id,source,stripe_session_id) SELECT ?,course_id,account_user_id,'stripe',stripe_session_id FROM academy_d1_checkouts WHERE id=? AND status='paid'",
      )
      .bind(`enrol_${crypto.randomUUID()}`, order.id),
    db
      .prepare(
        "INSERT OR IGNORE INTO academy_d1_payment_events(id,payload_sha256,checkout_id) VALUES(?,?,?)",
      )
      .bind(event.id, payloadHash, order.id),
  ]);
  return { received: true };
}

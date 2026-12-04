import { getD1 } from "../../db";
import {
  logStripeFailure,
  requireStripeTestApiKey,
  retrieveStripeTestObject,
  stripeTestConfigurationStatus,
} from "./stripe-academy";
import {
  ShopError,
  prepareShopOrder,
  shopKey,
  shopInteger,
  type ShopOrder,
  type ShopLine,
  type ShopDatabase,
} from "./shop";

type ProviderObject = Record<string, unknown>;
type ShopEvent = {
  id: string;
  type: string;
  livemode: false;
  created: number;
  dataObject: ProviderObject;
};
const metadata = (object: ProviderObject) =>
  object.metadata && typeof object.metadata === "object"
    ? (object.metadata as Record<string, unknown>)
    : {};
const providerId = (value: unknown, prefix: string) =>
  typeof value === "string" && new RegExp(`^${prefix}_[A-Za-z0-9_]{1,200}$`).test(value)
    ? value
    : null;
function testObject(value: ProviderObject) {
  if (value.livemode !== false) throw new ShopError("SHOP_PAYMENT_INVALID", 409);
  return value;
}
async function stripePost(
  path: string,
  body: URLSearchParams,
  key: string,
): Promise<ProviderObject> {
  if (!stripeTestConfigurationStatus().checkoutConfigured)
    throw new ShopError("SHOP_CHECKOUT_UNAVAILABLE", 503);
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${requireStripeTestApiKey()}`,
      "content-type": "application/x-www-form-urlencoded",
      "idempotency-key": key,
    },
    body,
    signal: AbortSignal.timeout(15000),
  });
  try {
    if (!response.ok) throw new ShopError("SHOP_PROVIDER_UNAVAILABLE", 503);
    const result = (await response.json()) as ProviderObject;
    if (result.livemode === true || (path === "checkout/sessions" && result.livemode !== false))
      throw new ShopError("SHOP_PAYMENT_INVALID", 409);
    return result;
  } catch (error) {
    if ((error as { status?: number })?.status !== 409) logStripeFailure(response, error);
    throw error;
  }
}
export async function startShopCheckout(
  account: string,
  email: string,
  key: string,
  db: ShopDatabase = getD1(),
) {
  if (!stripeTestConfigurationStatus().checkoutConfigured)
    throw new ShopError("SHOP_CHECKOUT_UNAVAILABLE", 503);
  const order = await prepareShopOrder(account, key, db);
  if (!["creating", "open"].includes(order.status))
    return { orderId: order.id, url: `https://tngo.tv/shop/orders/${order.id}` };
  const { results } = await db
    .prepare(
      "SELECT title,price_minor,quantity FROM shop_order_items WHERE order_id=? ORDER BY product_id",
    )
    .bind(order.id)
    .all<ShopLine>();
  const body = new URLSearchParams({
    mode: "payment",
    customer_email: email,
    client_reference_id: order.id,
    success_url: `https://tngo.tv/shop/orders/${order.id}`,
    cancel_url: "https://tngo.tv/shop/cart",
    "metadata[shop_order_id]": order.id,
    "metadata[shop_account_user_id]": account,
    "payment_intent_data[metadata][shop_order_id]": order.id,
    "payment_intent_data[metadata][shop_account_user_id]": account,
    "payment_method_types[0]": "card",
    billing_address_collection: "required",
    "phone_number_collection[enabled]": "true",
  });
  // Physical merchandise requires a shipping address. No shipping charge is invented.
  ["US", "ZA", "GB", "CA", "AU", "NZ", "DE", "FR"].forEach((country, index) =>
    body.set(`shipping_address_collection[allowed_countries][${index}]`, country),
  );
  (results ?? []).forEach((line, index) => {
    body.set(`line_items[${index}][price_data][currency]`, "usd");
    body.set(`line_items[${index}][price_data][unit_amount]`, String(line.price_minor));
    body.set(`line_items[${index}][price_data][product_data][name]`, line.title);
    body.set(`line_items[${index}][quantity]`, String(line.quantity));
  });
  const session = order.stripe_session_id
    ? testObject(
        await retrieveStripeTestObject<ProviderObject>(
          `/v1/checkout/sessions/${encodeURIComponent(order.stripe_session_id)}`,
        ),
      )
    : await stripePost("checkout/sessions", body, `tngo-shop:${order.id}`);
  const sessionId = providerId(session.id, "cs_test");
  if (
    !sessionId ||
    (order.stripe_session_id !== null && sessionId !== order.stripe_session_id) ||
    session.client_reference_id !== order.id ||
    metadata(session).shop_order_id !== order.id ||
    metadata(session).shop_account_user_id !== account ||
    session.amount_total !== order.amount_minor ||
    session.currency !== "usd"
  )
    throw new ShopError("SHOP_PAYMENT_INVALID", 409);
  if (session.status !== "open" || typeof session.url !== "string")
    return { orderId: order.id, url: `https://tngo.tv/shop/orders/${order.id}` };
  const url = new URL(session.url);
  if (url.origin !== "https://checkout.stripe.com" || url.username || url.password)
    throw new ShopError("SHOP_PAYMENT_INVALID", 409);
  await db
    .prepare(
      "UPDATE shop_orders SET stripe_session_id=?,status='open',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('creating','open') AND (stripe_session_id IS NULL OR stripe_session_id=?)",
    )
    .bind(sessionId, order.id, sessionId)
    .run();
  return { orderId: order.id, url: url.toString() };
}
/** Called ONLY inside the existing raw-body, signed, test-only webhook gate. */
export async function fulfilShopPaymentEvent(
  event: ShopEvent,
  payloadHash: string,
  db: ShopDatabase = getD1(),
) {
  const checkout = event.type.startsWith("checkout.session.");
  const supported = [
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "checkout.session.expired",
    "charge.refunded",
    "refund.created",
    "refund.updated",
    "refund.failed",
    "charge.dispute.created",
    "charge.dispute.closed",
    "charge.dispute.updated",
  ];
  if (!supported.includes(event.type)) return null;
  const object = event.dataObject;
  let order: ShopOrder | null = null,
    session: ProviderObject | null = null,
    charge: ProviderObject | null = null,
    intent: ProviderObject | null = null;
  if (checkout) {
    const orderId = metadata(object).shop_order_id;
    if (typeof orderId !== "string") return null;
    order = await db
      .prepare("SELECT * FROM shop_orders WHERE id=?")
      .bind(orderId)
      .first<ShopOrder>();
    if (!order) throw new ShopError("SHOP_PAYMENT_INVALID", 409);
    const sid = providerId(object.id, "cs_test");
    if (!sid) throw new ShopError("SHOP_PAYMENT_INVALID", 409);
    session = testObject(
      await retrieveStripeTestObject<ProviderObject>(`/v1/checkout/sessions/${sid}`),
    );
    if (
      session.id !== sid ||
      session.client_reference_id !== order.id ||
      metadata(session).shop_order_id !== order.id ||
      metadata(session).shop_account_user_id !== order.account_user_id ||
      session.amount_total !== order.amount_minor ||
      session.currency !== "usd" ||
      (order.stripe_session_id && order.stripe_session_id !== sid)
    )
      throw new ShopError("SHOP_PAYMENT_INVALID", 409);
    const pi = providerId(session.payment_intent, "pi");
    if (pi)
      intent = testObject(
        await retrieveStripeTestObject<ProviderObject>(
          `/v1/payment_intents/${pi}?expand[]=latest_charge`,
        ),
      );
  } else {
    let chargeId = providerId(object.charge, "ch");
    if (event.type === "charge.refunded") chargeId = providerId(object.id, "ch");
    if (!chargeId) return null;
    charge = testObject(await retrieveStripeTestObject<ProviderObject>(`/v1/charges/${chargeId}`));
    if (charge.id !== chargeId) throw new ShopError("SHOP_PAYMENT_INVALID", 409);
    const pi = providerId(charge.payment_intent, "pi");
    if (!pi) return null;
    intent = testObject(
      await retrieveStripeTestObject<ProviderObject>(`/v1/payment_intents/${pi}`),
    );
    const orderId = metadata(intent).shop_order_id;
    if (typeof orderId !== "string") return null;
    order = await db
      .prepare("SELECT * FROM shop_orders WHERE id=?")
      .bind(orderId)
      .first<ShopOrder>();
    if (!order) throw new ShopError("SHOP_PAYMENT_INVALID", 409);
  }
  if (!order) return null;
  const previous = await db
    .prepare("SELECT payload_sha256 FROM shop_webhook_events WHERE id=?")
    .bind(event.id)
    .first<{ payload_sha256: string }>();
  if (previous) {
    if (previous.payload_sha256 !== payloadHash) throw new ShopError("SHOP_EVENT_CONFLICT", 409);
    return { accepted: true, replayed: true };
  }
  const commands: D1PreparedStatement[] = [];
  let paid = false,
    refunded = 0,
    disputed = 0;
  if (intent) {
    if (
      metadata(intent).shop_order_id !== order.id ||
      metadata(intent).shop_account_user_id !== order.account_user_id ||
      intent.amount !== order.amount_minor ||
      intent.currency !== "usd" ||
      !providerId(intent.id, "pi") ||
      (order.stripe_intent_id && order.stripe_intent_id !== intent.id)
    )
      throw new ShopError("SHOP_PAYMENT_INVALID", 409);
    if (!charge && intent.latest_charge && typeof intent.latest_charge === "object")
      charge = testObject(intent.latest_charge as ProviderObject);
    if (!charge && typeof intent.latest_charge === "string")
      charge = testObject(
        await retrieveStripeTestObject<ProviderObject>(
          `/v1/charges/${encodeURIComponent(intent.latest_charge)}`,
        ),
      );
    if (charge) {
      if (
        charge.payment_intent !== intent.id ||
        charge.amount !== order.amount_minor ||
        charge.currency !== "usd" ||
        charge.paid !== true ||
        charge.captured !== true ||
        charge.amount_captured !== order.amount_minor ||
        intent.amount_received !== order.amount_minor ||
        !providerId(charge.id, "ch") ||
        (order.stripe_charge_id && order.stripe_charge_id !== charge.id)
      )
        throw new ShopError("SHOP_PAYMENT_INVALID", 409);
      refunded = shopInteger(charge.amount_refunded, 0, order.amount_minor);
      disputed = charge.disputed === true ? 1 : 0;
      if (
        event.type.startsWith("charge.dispute.") &&
        object.status !== "won" &&
        object.status !== "warning_closed"
      )
        disputed = 1;
      paid = intent.status === "succeeded" && (!session || session.payment_status === "paid");
    }
  }
  if (paid && intent && charge) {
    // Monotonic refund/dispute state prevents delayed completed events restoring access.
    commands.push(
      db
        .prepare(
          `UPDATE shop_orders SET stripe_session_id=COALESCE(stripe_session_id,?),stripe_intent_id=?,stripe_charge_id=?,
      refunded_minor=MAX(refunded_minor,?),disputed=MAX(disputed,?),
      status=CASE WHEN MAX(disputed,?)=1 THEN 'disputed' WHEN MAX(refunded_minor,?)=amount_minor THEN 'refunded' WHEN MAX(refunded_minor,?)>0 THEN 'partially_refunded' ELSE 'paid' END,updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND inventory_released=0`,
        )
        .bind(
          session?.id ?? null,
          intent.id,
          charge.id,
          refunded,
          disputed,
          disputed,
          refunded,
          refunded,
          order.id,
        ),
    );
    commands.push(...(await shopRefundEvidence(event, order, intent, charge, refunded, db)));
    if (session) {
      const collected = session.collected_information as ProviderObject | undefined;
      const shipping = collected?.shipping_details ?? session.shipping_details;
      if (shipping && typeof shipping === "object") {
        const source = shipping as ProviderObject,
          address = source.address as ProviderObject | undefined,
          customer = session.customer_details as ProviderObject | undefined;
        const clean = (value: unknown) => (typeof value === "string" ? value.slice(0, 300) : "");
        const delivery = {
          name: clean(source.name),
          address: Object.fromEntries(
            ["line1", "line2", "city", "state", "postal_code", "country"].map((key) => [
              key,
              clean(address?.[key]),
            ]),
          ),
          email: clean(customer?.email),
          phone: clean(customer?.phone),
        };
        commands.push(
          db
            .prepare("UPDATE shop_orders SET shipping_json=? WHERE id=? AND inventory_released=0")
            .bind(JSON.stringify(delivery), order.id),
        );
      }
    }
  } else if (session?.status === "expired" && session.payment_status === "unpaid") {
    commands.push(
      db
        .prepare(
          "UPDATE shop_orders SET status='expired',inventory_released=1,stripe_session_id=COALESCE(stripe_session_id,?),updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('creating','open') AND inventory_released=0",
        )
        .bind(session.id, order.id),
    );
  }
  if (order.inventory_released && paid) throw new ShopError("SHOP_PAYMENT_REQUIRES_REVIEW", 409);
  commands.unshift(
    db
      .prepare(
        "INSERT OR IGNORE INTO shop_webhook_events(id,payload_sha256,order_id,event_type) VALUES(?,?,?,?)",
      )
      .bind(event.id, payloadHash, order.id, event.type),
  );
  await db.batch(commands);
  return { accepted: true };
}
export async function requestShopRefund(
  orderId: string,
  amount: unknown,
  requestId: string,
  actor: string,
  db: ShopDatabase = getD1(),
) {
  shopKey(requestId);
  const order = await db
    .prepare("SELECT * FROM shop_orders WHERE id=?")
    .bind(orderId)
    .first<ShopOrder>();
  if (!order || !["paid", "partially_refunded"].includes(order.status) || !order.stripe_intent_id)
    throw new ShopError("SHOP_REFUND_UNAVAILABLE", 409);
  const minor = shopInteger(amount, 1, order.amount_minor - order.refunded_minor);
  const old = await db
    .prepare("SELECT order_id,amount_minor FROM shop_refund_requests WHERE id=?")
    .bind(requestId)
    .first<{ order_id: string; amount_minor: number }>();
  if (old && (old.order_id !== orderId || old.amount_minor !== minor))
    throw new ShopError("SHOP_REFUND_CONFLICT", 409);
  await db
    .prepare(
      "INSERT OR IGNORE INTO shop_refund_requests(id,order_id,amount_minor,requested_by) VALUES(?,?,?,?)",
    )
    .bind(requestId, order.id, minor, actor)
    .run();
  const body = new URLSearchParams({
    payment_intent: order.stripe_intent_id,
    amount: String(minor),
    "metadata[shop_refund_request_id]": requestId,
  });
  const refund = await stripePost("refunds", body, `tngo-shop-refund:${requestId}`);
  const id = providerId(refund.id, "re");
  if (
    !id ||
    refund.amount !== minor ||
    refund.currency !== "usd" ||
    refund.payment_intent !== order.stripe_intent_id
  )
    throw new ShopError("SHOP_PAYMENT_INVALID", 409);
  // Provider initiation records the request; signed webhooks alone alter orders/credits.
  await db
    .prepare("UPDATE shop_refund_requests SET stripe_refund_id=? WHERE id=?")
    .bind(id, requestId)
    .run();
  return { requested: true };
}

/** Reconcile authoritative refund objects even when Checkout completion arrives last. */
async function shopRefundEvidence(
  event: ShopEvent,
  order: ShopOrder,
  intent: ProviderObject,
  charge: ProviderObject,
  refunded: number,
  db: ShopDatabase,
) {
  const refunds: ProviderObject[] = [],
    commands: D1PreparedStatement[] = [];
  if (event.type.startsWith("refund.")) {
    const id = providerId(event.dataObject.id, "re");
    if (!id) throw new ShopError("SHOP_PAYMENT_INVALID", 409);
    refunds.push(await retrieveStripeTestObject<ProviderObject>(`/v1/refunds/${id}`));
  } else if (refunded > 0) {
    let after = "";
    for (let page = 0; page < 10; page++) {
      const result = await retrieveStripeTestObject<ProviderObject>(
        `/v1/refunds?charge=${encodeURIComponent(String(charge.id))}&limit=100${after ? `&starting_after=${encodeURIComponent(after)}` : ""}`,
      );
      if (!Array.isArray(result.data) || result.data.length > 100)
        throw new ShopError("SHOP_PAYMENT_INVALID", 409);
      refunds.push(...(result.data as ProviderObject[]));
      if (result.has_more !== true) break;
      const last = providerId((result.data.at(-1) as ProviderObject | undefined)?.id, "re");
      if (!last || last === after || page === 9)
        throw new ShopError("SHOP_PAYMENT_REQUIRES_REVIEW", 409);
      after = last;
    }
  }
  for (const refund of refunds) {
    const id = providerId(refund.id, "re");
    if (
      !id ||
      refund.payment_intent !== intent.id ||
      refund.charge !== charge.id ||
      refund.currency !== "usd" ||
      !["pending", "requires_action", "succeeded", "failed", "canceled"].includes(
        String(refund.status),
      )
    )
      throw new ShopError("SHOP_PAYMENT_INVALID", 409);
    const amount = shopInteger(refund.amount, 1, order.amount_minor);
    commands.push(
      db
        .prepare(
          "UPDATE shop_refund_requests SET status=?,stripe_refund_id=? WHERE order_id=? AND amount_minor=? AND (stripe_refund_id=? OR id=?)",
        )
        .bind(
          refund.status,
          id,
          order.id,
          amount,
          id,
          metadata(refund).shop_refund_request_id ?? "",
        ),
    );
    if (refund.status === "succeeded") {
      if (amount > refunded) throw new ShopError("SHOP_PAYMENT_INVALID", 409);
      commands.push(
        db
          .prepare(
            "INSERT OR IGNORE INTO shop_credits(stripe_refund_id,order_id,amount_minor,currency) VALUES(?,?,?,'USD')",
          )
          .bind(id, order.id, amount),
      );
    }
  }
  return commands;
}

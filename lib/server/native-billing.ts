import { readPageCursor, cursorPage } from "../domain/page-cursor";
import { CommerceError, allocateGrossRevenue } from "../domain/commerce-policy";
import { billingStripe, stripePaymentUrl } from "./billing-stripe";
import { retrieveStripeTestObject } from "./stripe-academy";
import { wroteRow } from "./d1-changes";
type DB = D1Database | D1DatabaseSession;
export type BillingOrder = {
  id: string;
  kind: string;
  account_user_id: string;
  beneficiary_account_user_id: string | null;
  slot_id: string | null;
  title: string;
  amount_minor: number;
  currency: string;
  status: string;
  stripe_session_id: string | null;
  stripe_invoice_id: string | null;
  stripe_payment_intent_id: string | null;
  payment_url: string | null;
  created_at: string;
};
const fail = (code: string, status = 400): never => {
  throw new CommerceError(code, status);
};
export const billingText = (v: unknown, max = 200) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max
    ? v.trim()
    : fail("INVALID_INPUT");
export const billingAccount = (v: unknown) =>
  typeof v === "string" &&
  /^(?:clerk:user_[A-Za-z0-9]+|trigger:[A-Za-z0-9._:-]{1,180})$/.test(v) &&
  v.length <= 200
    ? v
    : fail("INVALID_ACCOUNT");
const id = () => `bill_${crypto.randomUUID()}`;
export async function listAvailability(db: DB, cursor?: string | null) {
  const scope = "availability";
  const after = readPageCursor(cursor, scope, () => fail("INVALID_CURSOR"));
  const rows = (
    await db
      .prepare(
        "SELECT id,title,starts_at,ends_at,amount_minor,currency FROM billing_availability WHERE active=1 AND starts_at>? AND NOT EXISTS(SELECT 1 FROM billing_orders WHERE slot_id=billing_availability.id AND status NOT IN('cancelled','refunded','failed','expired')) AND (? IS NULL OR starts_at>? OR (starts_at=? AND id>?)) ORDER BY starts_at,id LIMIT 101",
      )
      .bind(
        new Date().toISOString(),
        after?.[0] ?? null,
        after?.[0] ?? null,
        after?.[0] ?? null,
        after?.[1] ?? null,
      )
      .all<{ id: string; starts_at: string }>()
  ).results;
  return cursorPage(rows, 100, scope, (row) => [row.starts_at, row.id]);
}
export async function addAvailability(db: DB, account: string, input: Record<string, unknown>) {
  billingAccount(account);
  const title = billingText(input.title);
  const start = billingText(input.starts),
    end = billingText(input.ends);
  const amount = input.amountMinor;
  if (
    !Number.isSafeInteger(amount) ||
    Number(amount) < 1 ||
    Number(amount) > 100000000 ||
    !Number.isFinite(Date.parse(start)) ||
    Date.parse(start) <= Date.now() ||
    Date.parse(end) <= Date.parse(start) ||
    Date.parse(end) - Date.parse(start) > 86400000
  )
    fail("INVALID_AVAILABILITY");
  const slot = id();
  await db
    .prepare(
      "INSERT INTO billing_availability(id,instructor_account_user_id,title,starts_at,ends_at,amount_minor) VALUES(?,?,?,?,?,?)",
    )
    .bind(slot, account, title, new Date(start).toISOString(), new Date(end).toISOString(), amount)
    .run();
  return { id: slot };
}
export async function reserveBooking(db: DB, account: string, slot: string) {
  billingAccount(account);
  const existing = await db
    .prepare(
      "SELECT id FROM billing_orders WHERE slot_id=? AND account_user_id=? AND status IN('creating','open')",
    )
    .bind(slot, account)
    .first<{ id: string }>();
  if (existing) return existing.id;
  const row = await db
    .prepare("SELECT * FROM billing_availability WHERE id=? AND active=1 AND starts_at>?")
    .bind(slot, new Date().toISOString())
    .first<{
      id: string;
      title: string;
      amount_minor: number;
      instructor_account_user_id: string;
    }>();
  if (!row) fail("AVAILABILITY_UNAVAILABLE", 409);
  const order = id();
  try {
    await db
      .prepare(
        "INSERT INTO billing_orders(id,kind,account_user_id,beneficiary_account_user_id,slot_id,title,amount_minor) VALUES(?,'booking',?,?,?,?,?)",
      )
      .bind(order, account, row!.instructor_account_user_id, row!.id, row!.title, row!.amount_minor)
      .run();
  } catch {
    fail("AVAILABILITY_UNAVAILABLE", 409);
  }
  return order;
}
export async function createAdvertisingInvoice(db: DB, input: Record<string, unknown>) {
  const account = billingAccount(input.account),
    title = billingText(input.title),
    amount = input.amountMinor;
  if (!Number.isSafeInteger(amount) || Number(amount) < 1 || Number(amount) > 100000000)
    fail("INVALID_PRICE");
  const beneficiary = input.beneficiaryAccount ? billingAccount(input.beneficiaryAccount) : null;
  if (
    beneficiary &&
    !(await db
      .prepare(
        "SELECT 1 FROM channel_memberships m JOIN channels c ON c.id=m.channel_id AND c.organization_id=m.organization_id WHERE m.account_user_id=? AND m.status='active' AND m.role IN('brand_admin','brand_editor') AND c.organization_id='org_tngo' AND c.channel_type='creator' LIMIT 1",
      )
      .bind(beneficiary)
      .first())
  )
    fail("CREATOR_REQUIRED", 403);
  const order = id();
  await db
    .prepare(
      "INSERT INTO billing_orders(id,kind,account_user_id,beneficiary_account_user_id,title,amount_minor) VALUES(?,'advertising',?,?,?,?)",
    )
    .bind(order, account, beneficiary, title, amount)
    .run();
  return { id: order };
}
export async function billingOrders(
  db: DB,
  account: string | null,
  cursor?: string | null,
  kind?: "booking" | "advertising",
) {
  if (account) billingAccount(account);
  const scope = `billing:${account ?? "owner"}:${kind ?? "all"}`;
  const after = readPageCursor(cursor, scope, () => fail("INVALID_CURSOR"));
  const rows = (
    await db
      .prepare(
        "SELECT * FROM billing_orders WHERE (? IS NULL OR account_user_id=?) AND (? IS NULL OR kind=?) AND (? IS NULL OR created_at<? OR (created_at=? AND id>?)) ORDER BY created_at DESC,id LIMIT 101",
      )
      .bind(
        account,
        account,
        kind ?? null,
        kind ?? null,
        after?.[0] ?? null,
        after?.[0] ?? null,
        after?.[0] ?? null,
        after?.[1] ?? null,
      )
      .all<BillingOrder>()
  ).results;
  return cursorPage(rows, 100, scope, (row) => [row.created_at, row.id]);
}

async function retainBillingPayment(
  db: DB,
  o: BillingOrder,
  kind: "session" | "invoice",
  providerId: string,
  url: string,
) {
  const column = kind === "session" ? "stripe_session_id" : "stripe_invoice_id";
  const saved = await db
    .prepare(
      `UPDATE billing_orders SET ${column}=?,payment_url=?,status='open',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='creating'`,
    )
    .bind(providerId, url, o.id)
    .run();
  if (wroteRow(saved)) return { url };
  const latest = await db
    .prepare("SELECT * FROM billing_orders WHERE id=?")
    .bind(o.id)
    .first<BillingOrder>();
  if (latest?.status === "open" && latest[column] === providerId) return { url };
  if (latest?.status === "cancelled")
    await billingStripe(
      kind === "session"
        ? "/v1/checkout/sessions/" + providerId + "/expire"
        : "/v1/invoices/" + providerId + "/void",
      {},
      o.id + ":cancel-creation",
    );
  if (latest?.status === "paid") return { status: "paid" };
  return fail("ORDER_NOT_PAYABLE", 409);
}
export async function startBillingPayment(db: DB, orderId: string, account: string, email: string) {
  const row = await db
    .prepare("SELECT * FROM billing_orders WHERE id=? AND account_user_id=?")
    .bind(orderId, billingAccount(account))
    .first<BillingOrder>();
  if (!row) fail("ORDER_NOT_FOUND", 404);
  const o = row!;
  if (o.status === "open" && o.payment_url) return { url: stripePaymentUrl(o.payment_url) };
  if (o.status !== "creating") fail("ORDER_NOT_PAYABLE", 409);
  let result: Record<string, unknown>, url: string;
  if (o.kind === "booking") {
    result = await billingStripe(
      "/v1/checkout/sessions",
      {
        mode: "payment",
        "payment_method_types[0]": "card",
        customer_email: email,
        client_reference_id: o.id,
        "metadata[billing_order_id]": o.id,
        "metadata[billing_account]": account,
        "payment_intent_data[metadata][billing_order_id]": o.id,
        "payment_intent_data[metadata][billing_account]": account,
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(o.amount_minor),
        "line_items[0][price_data][product_data][name]": o.title,
        "line_items[0][quantity]": "1",
        success_url: "https://tngo.tv/account/bookings",
        cancel_url: "https://tngo.tv/account/bookings",
        expires_at: String(
          Math.floor(Date.parse(o.created_at.replace(" ", "T") + "Z") / 1000) + 3600,
        ),
      },
      o.id,
    );
    if (typeof result.id !== "string" || !/^cs_test_/.test(result.id) || result.livemode !== false)
      fail("PAYMENT_UNAVAILABLE", 503);
    url = stripePaymentUrl(result.url);
    return retainBillingPayment(db, o, "session", String(result.id), url);
  } else {
    const customer = await billingStripe(
      "/v1/customers",
      { email, "metadata[billing_account]": account },
      o.id + ":customer",
    );
    if (typeof customer.id !== "string" || !customer.id.startsWith("cus_"))
      fail("PAYMENT_UNAVAILABLE", 503);
    result = await billingStripe(
      "/v1/invoices",
      {
        customer: String(customer.id),
        collection_method: "send_invoice",
        days_until_due: "30",
        auto_advance: "false",
        "metadata[billing_order_id]": o.id,
        "metadata[billing_account]": account,
      },
      o.id + ":invoice",
    );
    if (typeof result.id !== "string" || !result.id.startsWith("in_") || result.livemode !== false)
      fail("PAYMENT_UNAVAILABLE", 503);
    await billingStripe(
      "/v1/invoiceitems",
      {
        customer: String(customer.id),
        invoice: String(result.id),
        amount: String(o.amount_minor),
        currency: "usd",
        description: o.title,
      },
      o.id + ":item",
    );
    const invoice = await billingStripe(
      "/v1/invoices/" + result.id + "/finalize",
      {},
      o.id + ":finalize",
    );
    url = stripePaymentUrl(invoice.hosted_invoice_url);
    return retainBillingPayment(db, o, "invoice", String(result.id), url);
  }
}
export async function cancelBillingOrder(
  db: DB,
  orderId: string,
  account: string,
  owner = false,
  kind: "booking" | "advertising" = "booking",
) {
  const o = await db
    .prepare(
      "SELECT * FROM billing_orders WHERE id=? AND kind=? AND (?=1 OR account_user_id=? OR beneficiary_account_user_id=?)",
    )
    .bind(orderId, kind, owner ? 1 : 0, account, account)
    .first<BillingOrder>();
  if (!o) fail("ORDER_NOT_FOUND", 404);
  if (["cancelled", "refunded", "refunding"].includes(o!.status)) return { status: o!.status };
  if (o!.status === "creating") {
    // No checkout URL has been delivered while creating. Cancel atomically;
    // an in-flight provider response is expired/voided instead of being returned.
    const changed = await db
      .prepare(
        "UPDATE billing_orders SET status='cancelled',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='creating'",
      )
      .bind(o!.id)
      .run();
    if (wroteRow(changed)) return { status: "cancelled" };
    return cancelBillingOrder(db, orderId, account, owner, kind);
  }
  if (o!.status === "open") {
    if (o!.stripe_session_id)
      await billingStripe(
        "/v1/checkout/sessions/" + o!.stripe_session_id + "/expire",
        {},
        o!.id + ":expire",
      );
    else if (o!.stripe_invoice_id)
      await billingStripe("/v1/invoices/" + o!.stripe_invoice_id + "/void", {}, o!.id + ":void");
    await db
      .prepare(
        "UPDATE billing_orders SET status='cancelled',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='open'",
      )
      .bind(o!.id)
      .run();
    return { status: "cancelled" };
  }
  if (o!.status !== "paid" || !o!.stripe_payment_intent_id) fail("REFUND_UNAVAILABLE", 409);
  await billingStripe(
    "/v1/refunds",
    { payment_intent: o!.stripe_payment_intent_id!, amount: String(o!.amount_minor) },
    o!.id + ":refund",
  );
  await db
    .prepare(
      "UPDATE billing_orders SET status='refunding',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='paid'",
    )
    .bind(o!.id)
    .run();
  return { status: "refunding" };
}
/** Called only by the existing signature-verifying webhook. No browser mutation marks money paid. */
export async function applyBillingEvent(
  db: DB,
  event: { id: string; type: string; livemode: false; dataObject: Record<string, unknown> },
  hash: string,
) {
  const x = event.dataObject;
  if (event.livemode !== false || x.livemode !== false) fail("LIVE_PAYMENT_FORBIDDEN");
  const meta = x.metadata as Record<string, unknown> | undefined;
  let o: BillingOrder | null = null;
  if (typeof meta?.billing_order_id === "string")
    o = await db
      .prepare("SELECT * FROM billing_orders WHERE id=?")
      .bind(meta.billing_order_id)
      .first<BillingOrder>();
  else if (typeof x.payment_intent === "string")
    o = await db
      .prepare("SELECT * FROM billing_orders WHERE stripe_payment_intent_id=?")
      .bind(x.payment_intent)
      .first<BillingOrder>();
  if (!o && typeof x.payment_intent === "string" && /^pi_[A-Za-z0-9]+$/.test(x.payment_intent)) {
    const intent = await retrieveStripeTestObject<Record<string, unknown>>(
      "/v1/payment_intents/" + x.payment_intent,
    );
    const m = intent.metadata as Record<string, unknown> | undefined;
    if (intent.livemode === false && typeof m?.billing_order_id === "string")
      o = await db
        .prepare("SELECT * FROM billing_orders WHERE id=? AND account_user_id=?")
        .bind(m.billing_order_id, m.billing_account)
        .first<BillingOrder>();
  }
  if (!o) return null;
  const replay = await db
    .prepare("SELECT payload_sha256 FROM billing_payment_events WHERE id=?")
    .bind(event.id)
    .first<{ payload_sha256: string }>();
  if (replay) {
    if (replay.payload_sha256 !== hash) fail("EVENT_CONFLICT", 409);
    return { accepted: true, replayed: true };
  }
  let state: string | undefined,
    pi: string | null = o.stripe_payment_intent_id;
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    if (
      x.id !== o.stripe_session_id ||
      meta?.billing_account !== o.account_user_id ||
      x.client_reference_id !== o.id ||
      x.mode !== "payment" ||
      x.amount_total !== o.amount_minor ||
      x.currency !== "usd"
    )
      fail("PAYMENT_MISMATCH");
    if (x.payment_status === "paid" && x.status === "complete") {
      if (typeof x.payment_intent !== "string" || !/^pi_/.test(x.payment_intent))
        fail("PAYMENT_MISMATCH");
      state = "paid";
      pi = x.payment_intent as string;
    }
  } else if (event.type === "invoice.paid") {
    if (
      x.id !== o.stripe_invoice_id ||
      meta?.billing_account !== o.account_user_id ||
      x.amount_paid !== o.amount_minor ||
      x.currency !== "usd" ||
      x.status !== "paid"
    )
      fail("PAYMENT_MISMATCH");
    state = "paid";
    pi = typeof x.payment_intent === "string" ? x.payment_intent : null;
    if (!pi) {
      const payments = await retrieveStripeTestObject<{
        data: Array<{
          status: string;
          amount_paid: number;
          payment: { type: string; payment_intent?: string };
        }>;
      }>(
        "/v1/invoice_payments?invoice=" + encodeURIComponent(o.stripe_invoice_id!) + "&status=paid",
      );
      const paid = payments.data.filter(
        (p) =>
          p.status === "paid" &&
          p.payment.type === "payment_intent" &&
          p.amount_paid === o!.amount_minor,
      );
      if (paid.length !== 1 || typeof paid[0].payment.payment_intent !== "string")
        fail("PAYMENT_MISMATCH");
      pi = paid[0].payment.payment_intent!;
    }
  } else if (
    event.type === "charge.refunded" &&
    Number(x.amount_refunded) > 0 &&
    Number(x.amount_refunded) <= o.amount_minor &&
    x.currency === "usd"
  )
    state = "refunded";
  else if (event.type === "charge.dispute.created" && x.currency === "usd") state = "disputed";
  else if (event.type === "checkout.session.expired" && x.id === o.stripe_session_id)
    state = "expired";
  else if (
    event.type === "checkout.session.async_payment_failed" &&
    x.id === o.stripe_session_id &&
    x.payment_status === "unpaid"
  )
    state = "failed";
  else if (event.type === "invoice.voided" && x.id === o.stripe_invoice_id && x.status === "void")
    state = "cancelled";
  if (!state) return null;
  if (
    ["charge.refunded", "charge.dispute.created"].includes(event.type) &&
    x.payment_intent !== o.stripe_payment_intent_id
  )
    fail("PAYMENT_MISMATCH");
  if (state === "paid" && pi) {
    const intent = await retrieveStripeTestObject<Record<string, unknown>>(
      "/v1/payment_intents/" + pi,
    );
    if (
      intent.livemode !== false ||
      intent.amount_received !== o.amount_minor ||
      intent.currency !== "usd" ||
      intent.status !== "succeeded" ||
      typeof intent.latest_charge !== "string"
    )
      fail("PAYMENT_MISMATCH");
    const charge = await retrieveStripeTestObject<Record<string, unknown>>(
      "/v1/charges/" + intent.latest_charge,
    );
    if (
      charge.livemode !== false ||
      charge.payment_intent !== pi ||
      charge.amount !== o.amount_minor ||
      charge.currency !== "usd"
    )
      fail("PAYMENT_MISMATCH");
    if (charge.disputed === true) state = "disputed";
    else if (Number(charge.amount_refunded) > 0) state = "refunded";
  }

  const allowed = ["paid", "expired", "failed", "cancelled"].includes(state)
    ? "('open','creating')"
    : "('open','creating','paid','refunding','disputed')";
  const statements = [
    db
      .prepare(
        "INSERT INTO billing_payment_events(id,order_id,event_type,payload_sha256) VALUES(?,?,?,?)",
      )
      .bind(event.id, o.id, event.type, hash),
    db
      .prepare(
        `UPDATE billing_orders SET status=?,stripe_payment_intent_id=COALESCE(?,stripe_payment_intent_id),updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ${allowed}`,
      )
      .bind(state, pi, o.id),
  ];
  if (state === "paid" && o.beneficiary_account_user_id) {
    const amount = allocateGrossRevenue(
      o.kind === "advertising" ? "advertising" : "booking",
      o.amount_minor,
    ).participantMinor;
    if (amount > 0)
      statements.push(
        db
          .prepare(
            "INSERT OR IGNORE INTO billing_settlements(id,order_id,account_user_id,amount_minor) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM billing_orders WHERE id=? AND status='paid')",
          )
          .bind("settle_" + o.id, o.id, o.beneficiary_account_user_id, amount, o.id),
      );
  }
  if (state === "refunded" || state === "disputed")
    statements.push(
      db
        .prepare(
          "UPDATE billing_settlements SET status='held' WHERE order_id=? AND status<>'reversed'",
        )
        .bind(o.id),
    );
  await db.batch(statements);
  return { accepted: true, orderId: o.id };
}

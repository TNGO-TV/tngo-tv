import { CommerceError } from "../domain/commerce-policy";
import { billingStripe, stripePaymentUrl } from "./billing-stripe";
import { billingAccount } from "./native-billing";
import { retrieveStripeTestObject } from "./stripe-academy";
import { wroteRow } from "./d1-changes";
type DB = D1Database | D1DatabaseSession;
export async function connectBillingAccount(db: DB, account: string, email: string) {
  billingAccount(account);
  let saved = await db
    .prepare("SELECT stripe_account_id FROM billing_connect_accounts WHERE account_user_id=?")
    .bind(account)
    .first<{ stripe_account_id: string }>();
  if (!saved) {
    const result = await billingStripe(
      "/v1/accounts",
      {
        type: "express",
        email,
        "metadata[tngo_account]": account,
        "capabilities[transfers][requested]": "true",
      },
      "billing-connect:" + account,
    );
    if (typeof result.id !== "string" || !/^acct_/.test(result.id))
      throw new CommerceError("CONNECT_UNAVAILABLE", 503);
    await db
      .prepare(
        "INSERT OR IGNORE INTO billing_connect_accounts(account_user_id,stripe_account_id) VALUES(?,?)",
      )
      .bind(account, result.id)
      .run();
    saved = { stripe_account_id: result.id };
  }
  const link = await billingStripe(
    "/v1/account_links",
    {
      account: saved.stripe_account_id,
      type: "account_onboarding",
      refresh_url: "https://tngo.tv/channel-studio/settlements",
      return_url: "https://tngo.tv/channel-studio/settlements",
    },
    "billing-link:" + crypto.randomUUID(),
  );
  return { url: stripePaymentUrl(link.url) };
}
export async function listBillingSettlements(db: DB, account: string | null) {
  return (
    await db
      .prepare(
        "SELECT s.*,o.title FROM billing_settlements s JOIN billing_orders o ON o.id=s.order_id WHERE (? IS NULL OR s.account_user_id=?) ORDER BY s.created_at DESC,s.id LIMIT 100",
      )
      .bind(account, account)
      .all()
  ).results;
}
export async function payBillingSettlement(db: DB, settlementId: string) {
  const s = await db
    .prepare(
      "SELECT s.*,c.stripe_account_id,o.status AS order_status,o.stripe_payment_intent_id FROM billing_settlements s JOIN billing_orders o ON o.id=s.order_id JOIN billing_connect_accounts c ON c.account_user_id=s.account_user_id WHERE s.id=?",
    )
    .bind(settlementId)
    .first<{
      id: string;
      order_id: string;
      amount_minor: number;
      status: string;
      order_status: string;
      stripe_account_id: string;
      stripe_payment_intent_id: string | null;
    }>();
  if (s?.status === "transferred" && s.order_status === "paid") return { id: s.id, replayed: true };
  if (
    !s ||
    s.order_status !== "paid" ||
    !["prepared", "transferring"].includes(s.status) ||
    !s.stripe_payment_intent_id
  )
    throw new CommerceError("PAYOUT_UNAVAILABLE", 409);
  const connected = await retrieveStripeTestObject<Record<string, unknown>>(
    "/v1/accounts/" + s.stripe_account_id,
  );
  if (
    connected.id !== s.stripe_account_id ||
    connected.payouts_enabled !== true ||
    (connected.charges_enabled !== true &&
      (connected.capabilities as Record<string, unknown> | undefined)?.transfers !== "active")
  )
    throw new CommerceError("CONNECT_REQUIRED", 409);
  const pi = await retrieveStripeTestObject<Record<string, unknown>>(
    "/v1/payment_intents/" + s.stripe_payment_intent_id,
  );
  if (pi.livemode !== false || typeof pi.latest_charge !== "string")
    throw new CommerceError("PAYOUT_UNAVAILABLE", 409);
  const charge = await retrieveStripeTestObject<Record<string, unknown>>(
    "/v1/charges/" + pi.latest_charge,
  );
  if (
    charge.livemode !== false ||
    charge.refunded ||
    charge.disputed ||
    Number(charge.amount_refunded) > 0
  )
    throw new CommerceError("PAYOUT_HELD", 409);
  const claim = await db
    .prepare(
      "UPDATE billing_settlements SET status='transferring' WHERE id=? AND status='prepared' AND EXISTS(SELECT 1 FROM billing_orders WHERE id=? AND status='paid')",
    )
    .bind(s.id, s.order_id)
    .run();
  if (s.status === "prepared" && !wroteRow(claim)) throw new CommerceError("PAYOUT_HELD", 409);
  const ready = await db
    .prepare(
      "SELECT 1 FROM billing_settlements s JOIN billing_orders o ON o.id=s.order_id WHERE s.id=? AND s.status='transferring' AND o.status='paid'",
    )
    .bind(s.id)
    .first();
  if (!ready) throw new CommerceError("PAYOUT_HELD", 409);
  const transfer = await billingStripe(
    "/v1/transfers",
    {
      amount: String(s.amount_minor),
      currency: "usd",
      destination: s.stripe_account_id,
      source_transaction: pi.latest_charge,
      transfer_group: s.order_id,
      "metadata[billing_settlement_id]": s.id,
    },
    s.id,
  );
  if (
    transfer.livemode !== false ||
    typeof transfer.id !== "string" ||
    !transfer.id.startsWith("tr_")
  )
    throw new CommerceError("PAYOUT_UNAVAILABLE", 503);
  await db
    .prepare(
      "UPDATE billing_settlements SET stripe_transfer_id=?,status=CASE WHEN EXISTS(SELECT 1 FROM billing_orders WHERE id=? AND status='paid') THEN 'transferred' ELSE 'held' END WHERE id=?",
    )
    .bind(transfer.id, s.order_id, s.id)
    .run();
  const latest = await db
    .prepare("SELECT status FROM billing_settlements WHERE id=?")
    .bind(s.id)
    .first<{ status: string }>();
  if (latest?.status === "held") await reverseBillingSettlement(db, s.id);
  return { id: s.id };
}
export async function reverseBillingSettlement(db: DB, id: string) {
  const s = await db
    .prepare("SELECT stripe_transfer_id FROM billing_settlements WHERE id=? AND status='held'")
    .bind(id)
    .first<{ stripe_transfer_id: string | null }>();
  if (s?.stripe_transfer_id) {
    await billingStripe(
      "/v1/transfers/" + s.stripe_transfer_id + "/reversals",
      {},
      id + ":reversal",
    );
    await db
      .prepare("UPDATE billing_settlements SET status='reversed' WHERE id=? AND status='held'")
      .bind(id)
      .run();
  }
}

/** A signed transfer event reconciles a provider success even after a lost HTTP response. */
export async function applyBillingTransfer(db: DB, x: Record<string, unknown>) {
  const metadata = x.metadata as Record<string, unknown> | undefined;
  if (typeof metadata?.billing_settlement_id !== "string") return null;
  const s = await db
    .prepare(
      "SELECT s.*,c.stripe_account_id,o.status AS order_status FROM billing_settlements s JOIN billing_orders o ON o.id=s.order_id JOIN billing_connect_accounts c ON c.account_user_id=s.account_user_id WHERE s.id=?",
    )
    .bind(metadata.billing_settlement_id)
    .first<{
      id: string;
      status: string;
      stripe_transfer_id: string | null;
      stripe_account_id: string;
      order_status: string;
      amount_minor: number;
    }>();
  if (!s) return null;
  if (
    x.livemode !== false ||
    typeof x.id !== "string" ||
    !/^tr_[A-Za-z0-9]+$/.test(x.id) ||
    x.destination !== s.stripe_account_id ||
    x.amount !== s.amount_minor ||
    x.currency !== "usd" ||
    (s.stripe_transfer_id && s.stripe_transfer_id !== x.id)
  )
    throw new CommerceError("PAYOUT_MISMATCH", 409);
  const status =
    x.reversed === true
      ? "reversed"
      : s.order_status === "paid" && ["transferring", "transferred"].includes(s.status)
        ? "transferred"
        : "held";
  await db
    .prepare("UPDATE billing_settlements SET stripe_transfer_id=?,status=? WHERE id=?")
    .bind(x.id, status, s.id)
    .run();
  if (status === "held") await reverseBillingSettlement(db, s.id);
  return { accepted: true };
}

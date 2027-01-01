// Inserts synthetic Creator subscription evidence for a channel in an in-memory
// test database. The production insert trigger only admits 'creating' rows from a
// verified Trigger contributor; fixtures need a finished state, so the trigger is
// removed for the insert and restored byte-for-byte from the migration.
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../../drizzle/0053_creator_subscription_lifecycle.sql", import.meta.url),
  "utf8",
);
const initialTrigger = migration
  .split("--> statement-breakpoint")
  .map((s) => s.trim())
  .find((s) => s.startsWith("CREATE TRIGGER creator_subscription_initial_scope"));
if (!initialTrigger)
  throw new Error("creator_subscription_initial_scope trigger not found in migration 0053");

let sequence = 0;
const hex = (n) => n.toString(16).padStart(64, "0");

/**
 * @param raw node:sqlite DatabaseSync
 * @param channelId creator channel id
 * @param options.status provider subscription status (default 'active')
 * @param options.invoiceStatus latest invoice status (default 'paid'); 'open' models an unpaid invoice
 * @param options.start/end current period in unix seconds (default: started yesterday, ends in 29 days)
 */
export function payCreatorChannel(raw, channelId, options = {}) {
  const now = Math.floor(Date.now() / 1000);
  const {
    status = "active",
    invoiceStatus = "paid",
    start = now - 86400,
    end = now + 29 * 86400,
    disputed = 0,
    refunded = 0,
    cancelAtPeriodEnd = 0,
  } = options;
  const n = ++sequence,
    id = "creator_sub_" + hex(n),
    invoiceId = "creator_invoice_fixture_" + n,
    stamp = new Date().toISOString();
  const paid = invoiceStatus === "paid";
  raw.exec("DROP TRIGGER creator_subscription_initial_scope");
  try {
    raw
      .prepare(
        `INSERT INTO creator_subscriptions(id,channel_id,account_user_id,user_email,accepted_terms_at,create_idempotency_key,create_request_sha256,
      status,stripe_checkout_session_id,stripe_subscription_id,stripe_customer_id,current_period_start,current_period_end,cancel_at_period_end,version,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
      )
      .run(
        id,
        channelId,
        "trigger:user_fixturepaid" + n,
        `paid${n}@fixture.test`,
        stamp,
        "fixture-" + n,
        hex(n),
        status,
        "cs_test_fixture" + n,
        "sub_fixture" + n,
        "cus_fixture" + n,
        start,
        end,
        cancelAtPeriodEnd,
        stamp,
        stamp,
      );
  } finally {
    raw.exec(initialTrigger);
  }
  raw
    .prepare(
      `INSERT INTO creator_subscription_invoices(id,subscription_id,paid_minor,refunded_minor,disputed,status,period_start,period_end,
    stripe_payment_intent_id,stripe_charge_id,source_sha256,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      invoiceId,
      id,
      paid ? 10000 : 0,
      paid ? refunded : 0,
      disputed,
      invoiceStatus,
      start,
      end,
      paid ? "pi_fixture" + n : null,
      paid ? "ch_fixture" + n : null,
      hex(n + 1000),
      stamp,
      stamp,
    );
  raw
    .prepare("UPDATE creator_subscriptions SET latest_invoice_id=?,version=version+1 WHERE id=?")
    .run(invoiceId, id);
  return { subscriptionId: id, invoiceId };
}

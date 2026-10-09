// Task 10 end-to-end acceptance on the ISOLATED test site (tngo-tv-test).
// Real browser, real Clerk development sign-in, real Stripe TEST checkout
// (published test card), real webhook, real D1 test database. No live money,
// no production database, no tngo.tv.
//
// Env: TEST_CLERK_PUBLISHABLE_KEY, TEST_CLERK_SECRET_KEY, CLOUDFLARE_API_TOKEN,
//      TEST_SITE (default https://tngo-tv-test.zenas-capetown.workers.dev), RUN_ID
import { chromium } from "playwright";
import { clerk, clerkSetup, setupClerkTestingToken } from "@clerk/testing/playwright";

const SITE = process.env.TEST_SITE ?? "https://tngo-tv-test.zenas-capetown.workers.dev";
const D1_ID = "a0993dfe-58e8-4121-b29c-7c368e64c58c";
const PRODUCTION_D1 = "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5";
const run = (process.env.RUN_ID ?? String(Date.now())).replace(/[^A-Za-z0-9]/g, "").slice(-12);
const email = `tngo-qa-${run}+clerk_test@example.com`;
const evidence = { site: SITE, run, email, steps: [] };
const note = (step, detail = {}) => { evidence.steps.push({ step, at: new Date().toISOString(), ...detail }); console.log(`[acceptance] ${step}`, JSON.stringify(detail)); };

if (new URL(SITE).hostname !== "tngo-tv-test.zenas-capetown.workers.dev") throw new Error("Acceptance runs only against the isolated test site.");
if (D1_ID === PRODUCTION_D1) throw new Error("Refusing production database.");
for (const key of ["TEST_CLERK_PUBLISHABLE_KEY", "TEST_CLERK_SECRET_KEY", "CLOUDFLARE_API_TOKEN", "TEST_STRIPE_SECRET_KEY", "TEST_ODOO_API_KEY"]) if (!process.env[key]) throw new Error(`${key} missing`);
if (!process.env.TEST_CLERK_SECRET_KEY.startsWith("sk_test_")) throw new Error("Clerk secret key must be test mode.");
process.env.CLERK_PUBLISHABLE_KEY = process.env.TEST_CLERK_PUBLISHABLE_KEY;
process.env.CLERK_SECRET_KEY = process.env.TEST_CLERK_SECRET_KEY;

async function clerkApi(path, init = {}) {
  const response = await fetch("https://api.clerk.com/v1" + path, { ...init,
    headers: { authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`, "content-type": "application/json", ...(init.headers ?? {}) } });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Clerk ${path} ${response.status} ${JSON.stringify(body?.errors?.map(e => e.code) ?? body)}`);
  return body;
}
let accountId;
async function d1(sql, params = []) {
  accountId ??= (await (await fetch("https://api.cloudflare.com/client/v4/accounts", { headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` } })).json()).result?.[0]?.id;
  if (!accountId) throw new Error("Cloudflare account not visible to token");
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${D1_ID}/query`, {
    method: "POST", headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ sql, params }) });
  const body = await response.json();
  if (!response.ok || !body.success) throw new Error(`D1 ${response.status} ${JSON.stringify(body.errors ?? body)}`);
  return body.result?.[0]?.results ?? [];
}

async function stripe(path, body) {
  const key = process.env.TEST_STRIPE_SECRET_KEY?.trim();
  if (!/^(sk|rk)_test_/.test(key ?? "")) throw new Error("Stripe test key required");
  const response = await fetch("https://api.stripe.com" + path, { method: body ? "POST" : "GET", body: body ? new URLSearchParams(body) : undefined,
    headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) } });
  const value = await response.json();
  if (!response.ok || value.livemode === true) throw new Error(`Stripe ${path} ${response.status} ${value?.error?.code ?? ""}`);
  return value;
}
async function odoo(model, method, body) {
  const url = new URL(`/json/2/${model}/${method}`, "https://tngo-tv-qa-20261009.odoo.com");
  if (url.host !== "tngo-tv-qa-20261009.odoo.com") throw new Error("Refusing non-test Odoo host");
  const response = await fetch(url, { method: "POST", redirect: "error", body: JSON.stringify({ context: { allowed_company_ids: [1] }, ...body }),
    headers: { authorization: `Bearer ${process.env.TEST_ODOO_API_KEY?.trim()}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-qa-20261009" } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${model}.${method} ${response.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

// 1. Synthetic Clerk development user (email verified by the backend API).
const user = await clerkApi("/users", { method: "POST", body: JSON.stringify({ email_address: [email], skip_password_requirement: true, first_name: "TNGO", last_name: `QA ${run}` }) });
const accountUserId = `clerk:${user.id}`;
note("clerk-user-created", { userId: user.id });

// 2. Synthetic verified Creator channel on the TEST database only.
const now = new Date().toISOString(), channel = `qa_creator_${run}`, invite = `qa_invite_${run}`, member = `qa_member_${run}`;
await d1("INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')");
await d1("INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES(?,'org_tngo',?,?,'creator','verified','active')", [channel, `qa-creator-${run}`, `QA Creator ${run} (test)`]);
await d1("INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by) VALUES(?,'org_tngo','active','qa_terms','qa-acceptance','qa-acceptance')", [channel]);
await d1("INSERT INTO channel_invitations(id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,accepted_by,accepted_at) VALUES(?,'org_tngo',?,?,'brand_admin',?,'accepted','2099-01-01T00:00:00Z','qa-acceptance',?,?)",
  [invite, channel, email, run.padEnd(64, "0").slice(0, 64).toLowerCase().replace(/[^0-9a-f]/g, "a"), email, now]);
await d1("INSERT INTO channel_memberships(id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at) VALUES(?,'org_tngo',?,?,?,'brand_admin','active',?,'qa-acceptance',?,'qa-acceptance',?)",
  [member, channel, email, accountUserId, invite, now, now]);
note("test-creator-seeded", { channel });

// 3. Real browser: Clerk test sign-in, then the billing page.
await clerkSetup();
const browser = await chromium.launch();
const page = await browser.newPage();
const api = () => page.evaluate(async () => { const r = await fetch("/api/account/subscription", { cache: "no-store" }); return { status: r.status, body: await r.json() }; });
try {
  await setupClerkTestingToken({ page });
  await page.goto(SITE + "/sign-in");
  await clerk.signIn({ page, signInParams: { strategy: "email_code", identifier: email } });
  await page.goto(SITE + "/account/billing");
  await page.getByRole("heading", { name: "Creator subscription" }).waitFor();
  const before = await api();
  if (before.status !== 200 || !before.body.canStart || !before.body.checkoutConfigured) throw new Error("Billing not ready: " + JSON.stringify({ status: before.status, canStart: before.body.canStart, checkoutConfigured: before.body.checkoutConfigured, eligible: before.body.eligible }));
  note("signed-in-billing-ready", { eligible: before.body.eligible });

  // Entitlement before payment: no paid period.
  const unpaid = await d1("SELECT count(*) AS n FROM creator_subscriptions WHERE channel_id=? AND status='active'", [channel]);
  if (unpaid[0].n !== 0) throw new Error("Unexpected active subscription before checkout");

  // 4. Stripe TEST checkout with the published test card.
  await page.getByRole("checkbox").check();
  await Promise.all([page.waitForURL(/checkout\.stripe\.com/, { timeout: 60000 }), page.getByRole("button", { name: "Start test subscription" }).click()]);
  note("stripe-checkout-opened");
  // Stripe Checkout layout varies: an accordion may need "Card" selected first.
  const cardOption = page.locator('[data-testid="card-accordion-item-button"], button:has-text("Card")').first();
  if (await cardOption.count() && await cardOption.isVisible()) await cardOption.click().catch(() => {});
  const field = async (selectors, value) => {
    for (const selector of selectors) {
      const el = page.locator(selector).first();
      if (await el.count() && await el.isVisible()) { await el.fill(value); return selector; }
    }
    throw new Error("Stripe field not found: " + selectors.join(" | "));
  };
  await page.locator("#cardNumber, input[placeholder='1234 1234 1234 1234']").first().waitFor({ timeout: 30000 });
  await field(["#cardNumber", "input[placeholder='1234 1234 1234 1234']"], "4242424242424242");
  await field(["#cardExpiry", "input[placeholder='MM / YY']"], "12 / 34");
  await field(["#cardCvc", "input[placeholder='CVC']"], "123");
  await field(["#billingName", "input[placeholder='Full name on card']"], `TNGO QA ${run}`);
  const country = page.locator("#billingCountry");
  if (await country.count() && await country.isVisible()) await country.selectOption("US");
  const zip = page.locator("#billingPostalCode");
  if (await zip.count() && await zip.isVisible()) await zip.fill("10001");
  const linkOptOut = page.locator("#enableStripePass, input[name='enableStripePass']");
  if (await linkOptOut.count() && await linkOptOut.isVisible() && await linkOptOut.isChecked()) await linkOptOut.uncheck().catch(() => {});
  note("stripe-form-filled");
  await page.locator("button[type=submit], [data-testid='hosted-payment-submit-button']").first().click();
  try { await page.waitForURL(SITE + "/account/billing", { timeout: 90000 }); }
  catch (error) {
    const alerts = await page.locator("[role=alert], .FieldError, .Error").allInnerTexts().catch(() => []);
    throw new Error("Stripe did not redirect after submit; alerts: " + JSON.stringify(alerts).slice(0, 400));
  }
  note("returned-from-stripe");

  // 5. Webhook-driven activation, verified through the app API and the test DB.
  let state;
  for (let i = 0; i < 40; i++) {
    state = (await api()).body;
    if (state.subscriptions?.[0]?.status === "active") break;
    await page.waitForTimeout(3000);
  }
  const sub = state.subscriptions?.[0];
  if (sub?.status !== "active") throw new Error("Subscription did not become active: " + JSON.stringify(sub));
  const paid = sub.invoices.find(i => i.status === "paid");
  if (!paid || paid.paidMinor !== 10000) throw new Error("No verified USD 100 paid invoice: " + JSON.stringify(sub.invoices));
  const row = (await d1(`SELECT s.status, s.cancel_at_period_end, i.status AS invoice, i.paid_minor FROM creator_subscriptions s JOIN creator_subscription_invoices i ON i.id=s.latest_invoice_id WHERE s.channel_id=?`, [channel]))[0];
  note("subscription-active-paid", { subscriptionId: sub.id, periodEnd: sub.periodEnd, db: row });

  // 5b. Odoo back office: the paid invoice is recorded in Odoo and listed with its Odoo number.
  const invoices = () => page.evaluate(async () => { const r = await fetch("/api/account/invoices", { cache: "no-store" }); return { status: r.status, body: await r.json().catch(() => null) }; });
  let listed;
  for (let i = 0; i < 10; i++) { listed = await invoices(); if (listed.body?.records?.[0]?.native?.reconciliation === "matched") break; await page.waitForTimeout(3000); }
  const record = listed.body?.records?.[0];
  if (record?.native?.reconciliation !== "matched") {
    const sync = record ? await page.evaluate(async id => { const r = await fetch("/api/account/invoices", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "observe_native", invoiceId: id }) }); return { status: r.status, body: await r.json().catch(() => null) }; }, record.invoiceId) : null;
    throw new Error("Odoo invoice not recorded: " + JSON.stringify({ listed: listed.body?.records, sync }).slice(0, 500));
  }
  const pdf = await page.evaluate(async id => { const r = await fetch(`/api/account/invoices/${encodeURIComponent(id)}/document`, { method: "POST" }); const b = new Uint8Array(await r.arrayBuffer()); return { status: r.status, size: b.length, magic: String.fromCharCode(...b.slice(0, 5)) }; }, record.invoiceId);
  if (pdf.status !== 200 || pdf.magic !== "%PDF-") throw new Error("Creator invoice PDF unavailable: " + JSON.stringify(pdf));
  const [odooOrder] = await odoo("sale.order", "search_read", { domain: [["client_order_ref", "=", "tngo:creator:" + record.invoiceId]], fields: ["name", "state", "invoice_ids", "amount_total"] });
  const [odooInvoice] = await odoo("account.move", "read", { ids: odooOrder.invoice_ids, fields: ["name", "state", "payment_state", "amount_total"] });
  await page.reload(); await page.getByText(odooInvoice.name).first().waitFor({ timeout: 30000 });
  note("odoo-invoice-recorded", { order: odooOrder.name, orderState: odooOrder.state, invoice: odooInvoice.name, state: odooInvoice.state, payment: odooInvoice.payment_state, amount: odooInvoice.amount_total, pdf });

  // 6. Cancel at period end through the UI; access continues until period end.
  await page.getByRole("button", { name: "Cancel at period end" }).click();
  await page.getByText("Cancellation is confirmed").waitFor({ timeout: 60000 });
  const after = (await api()).body.subscriptions[0];
  if (!after.cancelAtPeriodEnd || after.status !== "active") throw new Error("Cancellation not recorded as period-end: " + JSON.stringify(after));
  const cancelled = (await d1("SELECT cancel_at_period_end FROM creator_subscriptions WHERE id=?", [sub.id]))[0];
  note("cancel-at-period-end-confirmed", { cancelAtPeriodEnd: after.cancelAtPeriodEnd, db: cancelled, accessUntil: after.periodEnd });

  // 7. Stripe test refund -> Odoo credit note (via the refund webhook, then the invoice list sync).
  const endpoints = await stripe("/v1/webhook_endpoints?limit=10");
  const events = endpoints.data.filter(e => e.url.startsWith(SITE)).flatMap(e => e.enabled_events);
  const [{ stripe_customer_id: customer }] = await d1("SELECT stripe_customer_id FROM creator_subscriptions WHERE id=?", [sub.id]);
  const charges = await stripe("/v1/charges?limit=1&customer=" + encodeURIComponent(customer));
  const refund = await stripe("/v1/refunds", { charge: charges.data[0].id });
  note("stripe-refund", { refund: refund.id, status: refund.status, refundWebhookSubscribed: events.includes("charge.refunded") || events.includes("*") });
  let refunded;
  for (let i = 0; i < 15; i++) { await page.waitForTimeout(4000); refunded = (await invoices()).body?.records?.[0]; if (refunded?.native?.refundedMinor === 10000) break; }
  if (refunded?.native?.refundedMinor !== 10000) throw new Error("Refund not recorded in Odoo: " + JSON.stringify(refunded?.native ?? refunded).slice(0, 300));
  const credits = await odoo("account.move", "search_read", { domain: [["reversed_entry_id", "=", odooOrder.invoice_ids[0]], ["move_type", "=", "out_refund"]], fields: ["name", "state", "payment_state", "amount_total"] });
  note("odoo-credit-note", { credits, reconciliation: refunded.native.reconciliation });
  evidence.result = "PASS";
} catch (error) {
  evidence.result = "FAIL";
  evidence.error = String(error?.message ?? error).slice(0, 600);
  evidence.lastUrl = page.url();
  try { const text = await page.locator("body").innerText(); const at = text.indexOf("Card information"); evidence.pageText = text.slice(Math.max(0, at), Math.max(0, at) + 1200); } catch { /* page gone */ }
  process.exitCode = 1;
} finally {
  await browser.close();
  console.log("ACCEPTANCE_EVIDENCE " + JSON.stringify(evidence));
}

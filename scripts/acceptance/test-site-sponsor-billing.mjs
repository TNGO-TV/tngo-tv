// Task 8 (advertising) acceptance on the ISOLATED test site: the QA owner publishes a
// reviewed sponsor message and bills a sponsor in Odoo at a set price; the sponsor pays
// with the Stripe test card; Odoo confirms, invoices and records the payment; a Stripe
// test refund becomes an Odoo credit note. Test keys, test database, Odoo test copy only.
// Env: TEST_CLERK_PUBLISHABLE_KEY, TEST_CLERK_SECRET_KEY, CLOUDFLARE_API_TOKEN, TEST_STRIPE_SECRET_KEY, TEST_ODOO_API_KEY, RUN_ID
import { chromium } from "playwright";
import { clerk, clerkSetup, setupClerkTestingToken } from "@clerk/testing/playwright";

const SITE = "https://tngo-tv-test.zenas-capetown.workers.dev", D1_ID = "a0993dfe-58e8-4121-b29c-7c368e64c58c";
const ODOO_HOST = "tngo-tv-qa-20261009.odoo.com", ODOO_UUID = "7b5caf59-f1b2-4360-ad45-d40e02741794";
const OWNER_EMAIL = "tngo-qa-owner+clerk_test@example.com";
const run = (process.env.RUN_ID ?? String(Date.now())).replace(/[^A-Za-z0-9]/g, "").slice(-12);
const sponsorEmail = `tngo-sponsor-${run}+clerk_test@example.com`;
const evidence = { site: SITE, run, steps: [] };
const note = (step, detail = {}) => { evidence.steps.push({ step, ...detail }); console.log(`[sponsor] ${step}`, JSON.stringify(detail)); };
for (const key of ["TEST_CLERK_PUBLISHABLE_KEY", "TEST_CLERK_SECRET_KEY", "CLOUDFLARE_API_TOKEN", "TEST_STRIPE_SECRET_KEY", "TEST_ODOO_API_KEY"]) if (!process.env[key]) throw new Error(`${key} missing`);
process.env.CLERK_PUBLISHABLE_KEY = process.env.TEST_CLERK_PUBLISHABLE_KEY;
process.env.CLERK_SECRET_KEY = process.env.TEST_CLERK_SECRET_KEY;
const stripeKey = process.env.TEST_STRIPE_SECRET_KEY.trim();
if (!/^(sk|rk)_test_/.test(stripeKey)) throw new Error("Stripe test key required");

const clerkApi = async (path, init = {}) => { const r = await fetch("https://api.clerk.com/v1" + path, { ...init, headers: { authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`, "content-type": "application/json" } }); const b = await r.json(); if (!r.ok) throw new Error(`Clerk ${path} ${r.status}`); return b; };
async function stripe(path, body) {
  const r = await fetch("https://api.stripe.com" + path, { method: body ? "POST" : "GET", body: body ? new URLSearchParams(body) : undefined, headers: { authorization: `Bearer ${stripeKey}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) } });
  const v = await r.json(); if (!r.ok || v.livemode === true) throw new Error(`Stripe ${path} ${r.status} ${v?.error?.code ?? ""}`); return v;
}
async function odoo(model, method, body) {
  const url = new URL(`/json/2/${model}/${method}`, `https://${ODOO_HOST}`);
  if (url.host !== ODOO_HOST) throw new Error("Refusing non-test Odoo host");
  const r = await fetch(url, { method: "POST", redirect: "error", body: JSON.stringify({ context: { allowed_company_ids: [1] }, ...body }),
    headers: { authorization: `Bearer ${process.env.TEST_ODOO_API_KEY.trim()}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-qa-20261009" } });
  const t = await r.text(); if (!r.ok) throw new Error(`${model}.${method} ${r.status}: ${t.slice(0, 200)}`); return JSON.parse(t);
}
let accountId;
async function d1(sql, params = []) {
  accountId ??= (await (await fetch("https://api.cloudflare.com/client/v4/accounts", { headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` } })).json()).result?.[0]?.id;
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${D1_ID}/query`, { method: "POST", headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ sql, params }) });
  const b = await r.json(); if (!r.ok || !b.success) throw new Error(`D1 ${r.status} ${JSON.stringify(b.errors ?? b)}`); return b.result?.[0]?.results ?? [];
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
if (await odoo("ir.config_parameter", "get_param", { key: "database.uuid" }) !== ODOO_UUID) throw new Error("Unexpected Odoo database");

// Test database: QA owner membership; a verified sponsor channel with this run's sponsor as brand admin.
const now = new Date().toISOString(), channel = `qa_sponsor_${run}`;
await d1("INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')");
await d1("INSERT OR IGNORE INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('qa_owner_membership','org_tngo',?,'owner','active')", [OWNER_EMAIL]);
const sponsor = await clerkApi("/users", { method: "POST", body: JSON.stringify({ email_address: [sponsorEmail], skip_password_requirement: true, first_name: "TNGO", last_name: `Sponsor ${run}` }) });
await d1("INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES(?,'org_tngo',?,?,'manufacturer','verified','active')", [channel, `qa-sponsor-${run}`, `QA Sponsor ${run} (test)`]);
await d1("INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by) VALUES(?,'org_tngo','active','qa_terms','qa-acceptance','qa-acceptance')", [channel]);
await d1("INSERT INTO channel_invitations(id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,accepted_by,accepted_at) VALUES(?,'org_tngo',?,?,'brand_admin',?,'accepted','2099-01-01T00:00:00Z','qa-acceptance',?,?)",
  [`qa_sinvite_${run}`, channel, sponsorEmail, run.padEnd(64, "0").slice(0, 64).toLowerCase().replace(/[^0-9a-f]/g, "b"), sponsorEmail, now]);
await d1("INSERT INTO channel_memberships(id,organization_id,channel_id,user_email,account_user_id,role,status,invitation_id,invited_by,invited_at,activated_by,activated_at) VALUES(?,'org_tngo',?,?,?,'brand_admin','active',?,'qa-acceptance',?,'qa-acceptance',?)",
  [`qa_smember_${run}`, channel, sponsorEmail, `clerk:${sponsor.id}`, `qa_sinvite_${run}`, now, now]);
note("seeded", { channel, sponsor: sponsor.id });

await clerkSetup();
const browser = await chromium.launch();
const signedIn = async email => { const context = await browser.newContext(), page = await context.newPage(); await setupClerkTestingToken({ page }); await page.goto(SITE + "/sign-in"); await clerk.signIn({ page, signInParams: { strategy: "email_code", identifier: email } }); return page; };
const inPage = (page, path, method = "GET", body, headers = {}) => page.evaluate(async ([path, method, body, headers]) => {
  const r = await fetch(path, { method, cache: "no-store", headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [path, method, body, headers]);
let ownerPage, sponsorPage;
try {
  // 1. Owner publishes a reviewed sponsor message and bills the sponsor in Odoo.
  ownerPage = await signedIn(OWNER_EMAIL);
  await ownerPage.goto(SITE + "/studio/partners/accounting");
  const created = await inPage(ownerPage, "/api/studio/partner-messages", "POST", { internalName: `QA sponsorship ${run}`, partnerName: `QA Sponsor ${run}`, disclosureLabel: "partner_message",
    headline: `QA sponsored message ${run} (test)`, body: "Automated test sponsorship on the isolated test site.", ctaLabel: "", destinationUrl: "", altText: "", desktopAssetId: null,
    slotKey: "home_before_events", position: 9000, presentationTheme: "signal", status: "active", startsAt: null, endsAt: null, publicationConfirmed: true }, { "idempotency-key": `qa-partner-${run}` });
  if (![200, 201].includes(created.status)) throw new Error("Sponsor message not created: " + JSON.stringify(created).slice(0, 300));
  const options = (await inPage(ownerPage, "/api/studio/advertising-accounting")).body;
  const message = options?.reviewed?.find(r => r.headline === `QA sponsored message ${run} (test)`);
  if (!message) throw new Error("Message not listed as approved: " + JSON.stringify(options).slice(0, 300));
  const billed = await inPage(ownerPage, "/api/studio/sponsor-billing", "POST", { action: "create", messageId: message.messageId, messageVersion: message.messageVersion, contentSha256: message.contentSha256,
    sponsorChannelId: channel, sponsorAccountUserId: `clerk:${sponsor.id}`, amountMinor: 25000, idempotencyKey: `qa-sponsor-bill-${run}-0000` });
  if (billed.status !== 200 || billed.body?.status !== "quoted") throw new Error("Bill not created: " + JSON.stringify(billed).slice(0, 300));
  const bill = billed.body;
  note("owner-billed-in-odoo", { bill: bill.id.slice(0, 24), total: bill.totalMinor, status: bill.status });

  // 2. Sponsor pays from their account page with the Stripe test card.
  sponsorPage = await signedIn(sponsorEmail);
  await sponsorPage.goto(SITE + "/account/advertising");
  const payButton = sponsorPage.getByRole("button", { name: "Pay with card (test)" });
  await payButton.waitFor({ timeout: 30000 });
  await Promise.all([sponsorPage.waitForURL(/checkout\.stripe\.com/, { timeout: 60000 }), payButton.click()]);
  const visible = async s => { const el = sponsorPage.locator(s).first(); return (await el.count()) && await el.isVisible() ? el : null; };
  const fill = async (selectors, value) => { for (const s of selectors) { const el = await visible(s); if (el) { await el.fill(value); return; } } throw new Error("Stripe field not found: " + selectors[0]); };
  await sponsorPage.locator("#email, #cardNumber, input[placeholder='1234 1234 1234 1234']").first().waitFor({ timeout: 30000 });
  if (await visible("#email")) await sponsorPage.locator("#email").fill(sponsorEmail);
  const cardOption = sponsorPage.locator('[data-testid="card-accordion-item-button"], button:has-text("Card")').first();
  if (await cardOption.count() && await cardOption.isVisible()) await cardOption.click().catch(() => {});
  await fill(["#cardNumber", "input[placeholder='1234 1234 1234 1234']"], "4242424242424242");
  await fill(["#cardExpiry", "input[placeholder='MM / YY']"], "12 / 34");
  await fill(["#cardCvc", "input[placeholder='CVC']"], "123");
  const name = await visible("#billingName"); if (name) await name.fill(`TNGO Sponsor ${run}`);
  const country = await visible("#billingCountry"); if (country) await country.selectOption("US");
  const zip = await visible("#billingPostalCode"); if (zip) await zip.fill("10001");
  const link = await visible("#enableStripePass, input[name='enableStripePass']"); if (link && await link.isChecked()) await link.uncheck().catch(() => {});
  await sponsorPage.locator("button[type=submit], [data-testid='hosted-payment-submit-button']").first().click();
  await sponsorPage.waitForURL(SITE + "/account/advertising", { timeout: 90000 });
  note("sponsor-paid-with-stripe");

  // 3. Refresh -> Odoo order confirmed, invoice posted, Stripe payment registered.
  let state;
  for (let i = 0; i < 12; i++) { state = (await inPage(sponsorPage, "/api/account/sponsor-billing", "POST", { action: "refresh", id: bill.id })).body; if (state?.status === "paid") break; await wait(3000); }
  if (state?.status !== "paid" || !state.invoice) throw new Error("Sponsorship not paid/invoiced: " + JSON.stringify(state).slice(0, 300));
  const [order] = await odoo("sale.order", "search_read", { domain: [["client_order_ref", "=", "tngo:sponsor:" + bill.id]], fields: ["name", "state", "invoice_ids", "amount_total"] });
  const [invoice] = await odoo("account.move", "read", { ids: order.invoice_ids, fields: ["name", "state", "payment_state", "amount_total", "amount_residual"] });
  if (order.state !== "sale" || invoice.state !== "posted" || invoice.amount_residual !== 0 || invoice.amount_total !== 250) throw new Error("Odoo mismatch: " + JSON.stringify({ order, invoice }));
  const pdf = await sponsorPage.evaluate(async id => { const r = await fetch("/api/account/sponsor-billing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "invoice", id }) }); const b = new Uint8Array(await r.arrayBuffer()); return { status: r.status, size: b.length, magic: String.fromCharCode(...b.slice(0, 5)) }; }, bill.id);
  if (pdf.status !== 200 || pdf.magic !== "%PDF-") throw new Error("Invoice PDF unavailable: " + JSON.stringify(pdf));
  note("odoo-invoiced-paid", { order: order.name, orderState: order.state, invoice: invoice.name, payment: invoice.payment_state, amount: invoice.amount_total, pdf });

  // 4. Stripe test refund -> Odoo credit note.
  const sessions = await stripe("/v1/checkout/sessions?limit=20");
  const session = sessions.data.find(s => s.client_reference_id === bill.id);
  const refund = await stripe("/v1/refunds", { payment_intent: session.payment_intent });
  for (let i = 0; i < 12; i++) { state = (await inPage(sponsorPage, "/api/account/sponsor-billing", "POST", { action: "refresh", id: bill.id })).body; if (state?.status === "refunded") break; await wait(3000); }
  if (state?.status !== "refunded" || !state.creditNote) throw new Error("Refund not recorded: " + JSON.stringify(state).slice(0, 300));
  const credits = await odoo("account.move", "search_read", { domain: [["reversed_entry_id", "=", order.invoice_ids[0]], ["move_type", "=", "out_refund"]], fields: ["name", "state", "payment_state", "amount_total"] });
  note("odoo-credit-note", { refund: refund.id, credits });
  evidence.result = "PASS";
} catch (error) {
  evidence.result = "FAIL"; evidence.error = String(error?.message ?? error).slice(0, 600);
  evidence.lastUrl = sponsorPage?.url() ?? ownerPage?.url(); process.exitCode = 1;
} finally {
  await browser.close();
  console.log("ACCEPTANCE_EVIDENCE " + JSON.stringify(evidence));
}

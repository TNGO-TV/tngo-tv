// Task 12 end-to-end acceptance on the ISOLATED test site (tngo-tv-test):
// real browser, Clerk development sign-in, shop catalogue from the Odoo test copy,
// Stripe TEST Checkout with the published test card, then Odoo back office checks:
// confirmed order, posted invoice with the Stripe payment registered, invoice PDF,
// and after a Stripe test refund, a posted credit note. No live money, no production.
//
// Env: TEST_CLERK_PUBLISHABLE_KEY, TEST_CLERK_SECRET_KEY, TEST_STRIPE_SECRET_KEY, TEST_ODOO_API_KEY, RUN_ID
import { chromium } from "playwright";
import { clerk, clerkSetup, setupClerkTestingToken } from "@clerk/testing/playwright";

const SITE = "https://tngotv.com";
const ODOO_HOST = "tngo-tv-test-12102026.odoo.com", ODOO_UUID = "6321c716-9d7d-4ff7-beaa-c5753b20bdae";
const run = (process.env.RUN_ID ?? String(Date.now())).replace(/[^A-Za-z0-9]/g, "").slice(-12);
const email = `tngo-shop-${run}+clerk_test@example.com`;
const evidence = { site: SITE, run, steps: [] };
const note = (step, detail = {}) => { evidence.steps.push({ step, ...detail }); console.log(`[shop] ${step}`, JSON.stringify(detail)); };
for (const key of ["TEST_CLERK_PUBLISHABLE_KEY", "TEST_CLERK_SECRET_KEY", "TEST_STRIPE_SECRET_KEY", "TEST_ODOO_API_KEY"]) if (!process.env[key]) throw new Error(`${key} missing`);
const stripeKey = process.env.TEST_STRIPE_SECRET_KEY.trim();
if (!/^(sk|rk)_test_/.test(stripeKey) || !process.env.TEST_CLERK_SECRET_KEY.startsWith("sk_test_")) throw new Error("Test-mode keys only.");
process.env.CLERK_PUBLISHABLE_KEY = process.env.TEST_CLERK_PUBLISHABLE_KEY;
process.env.CLERK_SECRET_KEY = process.env.TEST_CLERK_SECRET_KEY;

async function clerkApi(path, init = {}) {
  const response = await fetch("https://api.clerk.com/v1" + path, { ...init, headers: { authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`, "content-type": "application/json" } });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Clerk ${path} ${response.status} ${JSON.stringify(body?.errors?.map(e => [e.code, e.long_message]) ?? body).slice(0, 300)}`);
  return body;
}
async function stripe(path, body) {
  const response = await fetch("https://api.stripe.com" + path, { method: body ? "POST" : "GET", body: body ? new URLSearchParams(body) : undefined,
    headers: { authorization: `Bearer ${stripeKey}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) } });
  const value = await response.json();
  if (!response.ok) throw new Error(`Stripe ${path} ${response.status} ${value?.error?.code ?? ""}`);
  if (value.livemode === true) throw new Error("Live Stripe object refused");
  return value;
}
async function odoo(model, method, body) {
  const url = new URL(`/json/2/${model}/${method}`, `https://${ODOO_HOST}`);
  if (url.host !== ODOO_HOST) throw new Error("Refusing non-test Odoo host");
  const response = await fetch(url, { method: "POST", redirect: "error", body: JSON.stringify({ context: { allowed_company_ids: [1] }, ...body }),
    headers: { authorization: `Bearer ${process.env.TEST_ODOO_API_KEY.trim()}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-test-12102026" } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${model}.${method} ${response.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

if (await odoo("ir.config_parameter", "get_param", { key: "database.uuid" }) !== ODOO_UUID) throw new Error("Unexpected Odoo database");
const user = await clerkApi("/users", { method: "POST", body: JSON.stringify({ email_address: [email], skip_password_requirement: true, first_name: "TNGO", last_name: "Shop QA" }) });
note("clerk-user-created", { userId: user.id });

await clerkSetup();
const browser = await chromium.launch();
const page = await browser.newPage();
const api = (path, method = "GET", body) => page.evaluate(async ([path, method, body]) => {
  const r = await fetch(path, { method, cache: "no-store", headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}, [path, method, body]);
try {
  await setupClerkTestingToken({ page });
  await page.goto(SITE + "/sign-in");
  await clerk.signIn({ page, signInParams: { strategy: "email_code", identifier: email } });

  // 1. Storefront from the Odoo catalogue; add to cart.
  await page.goto(SITE + "/shop/books");
  const add = page.getByRole("button", { name: "Add to cart" }).first();
  await add.waitFor({ timeout: 30000 });
  const productTitle = await page.locator(".merchGrid li h2").first().innerText();
  await page.waitForFunction(() => ![...document.querySelectorAll("button")].find(b => b.textContent === "Add to cart")?.disabled, null, { timeout: 30000 });
  await add.click();
  await page.getByText("Cart saved.").waitFor({ timeout: 30000 });
  note("added-to-cart", { productTitle });

  // 2. Cart -> Odoo quotation.
  await page.goto(SITE + "/shop/cart");
  await Promise.all([page.waitForURL(/\/shop\/orders\/merch_[a-f0-9]{64}$/, { timeout: 60000 }), page.getByRole("button", { name: "Review test order" }).click()]);
  const orderId = page.url().split("/").at(-1);
  let order = (await api("/api/account/merchandise/orders/" + orderId)).body;
  if (order.status !== "quoted" || !order.totals) throw new Error("Order not quoted: " + JSON.stringify({ status: order.status, code: order.code }));
  note("odoo-quotation", { orderId, totals: order.totals });

  // 3. Stripe TEST Checkout for exactly the Odoo total.
  await page.getByRole("button", { name: "Continue to test checkout" }).click();
  const open = page.getByRole("link", { name: "Open test checkout" });
  await open.waitFor({ timeout: 60000 });
  await Promise.all([page.waitForURL(/checkout\.stripe\.com/, { timeout: 60000 }), open.click()]);
  note("stripe-checkout-opened");
  const visible = async selector => { const el = page.locator(selector).first(); return (await el.count()) && await el.isVisible() ? el : null; };
  const fill = async (selectors, value) => { for (const s of selectors) { const el = await visible(s); if (el) { await el.fill(value); return; } } throw new Error("Stripe field not found: " + selectors[0]); };
  await page.locator("#email, #shippingName, #cardNumber").first().waitFor({ timeout: 30000 });
  if (await visible("#email")) await page.locator("#email").fill(email);
  const country = await visible("#shippingCountry"); if (country) await country.selectOption("US");
  await fill(["#shippingName"], `TNGO Shop QA ${run}`);
  await fill(["#shippingAddressLine1"], "1 Range Road");
  await page.keyboard.press("Escape").catch(() => {});
  await fill(["#shippingLocality"], "New York");
  await fill(["#shippingPostalCode"], "10001");
  const state = await visible("#shippingAdministrativeArea"); if (state) await state.selectOption("NY").catch(() => {});
  const cardOption = page.locator('[data-testid="card-accordion-item-button"], button:has-text("Card")').first();
  if (await cardOption.count() && await cardOption.isVisible()) await cardOption.click().catch(() => {});
  await fill(["#cardNumber", "input[placeholder='1234 1234 1234 1234']"], "4242424242424242");
  await fill(["#cardExpiry", "input[placeholder='MM / YY']"], "12 / 34");
  await fill(["#cardCvc", "input[placeholder='CVC']"], "123");
  const billingName = await visible("#billingName"); if (billingName) await billingName.fill(`TNGO Shop QA ${run}`);
  const link = await visible("#enableStripePass, input[name='enableStripePass']"); if (link && await link.isChecked()) await link.uncheck().catch(() => {});
  await page.locator("button[type=submit], [data-testid='hosted-payment-submit-button']").first().click();
  try { await page.waitForURL(SITE + "/shop/orders/" + orderId, { timeout: 90000 }); }
  catch { throw new Error("Stripe did not redirect; alerts: " + JSON.stringify(await page.locator("[role=alert], .FieldError, .Error").allInnerTexts().catch(() => [])).slice(0, 400)); }
  note("returned-from-stripe");

  // 4. Refresh -> verified payment -> Odoo order, invoice and payment record.
  for (let i = 0; i < 20 && !order.paymentVerified; i++) {
    await page.getByRole("button", { name: "Refresh order status" }).click();
    await page.waitForTimeout(3000);
    order = (await api("/api/account/merchandise/orders/" + orderId)).body;
  }
  if (!order.paymentVerified || order.status !== "paid") throw new Error("Payment not verified: " + JSON.stringify({ status: order.status, code: order.code }));
  await page.getByText("Payment and invoice verified").waitFor({ timeout: 30000 });
  const [saleOrder] = await odoo("sale.order", "search_read", { domain: [["client_order_ref", "=", "tngo:merchandise:" + orderId]], fields: ["id", "name", "state", "amount_total", "invoice_ids", "picking_ids", "partner_shipping_id", "currency_id"] });
  const [invoice] = await odoo("account.move", "read", { ids: saleOrder.invoice_ids, fields: ["name", "state", "payment_state", "amount_total", "move_type", "invoice_pdf_report_id"] });
  if (saleOrder.state !== "sale" || invoice.state !== "posted" || !["in_payment", "paid"].includes(invoice.payment_state) || Math.round(invoice.amount_total * 100) !== order.totals.totalMinor) throw new Error("Odoo back office mismatch");
  note("odoo-order-invoiced-paid", { order: saleOrder.name, orderState: saleOrder.state, invoice: invoice.name, invoiceState: invoice.state, payment: invoice.payment_state, amount: invoice.amount_total, currency: saleOrder.currency_id?.[1], deliveries: saleOrder.picking_ids.length, shipTo: saleOrder.partner_shipping_id?.[1] });

  const pdf = await page.evaluate(async ([orderId, scope, version]) => {
    const r = await fetch(`/api/account/merchandise/orders/${orderId}/invoice`, { method: "POST", headers: { "content-type": "application/json", accept: "application/pdf" }, body: JSON.stringify({ accountScope: scope, expectedVersion: version, documentKey: "invoice-1" }) });
    const bytes = new Uint8Array(await r.arrayBuffer());
    return { status: r.status, type: r.headers.get("content-type"), size: bytes.length, magic: String.fromCharCode(...bytes.slice(0, 5)) };
  }, [orderId, order.accountScope, order.version]);
  if (pdf.status !== 200 || pdf.magic !== "%PDF-") throw new Error("Invoice PDF unavailable: " + JSON.stringify(pdf));
  note("invoice-pdf", pdf);

  // 5. Operator refunds in Stripe (test) -> refresh -> Odoo credit note.
  const sessions = await stripe("/v1/checkout/sessions?limit=20");
  const session = sessions.data.find(s => s.client_reference_id === orderId);
  if (!session?.payment_intent) throw new Error("Stripe session not found");
  const refund = await stripe("/v1/refunds", { payment_intent: session.payment_intent, "metadata[tngo_order_id]": orderId });
  note("stripe-refund", { refund: refund.id, status: refund.status, amount: refund.amount });
  for (let i = 0; i < 20 && order.status !== "refunded"; i++) {
    await page.waitForTimeout(3000);
    order = (await api("/api/account/merchandise/orders/" + orderId, "POST", { action: "refresh", accountScope: order.accountScope, expectedVersion: order.version })).body ?? order;
    if (!order.orderId) order = (await api("/api/account/merchandise/orders/" + orderId)).body;
  }
  if (order.status !== "refunded") throw new Error("Refund not reflected: " + JSON.stringify({ status: order.status, code: order.code }));
  const credits = await odoo("account.move", "search_read", { domain: [["reversed_entry_id", "=", invoice.id ?? saleOrder.invoice_ids[0]], ["move_type", "=", "out_refund"]], fields: ["name", "state", "payment_state", "amount_total"] });
  if (credits.length !== 1 || credits[0].state !== "posted") throw new Error("Odoo credit note missing: " + JSON.stringify(credits));
  note("odoo-credit-note", { credit: credits[0].name, state: credits[0].state, payment: credits[0].payment_state, amount: credits[0].amount_total, documents: order.documents.map(d => d.key) });
  evidence.result = "PASS";
} catch (error) {
  evidence.result = "FAIL";
  evidence.error = String(error?.message ?? error).slice(0, 600);
  evidence.lastUrl = page.url();
  try { evidence.pageText = (await page.locator("main, body").first().innerText()).slice(0, 700); } catch { /* gone */ }
  process.exitCode = 1;
} finally {
  await browser.close();
  console.log("ACCEPTANCE_EVIDENCE " + JSON.stringify(evidence));
}

// Odoo TEST copy only: prepare the shop back office (USD price list, published
// product) and exercise the order -> invoice -> payment -> credit note path with
// standard Odoo methods. Refuses any other host. Never sends email (the synthetic
// customer has no email address).
// Env: TEST_ODOO_API_KEY
const HOST = "tngo-tv-test-12102026.odoo.com";
const ORIGIN = `https://${HOST}`;
const EXPECTED_UUID = "6321c716-9d7d-4ff7-beaa-c5753b20bdae";
const key = process.env.TEST_ODOO_API_KEY?.trim();
if (!key) throw new Error("TEST_ODOO_API_KEY missing");
const ctx = { allowed_company_ids: [1], website_id: 1, mail_create_nosubscribe: true, mail_create_nolog: true, tracking_disable: true };

async function call(model, method, body = {}) {
  const url = new URL(`/json/2/${model}/${method}`, ORIGIN);
  if (url.host !== HOST) throw new Error("Refusing non-test Odoo host");
  const response = await fetch(url, { method: "POST", redirect: "error",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-test-12102026" },
    body: JSON.stringify({ context: ctx, ...body }) });
  const text = await response.text();
  if (!response.ok) { let m = text; try { m = JSON.parse(text).message; } catch { /* raw */ } throw new Error(`${model}.${method} ${response.status}: ${String(m).slice(0, 220)}`); }
  return text ? JSON.parse(text) : null;
}
const out = { steps: [] };
const step = async (name, fn) => {
  try { const value = await fn(); out.steps.push([name, "ok", value === undefined ? "" : JSON.stringify(value).slice(0, 160)]); return value; }
  catch (error) { out.steps.push([name, "FAIL", String(error.message ?? error).slice(0, 260)]); throw error; }
};
const one = async (model, domain, fields) => (await call(model, "search_read", { domain, fields, limit: 1 }))[0] ?? null;

try {
  if (await call("ir.config_parameter", "get_param", { key: "database.uuid" }) !== EXPECTED_UUID) throw new Error("Unexpected database");
  const usd = await step("usd", async () => {
    const row = await one("res.currency", [["name", "=", "USD"], ["active", "in", [true, false]]], ["id", "active"]);
    if (!row.active) await call("res.currency", "write", { ids: [row.id], vals: { active: true } });
    const rate = await one("res.currency.rate", [["currency_id", "=", row.id], ["company_id", "in", [1, false]]], ["rate", "name"]);
    return { id: row.id, rate: rate?.rate ?? null };
  });
  const productTemplate = 2887;
  const product = await step("product", async () => {
    const t = (await call("product.template", "read", { ids: [productTemplate], fields: ["name", "is_published", "website_id", "invoice_policy", "product_variant_id", "taxes_id", "list_price"] }))[0];
    if (!t.is_published) await call("product.template", "write", { ids: [productTemplate], vals: { is_published: true } });
    const variants = await call("product.product", "search_read", { domain: [["product_tmpl_id", "=", productTemplate], ["active", "in", [true, false]]], fields: ["id", "active", "company_id", "default_code"] });
    let variant = t.product_variant_id?.[0] ?? variants.find(v => v.active)?.id;
    if (!variant && variants.length) { await call("product.product", "write", { ids: [variants[0].id], vals: { active: true } }); variant = variants[0].id; }
    return { variant, variants, invoicePolicy: t.invoice_policy, taxes: t.taxes_id, listPrice: t.list_price };
  });
  const pricelist = await step("usd-pricelist", async () => {
    let row = await one("product.pricelist", [["name", "=", "TNGO USD (test)"], ["company_id", "in", [1, false]]], ["id", "currency_id"]);
    if (!row) {
      const [id] = await call("product.pricelist", "create", { vals_list: [{ name: "TNGO USD (test)", currency_id: usd.id, company_id: 1 }] });
      row = { id };
    }
    let item = await one("product.pricelist.item", [["pricelist_id", "=", row.id], ["product_tmpl_id", "=", productTemplate]], ["id", "fixed_price", "applied_on", "compute_price", "company_id", "currency_id"]);
    if (!item) {
      await call("product.pricelist.item", "create", { vals_list: [{ pricelist_id: row.id, applied_on: "1_product", product_tmpl_id: productTemplate, compute_price: "fixed", fixed_price: 25 }] });
      item = await one("product.pricelist.item", [["pricelist_id", "=", row.id], ["product_tmpl_id", "=", productTemplate]], ["id", "fixed_price", "applied_on", "compute_price", "company_id", "currency_id"]);
    }
    const rows = await call("product.pricelist.item", "search_read", { domain: [["pricelist_id", "=", row.id]], fields: ["id", "fixed_price", "applied_on", "compute_price", "product_tmpl_id", "product_id"] });
    return { id: row.id, currency: row.currency_id, items: rows };
  });
  await step("appointment-type", async () => {
    // Resource-based: a TNGo Media (company 1) resource stands in for the instructor's calendar.
    let resource = await one("appointment.resource", [["name", "=", "TNGO QA instructor (test)"], ["active", "in", [true, false]]], ["id", "company_id", "capacity"]);
    if (!resource) { const [rid] = await call("appointment.resource", "create", { vals_list: [{ name: "TNGO QA instructor (test)", company_id: 1, capacity: 1 }] }); resource = { id: rid }; }
    else await call("appointment.resource", "write", { ids: [resource.id], vals: { company_id: 1, capacity: 1, active: true } });
    let t = await one("appointment.type", [["name", "=", "TNGO instructor session (test)"], ["active", "in", [true, false]]], ["id"]);
    const vals = { name: "TNGO instructor session (test)", appointment_tz: "UTC", appointment_duration: 1, schedule_based_on: "resources", resource_ids: [[6, 0, [resource.id]]],
      website_id: 1, is_published: true, active: true, min_schedule_hours: 1, max_schedule_days: 60 };
    if (!t) {
      const [tid] = await call("appointment.type", "create", { vals_list: [{ ...vals, slot_ids: [1, 2, 3, 4, 5].map(day => [0, 0, { weekday: String(day), start_hour: 9, end_hour: 17 }]) }] });
      t = { id: tid };
    } else await call("appointment.type", "write", { ids: [t.id], vals });
    const [check] = await call("appointment.type", "read", { ids: [t.id], fields: ["id", "website_published", "website_id", "schedule_based_on", "resource_ids", "has_payment_step", "manage_capacity", "appointment_tz", "slot_ids"] });
    return { type: t.id, resource: resource.id, check };
  });
  await step("sponsorship-product", async () => {
    let t = await one("product.template", [["default_code", "=", "TNGO-SPONSORSHIP"], ["active", "in", [true, false]]], ["id"]);
    if (!t) { const [tid] = await call("product.template", "create", { vals_list: [{ name: "TNGO sponsorship (test)", type: "service", default_code: "TNGO-SPONSORSHIP", sale_ok: true, purchase_ok: false, invoice_policy: "order", list_price: 0, company_id: 1 }] }); t = { id: tid }; }
    // The owner sets each sponsorship price; no tax on the test copy so Odoo's total equals the Stripe charge.
    await call("product.template", "write", { ids: [t.id], vals: { taxes_id: [[6, 0, []]] } });
    return { template: t.id };
  });
  await step("creator-plan-product", async () => {
    let t = await one("product.template", [["default_code", "=", "TNGO-CREATOR-USD100"], ["active", "in", [true, false]]], ["id", "active", "list_price"]);
    if (!t) {
      const [tid] = await call("product.template", "create", { vals_list: [{ name: "TNGO Creator monthly plan (test)", type: "service", default_code: "TNGO-CREATOR-USD100", sale_ok: true, purchase_ok: false, invoice_policy: "order", list_price: 100, company_id: 1 }] });
      t = { id: tid };
    }
    // The Stripe plan price is a flat USD 100 with no tax; keep Odoo's invoice equal to what Stripe charged.
    await call("product.template", "write", { ids: [t.id], vals: { taxes_id: [[6, 0, []]] } });
    const item = await one("product.pricelist.item", [["pricelist_id", "=", pricelist.id], ["product_tmpl_id", "=", t.id]], ["id"]);
    if (!item) await call("product.pricelist.item", "create", { vals_list: [{ pricelist_id: pricelist.id, applied_on: "1_product", product_tmpl_id: t.id, compute_price: "fixed", fixed_price: 100 }] });
    const variants = await call("product.product", "search_read", { domain: [["product_tmpl_id", "=", t.id]], fields: ["id", "default_code"] });
    return { template: t.id, variants };
  });
  await step("stripe-journal-outstanding-accounts", async () => {
    // Registered payments post to outstanding receipts/payments so the invoice balance closes
    // when Stripe's payment is recorded; bank reconciliation of payouts happens later.
    const find = async name => (await call("account.account", "search_read", { domain: [["name", "ilike", name], ["company_ids", "in", [1]]], fields: ["id", "code", "name"], limit: 1 }))[0] ?? null;
    const receipts = await find("Outstanding Receipts"), payments = await find("Outstanding Payments");
    const lines = await call("account.payment.method.line", "search_read", { domain: [["journal_id", "=", 14]], fields: ["id", "payment_type", "payment_account_id", "name"] });
    for (const line of lines) {
      const target = line.payment_type === "inbound" ? receipts : payments;
      if (target && !line.payment_account_id) await call("account.payment.method.line", "write", { ids: [line.id], vals: { payment_account_id: target.id } });
    }
    return { receipts: receipts?.code, payments: payments?.code, lines: (await call("account.payment.method.line", "search_read", { domain: [["journal_id", "=", 14]], fields: ["payment_type", "payment_account_id"] })).map(l => [l.payment_type, l.payment_account_id?.[1] ?? null]) };
  });
  const carrier = await step("carrier", async () => {
    let c = (await call("delivery.carrier", "read", { ids: [1], fields: ["name", "delivery_type", "fixed_price", "product_id", "is_published", "website_id", "company_id", "active"] }))[0];
    if (c.delivery_type === "fixed" && c.fixed_price !== 5) { await call("delivery.carrier", "write", { ids: [1], vals: { fixed_price: 5 } }); c = { ...c, fixed_price: 5 }; }
    return { fixed: c.fixed_price, published: c.is_published, website: c.website_id, company: c.company_id };
  });
  const run = Date.now().toString(36);
  const partner = await step("partner", async () => (await call("res.partner", "create", { vals_list: [{ name: `TNGO QA shopper ${run}`, ref: `tngo:qa:${run}`, company_id: 1 }] }))[0]);
  const order = await step("quotation", async () => (await call("sale.order", "create", { vals_list: [{ partner_id: partner, company_id: 1, website_id: 1, pricelist_id: pricelist.id, client_order_ref: `tngo:merchandise:qa_${run}`,
    order_line: [[0, 0, { product_id: product.variant, product_uom_qty: 1 }]] }] }))[0]);
  await step("lines", async () => (await call("sale.order.line", "search_read", { domain: [["order_id", "=", order]], fields: ["product_id", "price_unit", "discount", "product_uom_qty", "price_subtotal", "pricelist_item_id"] })));
  await step("company", async () => (await call("res.company", "read", { ids: [1], fields: ["currency_id"] }))[0]);
  const wizard = await step("delivery-wizard", async () => (await call("choose.delivery.carrier", "create", { vals_list: [{ order_id: order, carrier_id: 1 }] }))[0]);
  await step("delivery-rate", async () => { await call("choose.delivery.carrier", "update_price", { ids: [wizard] }); return (await call("choose.delivery.carrier", "read", { ids: [wizard], fields: ["delivery_price", "display_price", "currency_id"] }))[0]; });
  await step("delivery-apply", async () => { await call("choose.delivery.carrier", "button_confirm", { ids: [wizard] }); });
  const totals = await step("totals", async () => (await call("sale.order", "read", { ids: [order], fields: ["amount_untaxed", "amount_tax", "amount_total", "currency_id", "state", "carrier_id"] }))[0]);
  await step("confirm", async () => { await call("sale.order", "action_confirm", { ids: [order] }); return (await call("sale.order", "read", { ids: [order], fields: ["state", "picking_ids", "invoice_status"] }))[0]; });
  const invoice = await step("invoice", async () => {
    const [w] = await call("sale.advance.payment.inv", "create", { vals_list: [{ advance_payment_method: "delivered", sale_order_ids: [[6, 0, [order]]] }], context: { ...ctx, active_model: "sale.order", active_ids: [order], active_id: order } });
    await call("sale.advance.payment.inv", "create_invoices", { ids: [w], context: { ...ctx, active_model: "sale.order", active_ids: [order], active_id: order } });
    const ids = (await call("sale.order", "read", { ids: [order], fields: ["invoice_ids"] }))[0].invoice_ids;
    return ids[0];
  });
  await step("post", async () => { await call("account.move", "action_post", { ids: [invoice] }); return (await call("account.move", "read", { ids: [invoice], fields: ["state", "amount_total", "payment_state", "name", "currency_id"] }))[0]; });
  await step("send-wizard-fields", async () => {
    for (const model of ["account.move.send.wizard", "account.move.send"]) {
      try { const f = await call(model, "fields_get", { attributes: ["type"] }); return { model, fields: Object.keys(f).filter(k => /method|mail|pdf|send|print/.test(k)) }; } catch { /* try next */ }
    }
    return null;
  });
  await step("pdf", async () => {
    const [w] = await call("account.move.send.wizard", "create", { vals_list: [{}], context: { ...ctx, active_model: "account.move", active_ids: [invoice], active_id: invoice } });
    const sw = (await call("account.move.send.wizard", "read", { ids: [w], fields: ["sending_methods"] }))[0];
    if (sw.sending_methods && sw.sending_methods.some(m => m !== "manual")) await call("account.move.send.wizard", "write", { ids: [w], vals: { sending_methods: [] } });
    await call("account.move.send.wizard", "action_send_and_print", { ids: [w], context: { ...ctx, active_model: "account.move", active_ids: [invoice], active_id: invoice } });
    const m = (await call("account.move", "read", { ids: [invoice], fields: ["invoice_pdf_report_id"] }))[0];
    return { methodsBefore: sw.sending_methods, attachment: m.invoice_pdf_report_id };
  }).catch(() => null);
  await step("register-payment", async () => {
    const [w] = await call("account.payment.register", "create", { vals_list: [{ journal_id: 14, amount: totals.amount_total, communication: `Stripe test pi_qa_${run}` }], context: { ...ctx, active_model: "account.move", active_ids: [invoice], active_id: invoice } });
    await call("account.payment.register", "action_create_payments", { ids: [w], context: { ...ctx, active_model: "account.move", active_ids: [invoice], active_id: invoice } });
    return (await call("account.move", "read", { ids: [invoice], fields: ["payment_state", "amount_residual"] }))[0];
  });
  const credit = await step("credit-note", async () => {
    const journal = (await call("account.move", "read", { ids: [invoice], fields: ["journal_id"] }))[0].journal_id[0];
    const c = { ...ctx, active_model: "account.move", active_ids: [invoice], active_id: invoice };
    const [w] = await call("account.move.reversal", "create", { vals_list: [{ reason: "Stripe test refund", journal_id: journal }], context: c });
    const action = await call("account.move.reversal", "refund_moves", { ids: [w], context: c });
    const ids = (await call("account.move", "search_read", { domain: [["reversed_entry_id", "=", invoice]], fields: ["id", "state", "amount_total"] }));
    return { action: action?.res_id ?? null, credits: ids };
  });
  out.result = "PASS";
  out.ids = { partner, order, invoice, credit };
} catch (error) {
  out.result = "FAIL";
  process.exitCode = 1;
}
console.log("ODOO_SHOP " + JSON.stringify(out));

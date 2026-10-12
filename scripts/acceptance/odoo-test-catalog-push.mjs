// Reads sellable products from the Odoo TEST copy (price = fixed USD price in the
// "TNGO USD (test)" price list) and pushes them as the shop catalogue of the
// isolated test site. Read-only towards Odoo. Refuses any other Odoo host or site.
// Env: TEST_ODOO_API_KEY, TEST_CATALOG_TOKEN, TEST_SITE (optional)
const HOST = "tngo-tv-test-12102026.odoo.com", UUID = "7b5caf59-f1b2-4360-ad45-d40e02741794", PRICELIST = 7;
const SITE = process.env.TEST_SITE ?? "https://tngo-tv-test.zenas-capetown.workers.dev";
if (new URL(SITE).hostname !== "tngo-tv-test.zenas-capetown.workers.dev") throw new Error("Catalogue push only to the isolated test site.");
const key = process.env.TEST_ODOO_API_KEY?.trim(), token = process.env.TEST_CATALOG_TOKEN?.trim();
if (!key || !/^[a-f0-9]{64}$/.test(token ?? "")) throw new Error("TEST_ODOO_API_KEY and TEST_CATALOG_TOKEN are required");

async function odoo(model, method, body) {
  const url = new URL(`/json/2/${model}/${method}`, `https://${HOST}`);
  if (url.host !== HOST) throw new Error("Refusing non-test Odoo host");
  const response = await fetch(url, { method: "POST", redirect: "error", body: JSON.stringify({ context: { allowed_company_ids: [1] }, ...body }),
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-test-12102026" } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${model}.${method} ${response.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}
const iso = value => new Date(value.replace(" ", "T") + "Z").toISOString();

if (await odoo("ir.config_parameter", "get_param", { key: "database.uuid" }) !== UUID) throw new Error("Unexpected Odoo database");
const items = await odoo("product.pricelist.item", "search_read", { domain: [["pricelist_id", "=", PRICELIST], ["applied_on", "=", "1_product"], ["compute_price", "=", "fixed"]], fields: ["product_tmpl_id", "fixed_price"] });
const templates = items.length ? await odoo("product.template", "read", { ids: items.map(i => i.product_tmpl_id[0]), fields: ["name", "sale_ok", "active", "is_published", "website_id", "company_id", "type", "product_variant_id", "write_date", "allow_out_of_stock_order", "is_storable"] }) : [];
const products = [];
for (const t of templates) {
  const variant = t.product_variant_id?.[0];
  if (!variant || t.type === "service" || (t.company_id && t.company_id[0] !== 1)) continue;
  const [v] = await odoo("product.product", "read", { ids: [variant], fields: ["free_qty", "write_date"] });
  const price = items.find(i => i.product_tmpl_id[0] === t.id).fixed_price;
  const revision = [t.write_date, v.write_date].map(iso).sort().at(-1);
  products.push({ productId: variant, templateId: t.id, companyId: 1, websiteId: 1, kind: "physical_book", title: t.name.slice(0, 500), sourceRevision: revision,
    active: t.active && t.sale_ok, websitePublished: t.is_published === true,
    price: { status: "available", amountMinor: Math.round(price * 100), currency: "USD" },
    availability: !t.is_storable || v.free_qty > 0 || t.allow_out_of_stock_order ? "available" : "unavailable" });
}
const updatedAt = new Date().toISOString();
const scope = { organizationId: "org_tngo", companyId: 1, websiteId: 1 };
const envelope = { schemaVersion: 1, sequence: Math.floor(Date.now() / 1000), ...scope,
  catalog: { source: "odoo_native", updatedAt, products },
  mappings: products.map(p => ({ ...scope, storefrontKey: `odoo-${p.templateId}`, productId: p.productId, productRevision: p.sourceRevision })),
  lastSync: { at: updatedAt, ok: true, code: "SYNCED", productCount: products.length } };
let result;
for (let attempt = 0; attempt < 10; attempt++) {
  const response = await fetch(SITE + "/api/internal/odoo/business-catalog", { method: "POST", redirect: "error", body: JSON.stringify(envelope),
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
  result = { status: response.status, body: await response.json().catch(() => null) };
  if (response.status !== 401 && response.status !== 503) break;
  await new Promise(resolve => setTimeout(resolve, 3000)); // new Worker settings can take a moment to apply
}
console.log("CATALOG_PUSH " + JSON.stringify({ ...result, products: products.map(p => [p.storefrontKey ?? `odoo-${p.templateId}`, p.title.slice(0, 40), p.price.amountMinor, p.availability, p.websitePublished]) }));
if (result.status !== 200) process.exitCode = 1;

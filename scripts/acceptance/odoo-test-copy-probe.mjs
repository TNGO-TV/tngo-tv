// Read-only probe of the Odoo TEST copy. Refuses any other host (the same key
// also works on live Odoo, so the host is pinned and checked on every call).
// Env: TEST_ODOO_API_KEY
const HOST = "tngo-tv-test-12102026.odoo.com";
const ORIGIN = `https://${HOST}`;
const EXPECTED_UUID = "7b5caf59-f1b2-4360-ad45-d40e02741794";
const key = process.env.TEST_ODOO_API_KEY?.trim();
if (!key) throw new Error("TEST_ODOO_API_KEY missing");

export async function json2(model, method, body = {}) {
  const url = new URL(`/json/2/${model}/${method}`, ORIGIN);
  if (url.host !== HOST) throw new Error("Refusing non-test Odoo host");
  const response = await fetch(url, { method: "POST", redirect: "error",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-test-12102026" },
    body: JSON.stringify(body) });
  const text = await response.text();
  if (!response.ok) throw new Error(`${model}.${method} HTTP ${response.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

const out = {};
try {
  out.uuid = await json2("ir.config_parameter", "get_param", { key: "database.uuid" });
  // Read-only, host-pinned: a new copy's identity is reported so it can be pinned after review.
  out.uuidMatches = out.uuid === EXPECTED_UUID;
  out.expiration = await json2("ir.config_parameter", "get_param", { key: "database.expiration_date" });
  out.expirationReason = await json2("ir.config_parameter", "get_param", { key: "database.expiration_reason" });
  out.version = (await (await fetch(`${ORIGIN}/web/webclient/version_info`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()).result?.server_version;
  const companies = await json2("res.company", "search_read", { domain: [], fields: ["id", "name"], limit: 10 });
  out.companies = companies.map(c => `${c.id}:${c.name}`);
  out.mailServers = await json2("ir.mail_server", "search_count", { domain: [["active", "=", true]] });
  out.neutralized = await json2("ir.config_parameter", "get_param", { key: "database.is_neutralized" });
  out.mailServerDetail = (await json2("ir.mail_server", "search_read", { domain: [["active", "=", true]], fields: ["name", "smtp_host", "smtp_port", "from_filter"], limit: 5 })).map(m => `${m.name}|${m.smtp_host}|${m.smtp_port}|${m.from_filter ?? ""}`);
  out.cronNames = (await json2("ir.cron", "search_read", { domain: [["active", "=", true]], fields: ["name"], limit: 10 })).map(c => c.name);
  out.activeCrons = await json2("ir.cron", "search_count", { domain: [["active", "=", true]] });
  // Shop back office (read-only): what the test site can sell and how payment is recorded.
  const safe = async (label, fn) => { try { out[label] = await fn(); } catch (e) { out[label] = "ERR " + String(e.message ?? e).slice(0, 160); } };
  const ctx = { context: { allowed_company_ids: [1] } };
  await safe("productCount", () => json2("product.template", "search_count", { domain: [["sale_ok", "=", true], ["company_id", "in", [1, false]]], ...ctx }));
  await safe("products", async () => (await json2("product.template", "search_read", { domain: [["sale_ok", "=", true], ["company_id", "in", [1, false]]],
    fields: ["id", "name", "list_price", "type", "is_storable", "is_published", "website_id", "company_id", "categ_id", "write_date"], limit: 25, order: "id asc", ...ctx }))
    .map(p => [p.id, p.name.slice(0, 40), p.list_price, p.type, p.is_storable ? "stock" : "", p.is_published ? "pub" : "", p.website_id?.[0] ?? "", p.company_id?.[0] ?? "", p.categ_id?.[1]?.slice(0, 30)].join("|")));
  await safe("websites", async () => (await json2("website", "search_read", { domain: [], fields: ["id", "name", "company_id"], limit: 10 })).map(w => `${w.id}:${w.name}:${w.company_id?.[0]}`));
  await safe("carriers", async () => (await json2("delivery.carrier", "search_read", { domain: [], fields: ["id", "name", "delivery_type", "company_id", "is_published"], limit: 15, ...ctx })).map(c => `${c.id}:${c.name}:${c.delivery_type}:${c.company_id?.[0] ?? ""}`));
  await safe("journals", async () => (await json2("account.journal", "search_read", { domain: [["company_id", "=", 1], ["type", "in", ["bank", "cash", "credit"]]], fields: ["id", "name", "type", "code", "currency_id"], limit: 15, ...ctx })).map(j => `${j.id}:${j.code}:${j.name}:${j.type}:${j.currency_id?.[1] ?? ""}`));
  await safe("paymentProviders", async () => (await json2("payment.provider", "search_read", { domain: [], fields: ["id", "code", "state", "company_id"], limit: 20 })).filter(p => p.state !== "disabled").map(p => `${p.id}:${p.code}:${p.state}:${p.company_id?.[0]}`));
  await safe("currency", async () => (await json2("res.company", "read", { ids: [1], fields: ["currency_id"] }))[0]?.currency_id?.[1]);
  await safe("modules", async () => (await json2("ir.module.module", "search_read", { domain: [["state", "=", "installed"], ["name", "in", ["website_sale", "sale_stock", "delivery", "account_payment", "payment_stripe", "sale_management", "stock", "crm", "mass_mailing", "appointment", "calendar", "event", "website_crm"]]], fields: ["name"] })).map(m => m.name));
  await safe("crmTeams", async () => (await json2("crm.team", "search_read", { domain: [], fields: ["id", "name", "company_id"], limit: 10 })).map(t => `${t.id}:${t.name}:${t.company_id?.[0] ?? ""}`));
  await safe("leadFields", async () => Object.keys(await json2("crm.lead", "fields_get", { attributes: ["type"] })).filter(k => /^(name|contact_name|email_from|description|country_id|team_id|type|source_id|medium_id|tag_ids|referred|x_.*)$/.test(k)));
  await safe("mailingLists", async () => (await json2("mailing.list", "search_read", { domain: [], fields: ["id", "name"], limit: 10 })).map(l => `${l.id}:${l.name}`));
  await safe("contactFields", async () => Object.keys(await json2("mailing.contact", "fields_get", { attributes: ["type"] })).filter(k => /^(name|email|list_ids|subscription_ids|opt_out|country_id|tag_ids)$/.test(k)));
  await safe("subscriptionFields", async () => Object.keys(await json2("mailing.subscription", "fields_get", { attributes: ["type"] })).filter(k => /^(contact_id|list_id|opt_out|opt_out_datetime)$/.test(k)));
  await safe("leadCount", () => json2("crm.lead", "search_count", { domain: [] }));
  await safe("crmStages", async () => (await json2("crm.stage", "search_read", { domain: [], fields: ["id", "name", "sequence", "team_ids", "team_id", "is_won"], order: "sequence asc, id asc", limit: 30 })).map(st => `${st.id}:${st.name}:${st.sequence}:${JSON.stringify(st.team_ids ?? st.team_id ?? null)}:${st.is_won ? "won" : ""}`));
  await safe("tngoLeadRefs", async () => (await json2("crm.lead", "search_read", { domain: [["x_tngo_enquiry_ref", "!=", false]], fields: ["id", "x_tngo_enquiry_ref", "team_id", "stage_id"], limit: 5 })).map(l => `${l.id}:${l.x_tngo_enquiry_ref}:${l.team_id?.[1] ?? ""}:${l.stage_id?.[1] ?? ""}`));
  out.result = "PASS";
} catch (error) {
  out.result = "FAIL";
  out.error = String(error.message ?? error).slice(0, 400);
  process.exitCode = 1;
}
console.log("ODOO_PROBE " + JSON.stringify(out));

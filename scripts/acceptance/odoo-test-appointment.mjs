// Prints "<appointment type id> <resource id>" for the QA instructor session on the
// Odoo TEST copy (created by the odoo-shop setup job). Read-only. Env: TEST_ODOO_API_KEY
const HOST = "tngo-tv-test-12102026.odoo.com", UUID = "7b5caf59-f1b2-4360-ad45-d40e02741794";
const key = process.env.TEST_ODOO_API_KEY?.trim();
if (!key) throw new Error("TEST_ODOO_API_KEY missing");
async function odoo(model, method, body) {
  const url = new URL(`/json/2/${model}/${method}`, `https://${HOST}`);
  if (url.host !== HOST) throw new Error("Refusing non-test Odoo host");
  const r = await fetch(url, { method: "POST", redirect: "error", body: JSON.stringify({ context: { allowed_company_ids: [1] }, ...body }),
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-test-12102026" } });
  const t = await r.text(); if (!r.ok) throw new Error(`${model}.${method} ${r.status}: ${t.slice(0, 200)}`); return JSON.parse(t);
}
if (await odoo("ir.config_parameter", "get_param", { key: "database.uuid" }) !== UUID) throw new Error("Unexpected Odoo database");
const [type] = await odoo("appointment.type", "search_read", { domain: [["name", "=", "TNGO instructor session (test)"]], fields: ["id", "resource_ids", "schedule_based_on"], limit: 1 });
if (type?.schedule_based_on !== "resources" || !type.resource_ids?.length) throw new Error("QA appointment type missing; run the [odoo-shop] setup job");
process.stdout.write(`${type.id} ${type.resource_ids[0]}`);

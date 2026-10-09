// Read-only probe of the Odoo TEST copy. Refuses any other host (the same key
// also works on live Odoo, so the host is pinned and checked on every call).
// Env: TEST_ODOO_API_KEY
const HOST = "tngo-tv-qa-20261009.odoo.com";
const ORIGIN = `https://${HOST}`;
const EXPECTED_UUID = "7b5caf59-f1b2-4360-ad45-d40e02741794";
const key = process.env.TEST_ODOO_API_KEY?.trim();
if (!key) throw new Error("TEST_ODOO_API_KEY missing");

export async function json2(model, method, body = {}) {
  const url = new URL(`/json/2/${model}/${method}`, ORIGIN);
  if (url.host !== HOST) throw new Error("Refusing non-test Odoo host");
  const response = await fetch(url, { method: "POST", redirect: "error",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-qa-20261009" },
    body: JSON.stringify(body) });
  const text = await response.text();
  if (!response.ok) throw new Error(`${model}.${method} HTTP ${response.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

const out = {};
try {
  out.uuid = await json2("ir.config_parameter", "get_param", { key: "database.uuid" });
  if (out.uuid !== EXPECTED_UUID) throw new Error(`Unexpected database ${out.uuid}`);
  out.expiration = await json2("ir.config_parameter", "get_param", { key: "database.expiration_date" });
  out.expirationReason = await json2("ir.config_parameter", "get_param", { key: "database.expiration_reason" });
  out.version = (await (await fetch(`${ORIGIN}/web/webclient/version_info`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()).result?.server_version;
  const companies = await json2("res.company", "search_read", { domain: [], fields: ["id", "name"], limit: 10 });
  out.companies = companies.map(c => `${c.id}:${c.name}`);
  out.mailServers = await json2("ir.mail_server", "search_count", { domain: [["active", "=", true]] });
  out.activeCrons = await json2("ir.cron", "search_count", { domain: [["active", "=", true]] });
  out.result = "PASS";
} catch (error) {
  out.result = "FAIL";
  out.error = String(error.message ?? error).slice(0, 400);
  process.exitCode = 1;
}
console.log("ODOO_PROBE " + JSON.stringify(out));

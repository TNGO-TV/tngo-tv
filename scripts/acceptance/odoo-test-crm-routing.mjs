// Prints the enquiry routing receipt for the isolated test site, read from the Odoo
// TEST copy: each TNGO enquiry route -> its CRM team and that team's first open stage.
// Read-only. Env: TEST_ODOO_API_KEY
const HOST = "tngo-tv-test-12102026.odoo.com", UUID = "6321c716-9d7d-4ff7-beaa-c5753b20bdae";
const key = process.env.TEST_ODOO_API_KEY?.trim();
if (!key) throw new Error("TEST_ODOO_API_KEY missing");
async function odoo(model, method, body) {
  const url = new URL(`/json/2/${model}/${method}`, `https://${HOST}`);
  if (url.host !== HOST) throw new Error("Refusing non-test Odoo host");
  const response = await fetch(url, { method: "POST", redirect: "error", body: JSON.stringify({ context: { allowed_company_ids: [1] }, ...body }),
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-odoo-database": "tngo-tv-test-12102026" } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${model}.${method} ${response.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}
if (await odoo("ir.config_parameter", "get_param", { key: "database.uuid" }) !== UUID) throw new Error("Unexpected Odoo database");
const teams = { "tngo.creator": "Creator Partnerships", "tngo.teaching": "Teaching Partners", "tngo.advertising": "Advertising & Sponsorships", "tngo.brand": "Advertising & Sponsorships" };
const stages = await odoo("crm.stage", "search_read", { domain: [["is_won", "=", false]], fields: ["id", "sequence", "team_ids"], order: "sequence asc, id asc", limit: 50 });
const routes = [];
for (const [routeId, name] of Object.entries(teams)) {
  const [team] = await odoo("crm.team", "search_read", { domain: [["name", "=", name], ["company_id", "in", [1, false]]], fields: ["id"], limit: 1 });
  if (!team) throw new Error("CRM team missing: " + name);
  const stage = stages.find(s => !s.team_ids?.length || s.team_ids.includes(team.id));
  if (!stage) throw new Error("No open CRM stage for " + name);
  routes.push({ routeId, teamId: team.id, stageId: stage.id });
}
const evidence = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([UUID, routes]))))).map(b => b.toString(16).padStart(2, "0")).join("");
process.stdout.write(JSON.stringify({ schemaVersion: 1, companyId: 1, bridgeContract: "tngo-symbolic-routes-v1", verifiedAt: new Date(Date.now() - 1000).toISOString(), evidenceSha256: evidence, routes }));

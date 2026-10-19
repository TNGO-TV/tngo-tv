import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("schema map lists Academy models and Mux custom fields", async () => {
  const schema = await readFile("lib/server/odoo/schema.ts", "utf8");
  for (const model of [
    "slide.channel",
    "slide.slide",
    "slide.channel.partner",
    "res.partner",
    "crm.lead",
    "crm.team",
    "crm.stage",
    "sale.order",
    "payment.transaction",
  ]) {
    assert.match(schema, new RegExp(`"${model.replace(".", "\\.")}"`));
  }
  assert.match(schema, /x_mux_playback_id/);
  assert.match(schema, /x_mux_asset_id/);
  assert.match(schema, /team_ids/);
});

test("config map documents Instructors and Academy stages and company", async () => {
  const config = await readFile("lib/server/odoo/config.ts", "utf8");
  assert.match(config, /companyId/);
  assert.match(config, /TNGo Media/);
  assert.match(config, /instructorsTeamName/);
  assert.match(config, /academyTeamName/);
  assert.match(config, /New Enquiry/);
  assert.match(config, /Instructor Fit Review/);
  assert.match(config, /Course Proposal/);
  assert.match(config, /Agreement Review/);
  assert.match(config, /sharedStagesSalesTeamName/);
  assert.match(config, /ACADEMY_ODOO_ALLOW_LIVE/);
  assert.match(config, /ACADEMY_ODOO_LIVE_REFUSED/);
  // Stage names for Academy pipeline
  assert.match(config, /Enrolled/);
  assert.match(config, /name: "Lost"/);
});

test("transport stays test-pinned and refuses live by default", async () => {
  const transport = await readFile("lib/server/odoo-test-copy.ts", "utf8");
  assert.match(transport, /tngo-tv-test-12102026\.odoo\.com/);
  assert.match(transport, /redirect:\s*"manual"/);
  assert.match(transport, /tngo-tv\.odoo\.com/);
  assert.match(transport, /allowed_company_ids/);
  assert.match(transport, /academyOdooAllowLive/);
});

test("partners and sales stamp company via academyCompanyVals", async () => {
  const partners = await readFile("lib/server/odoo/partners.ts", "utf8");
  const sales = await readFile("lib/server/odoo/sales.ts", "utf8");
  const crm = await readFile("lib/server/odoo/crm.ts", "utf8");
  assert.match(partners, /academyCompanyVals/);
  assert.match(sales, /academyCompanyVals/);
  assert.match(crm, /academyCompanyVals/);
  assert.match(crm, /team_ids", "in"/);
});

test("cache invalidation webhook is token-guarded", async () => {
  const route = await readFile("app/api/academy/odoo/invalidate-cache/route.ts", "utf8");
  assert.match(route, /ACADEMY_ODOO_WEBHOOK_TOKEN/);
  assert.match(route, /unauthorized/);
  assert.match(route, /invalidateCatalogueCache/);
});

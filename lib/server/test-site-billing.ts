// Isolated test site only (TNGO_ENVIRONMENT=test on its exact workers.dev origin):
// Creator invoices are recorded in the pinned Odoo test copy. Production is never configured here.
import { env } from "cloudflare:workers";
import { TEST_CUSTOMER_ORIGIN } from "./clerk-customer";
import { ODOO_TEST_COPY, createOdooClaims, createPinnedOdooCall } from "./merchandise-stripe-odoo";
import { createCreatorStripeOdooBilling } from "./creator-stripe-odoo";

export function workerSettings(): Record<string, string | undefined> {
  // Unit-test harnesses load modules without the Worker environment.
  try { return env as unknown as Record<string, string | undefined>; } catch { return {}; }
}
export function testSiteCreatorBilling(settings: Record<string, string | undefined>, origin: string, db: D1Database | D1DatabaseSession) {
  if (settings.TNGO_ENVIRONMENT !== "test" || origin !== TEST_CUSTOMER_ORIGIN) return undefined;
  const apiKey = settings.ODOO_TEST_COPY_API_KEY?.trim() ?? "";
  const pricelistId = Number(settings.TNGO_SHOP_ODOO_PRICELIST_ID), journalId = Number(settings.TNGO_SHOP_ODOO_JOURNAL_ID);
  if (!apiKey || ![pricelistId, journalId].every(value => Number.isSafeInteger(value) && value > 0)) return undefined;
  return createCreatorStripeOdooBilling({ db, call: createPinnedOdooCall({ ...ODOO_TEST_COPY, apiKey }), pricelistId, journalId, claim: createOdooClaims(db) });
}

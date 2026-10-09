// Isolated test site only (TNGO_ENVIRONMENT=test on its exact workers.dev origin):
// Creator invoices are recorded in the pinned Odoo test copy. Production is never configured here.
import { env } from "cloudflare:workers";
import { TEST_CUSTOMER_ORIGIN } from "./clerk-customer";
import { ODOO_TEST_COPY, createOdooClaims, createPinnedOdooCall, createShopStripe } from "./merchandise-stripe-odoo";
import { createSponsorBilling } from "./sponsor-billing";
import { createCreatorStripeOdooBilling } from "./creator-stripe-odoo";
import { createOdooEnquiryCrm } from "./odoo-enquiry-crm";
import { createOdooNewsletterMailing } from "./odoo-newsletter-mailing";
import type { TngoEnquiryRouting } from "./tngo-enquiry-routing";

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

/** Test site only: routed enquiries go straight into the Odoo test copy's CRM. */
export function testSiteEnquiryCrm(settings: Record<string, string | undefined>, origin: string, db: D1Database | D1DatabaseSession, routing: TngoEnquiryRouting | null) {
  if (settings.TNGO_ENVIRONMENT !== "test" || origin !== TEST_CUSTOMER_ORIGIN || !routing) return undefined;
  const apiKey = settings.ODOO_TEST_COPY_API_KEY?.trim() ?? "";
  if (!apiKey) return undefined;
  return createOdooEnquiryCrm({ db, call: createPinnedOdooCall({ ...ODOO_TEST_COPY, apiKey }), routing, claim: createOdooClaims(db) });
}

/** Test site only: newsletter preferences go straight into the Odoo test copy's mailing list. */
export function testSiteNewsletterMailing(settings: Record<string, string | undefined>, origin: string, db: D1Database | D1DatabaseSession) {
  if (settings.TNGO_ENVIRONMENT !== "test" || origin !== TEST_CUSTOMER_ORIGIN) return undefined;
  const apiKey = settings.ODOO_TEST_COPY_API_KEY?.trim() ?? "";
  if (!apiKey) return undefined;
  return createOdooNewsletterMailing({ db, call: createPinnedOdooCall({ ...ODOO_TEST_COPY, apiKey }), claim: createOdooClaims(db), listName: "TNGO newsletter (test)" });
}

/** Test site only: owner bills sponsors in Odoo; sponsors pay with Stripe (test). */
export function testSiteSponsorBilling(settings: Record<string, string | undefined>, origin: string, db: D1Database | D1DatabaseSession) {
  if (settings.TNGO_ENVIRONMENT !== "test" || origin !== TEST_CUSTOMER_ORIGIN) return undefined;
  const apiKey = settings.ODOO_TEST_COPY_API_KEY?.trim() ?? "", stripeKey = settings.STRIPE_TEST_SECRET_KEY?.trim() ?? "";
  const pricelistId = Number(settings.TNGO_SHOP_ODOO_PRICELIST_ID), journalId = Number(settings.TNGO_SHOP_ODOO_JOURNAL_ID);
  if (!apiKey || !/^(?:sk|rk)_test_/.test(stripeKey) || ![pricelistId, journalId].every(value => Number.isSafeInteger(value) && value > 0)) return undefined;
  return createSponsorBilling({ db, call: createPinnedOdooCall({ ...ODOO_TEST_COPY, apiKey }), stripe: createShopStripe(stripeKey), claim: createOdooClaims(db), pricelistId, journalId, returnOrigin: origin });
}

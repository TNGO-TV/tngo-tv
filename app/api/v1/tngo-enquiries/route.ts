import { env } from "cloudflare:workers";
import { TNGO_ADVERTISING_ENQUIRY_ROUTE, TNGO_ENQUIRY_LIMITS, TNGO_ENQUIRY_ROUTES } from "../../../../lib/domain/tngo-enquiries";
import { tngoEnquiryIntakeAvailable, submitTngoEnquiry } from "../../../../lib/server/tngo-enquiries";
import { parseTngoEnquiryRouting } from "../../../../lib/server/tngo-enquiry-routing";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";
import { getD1 } from "../../../../db";
import { testSiteEnquiryCrm, workerSettings } from "../../../../lib/server/test-site-billing";

export async function GET() {
  const routing = parseTngoEnquiryRouting(env.TNGO_ODOO_CRM_ROUTES_JSON);
  const ready = env.TNGO_ODOO_CRM_INTAKE_ENABLED === "true" && !!routing && await tngoEnquiryIntakeAvailable();
  const routes = TNGO_ENQUIRY_ROUTES.map(route => ({ ...route, available: ready && !!routing?.routes.some(item => item.routeId === route.id) }));
  return Response.json({ available: routes.some(route => route.available), route: TNGO_ADVERTISING_ENQUIRY_ROUTE, routes, limits: TNGO_ENQUIRY_LIMITS }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (env.TNGO_ODOO_CRM_INTAKE_ENABLED !== "true" || !await tngoEnquiryIntakeAvailable()) {
    return apiError("ENQUIRY_UNAVAILABLE", "TNGo enquiries are not available at the moment.", 503);
  }
  const routing = parseTngoEnquiryRouting(env.TNGO_ODOO_CRM_ROUTES_JSON);
  const response = await submitTngoEnquiry(request, routing);
  // Test site only: deliver to the Odoo test copy's CRM now. Delivery problems never fail the submission;
  // undelivered enquiries stay queued and go on the next submission.
  if (response.ok) {
    try {
      const crm = testSiteEnquiryCrm(workerSettings(), new URL(request.url).origin, getD1().withSession("first-primary"), routing);
      if (crm) await crm.deliverPending();
    } catch { /* never fails the accepted enquiry */ }
  }
  return response;
}

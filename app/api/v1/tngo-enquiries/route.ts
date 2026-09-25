import { env } from "cloudflare:workers";
import { TNGO_ADVERTISING_ENQUIRY_ROUTE, TNGO_ENQUIRY_LIMITS } from "../../../../lib/domain/tngo-enquiries";
import { tngoEnquiryIntakeAvailable, submitTngoEnquiry } from "../../../../lib/server/tngo-enquiries";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";

export async function GET() {
  const available = env.TNGO_ODOO_CRM_INTAKE_ENABLED === "true" && await tngoEnquiryIntakeAvailable();
  return Response.json({ available, route: TNGO_ADVERTISING_ENQUIRY_ROUTE, limits: TNGO_ENQUIRY_LIMITS }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (env.TNGO_ODOO_CRM_INTAKE_ENABLED !== "true" || !await tngoEnquiryIntakeAvailable()) {
    return apiError("ENQUIRY_UNAVAILABLE", "TNGo enquiries are not available at the moment.", 503);
  }
  return submitTngoEnquiry(request);
}

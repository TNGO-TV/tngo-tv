import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { creatorSignupMode } from "../../../../lib/domain/creator-signup";
import { getSelfServeCreatorProvisioner, submitCreatorOnboarding } from "../../../../lib/server/creator-onboarding";
import { submitTngoEnquiry, tngoEnquiryIntakeAvailable } from "../../../../lib/server/tngo-enquiries";
import { parseTngoEnquiryRouting } from "../../../../lib/server/tngo-enquiry-routing";
import { actorEmail, actorUserId, requireSameOrigin } from "../../../../lib/server/request";
import { testSiteEnquiryCrm, workerSettings } from "../../../../lib/server/test-site-billing";

export async function GET() {
  return Response.json({ mode: creatorSignupMode(env.CREATOR_SIGNUP_MODE) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const routing = parseTngoEnquiryRouting(env.TNGO_ODOO_CRM_ROUTES_JSON);
  const response = await submitCreatorOnboarding(request, {
    mode: creatorSignupMode(env.CREATOR_SIGNUP_MODE),
    account: { email: actorEmail(request), accountUserId: actorUserId(request) },
    available: async () => env.TNGO_ODOO_CRM_INTAKE_ENABLED === "true" && !!routing && await tngoEnquiryIntakeAvailable(),
    submitEnquiry: forward => submitTngoEnquiry(forward, routing),
    provisioner: getSelfServeCreatorProvisioner(),
  });
  if (response.ok) {
    // Same as the enquiry route: test-site CRM delivery never fails an accepted submission.
    try {
      const crm = testSiteEnquiryCrm(workerSettings(), new URL(request.url).origin, getD1().withSession("first-primary"), routing);
      if (crm) await crm.deliverPending();
    } catch { /* queued for the next delivery */ }
  }
  return response;
}

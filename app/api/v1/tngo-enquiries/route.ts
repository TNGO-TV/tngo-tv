import { verifyTurnstile } from "../../../../lib/server/turnstile";
import {
  TNGO_ADVERTISING_ENQUIRY_ROUTE,
  TNGO_ENQUIRY_LIMITS,
  TNGO_ENQUIRY_ROUTES,
} from "../../../../lib/domain/tngo-enquiries";
import {
  tngoEnquiryIntakeAvailable,
  submitTngoEnquiry,
} from "../../../../lib/server/tngo-enquiries";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";

export async function GET() {
  const ready = await tngoEnquiryIntakeAvailable();
  const routes = TNGO_ENQUIRY_ROUTES.map((route) => ({ ...route, available: ready }));
  return Response.json(
    {
      available: ready,
      route: TNGO_ADVERTISING_ENQUIRY_ROUTE,
      routes,
      limits: TNGO_ENQUIRY_LIMITS,
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  if (process.env.TURNSTILE_SECRET_KEY) {
    const denied = await verifyTurnstile(request, "enquire");
    if (denied) return denied;
  }
  if (!(await tngoEnquiryIntakeAvailable())) {
    return apiError("ENQUIRY_UNAVAILABLE", "TNGo enquiries are not available at the moment.", 503);
  }
  return submitTngoEnquiry(request);
}

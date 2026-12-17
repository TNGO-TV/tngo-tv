import { verifyTurnstile } from "../../../../lib/server/turnstile";
import { requireSameOrigin } from "../../../../lib/server/request";
import { submitCreatorApplication } from "../../../../lib/server/creator-onboarding-applications";
export async function GET() {
  return Response.json({ mode: "apply" }, { headers: { "cache-control": "no-store" } });
}
export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const denied = await verifyTurnstile(request, "creator_application");
  if (denied) return denied;
  return submitCreatorApplication(request);
}

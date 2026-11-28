import { submitCreatorApplication } from "../../../../lib/server/creator-onboarding-applications";
export async function GET() {
  return Response.json({ mode: "apply" }, { headers: { "cache-control": "no-store" } });
}
export const POST = submitCreatorApplication;

import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { logError } from "../../../../lib/server/log";
import { listBrandOnboardingPacks } from "../../../../lib/server/brand-onboarding-packs";

export async function GET(request: Request) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: false });
    if (auth.response) return auth.response;
    const packs = await listBrandOnboardingPacks(getD1().withSession("first-primary"));
    return Response.json(
      { packs },
      { headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } },
    );
  } catch (error) {
    logError("studio.brand_packs.list", error, { request, status: 500 });
    return Response.json({ error: "UNAVAILABLE" }, { status: 500 });
  }
}

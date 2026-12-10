import { getD1 } from "../../../../../../db";
import { requireStudioOwner } from "../../../../../../lib/server/studio";
import { readJsonBody } from "../../../../../../lib/server/json-body";
import { logError } from "../../../../../../lib/server/log";
import {
  BrandPackError,
  publishBrandOnboardingPack,
} from "../../../../../../lib/server/brand-onboarding-packs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: true });
    if (auth.response) return auth.response;
    const { id } = await params;
    const body = (await readJsonBody(request, 4096).catch(() => ({}))) as Record<string, unknown>;
    const result = await publishBrandOnboardingPack(
      id,
      { publishProducts: Boolean(body?.publishProducts) },
      getD1().withSession("first-primary"),
    );
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    if (error instanceof BrandPackError) {
      return Response.json({ error: error.code }, { status: error.status });
    }
    logError("studio.brand_packs.publish", error, { request, status: 500 });
    return Response.json({ error: "PUBLISH_UNAVAILABLE" }, { status: 500 });
  }
}

import { env } from "cloudflare:workers";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { testModeAttestation } from "../../../../lib/domain/test-mode-attestation.mjs";

/** Read-only, existing verified owner session; no token/account/setup writes. */
export async function GET(request: Request) {
  const headers = { "cache-control": "private, no-store", "vary": "Cookie, Authorization" };
  try {
    if (!["https://tngotv.com", "https://tngo-tv-test.zenas-capetown.workers.dev"].includes(new URL(request.url).origin)) {
      return Response.json({ error: "NOT_FOUND" }, { status: 404, headers });
    }
    // Do not let a direct caller use the legacy identity-header fallback.
    const context = getCustomerContext();
    if (!context?.user || !context.canUseOwnerMembership) {
      return Response.json({ error: "STUDIO_OWNER_REQUIRED" }, { status: 403, headers });
    }
    const auth = await requireStudioOwner(request);
    if (auth.response) return new Response(auth.response.body, { status: auth.response.status, headers });
    const receipt = testModeAttestation(env);
    return Response.json(receipt, { status: receipt.safe ? 200 : 409, headers });
  } catch {
    return Response.json({ error: "TEST_MODE_UNAVAILABLE" }, { status: 503, headers });
  }
}

import { loadMediaReviewPayload } from "../../../../lib/server/media-review";
import { requireStudioOwner } from "../../../../lib/server/studio";

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const payload = await loadMediaReviewPayload(auth.organizationId);
  return Response.json(payload, { headers: { "cache-control": "no-store" } });
}

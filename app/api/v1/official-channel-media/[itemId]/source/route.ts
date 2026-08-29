import { apiError } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ itemId: string }> };

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;

  void auth;
  void (await context.params);
  return apiError(
    "SOURCE_ROUTE_RETIRED",
    "Official media now opens only inside the TNGO player.",
    410,
  );
}

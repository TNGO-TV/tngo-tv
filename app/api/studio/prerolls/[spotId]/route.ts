import { validatePrerollInput } from "../../../../../lib/domain/prerolls";
import { updatePreroll } from "../../../../../lib/server/prerolls";
import { apiError } from "../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../lib/server/studio";
import { prerollFailure, readPrerollBody } from "../../../../../lib/server/prerolls-http";

export async function PATCH(request: Request, context: { params: Promise<{ spotId: string }> }) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const body = await readPrerollBody(request);
    const validated = validatePrerollInput(body);
    if (!validated.value) return apiError("INVALID_PREROLL", validated.error);
    const version = await updatePreroll(
      (await context.params).spotId,
      validated.value,
      body.expectedVersion,
      auth.actor,
    );
    return Response.json({ version }, { headers: { "cache-control": "private, no-store" } });
  } catch (reason) {
    return prerollFailure(request, reason, "studio.prerolls.update");
  }
}

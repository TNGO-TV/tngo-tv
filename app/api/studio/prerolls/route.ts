import { validatePrerollInput } from "../../../../lib/domain/prerolls";
import { createPreroll, listPrerolls } from "../../../../lib/server/prerolls";
import { prerollFailure, readPrerollBody } from "../../../../lib/server/prerolls-http";
import { apiError } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";

const headers = { "cache-control": "private, no-store" };

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(await listPrerolls(), { headers });
  } catch (reason) {
    return prerollFailure(request, reason, "studio.prerolls.list");
  }
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const validated = validatePrerollInput(await readPrerollBody(request));
    if (!validated.value) return apiError("INVALID_PREROLL", validated.error);
    const id = await createPreroll(validated.value, auth.actor);
    return Response.json({ id }, { status: 201, headers });
  } catch (reason) {
    return prerollFailure(request, reason, "studio.prerolls.create");
  }
}

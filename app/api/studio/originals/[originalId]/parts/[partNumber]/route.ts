import { existingOriginalAccess } from "../../../../../../../lib/server/media-original-access";
import { uploadOriginalPart } from "../../../../../../../lib/server/media-originals";
import { brandStudioError } from "../../../../../../../lib/server/brand-studio";
type Context = { params: Promise<{ originalId: string; partNumber: string }> };
export async function PUT(request: Request, context: Context) {
  try {
    const { originalId, partNumber } = await context.params;
    const auth = await existingOriginalAccess(request, originalId);
    if (auth.response) return auth.response;
    return Response.json(
      await uploadOriginalPart(originalId, auth.scope, Number(partNumber), request),
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return brandStudioError(error);
  }
}

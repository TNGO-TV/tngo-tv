import { existingOriginalAccess } from "../../../../../lib/server/media-original-access";
import { originalView, verifyOriginal } from "../../../../../lib/server/media-originals";
import { brandStudioError } from "../../../../../lib/server/brand-studio";
type Context = { params: Promise<{ originalId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const { originalId } = await context.params;
    const auth = await existingOriginalAccess(request, originalId);
    if (auth.response) return auth.response;
    return Response.json(
      { upload: await originalView(auth.upload) },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return brandStudioError(error);
  }
}
export async function POST(request: Request, context: Context) {
  try {
    const { originalId } = await context.params;
    const auth = await existingOriginalAccess(request, originalId);
    if (auth.response) return auth.response;
    return Response.json(
      { upload: await verifyOriginal(originalId, auth.scope) },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return brandStudioError(error);
  }
}

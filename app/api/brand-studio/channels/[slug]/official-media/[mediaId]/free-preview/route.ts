import { logError } from "../../../../../../../../lib/server/log";
import {
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../../../lib/server/brand-studio";
import { getFreePreview, setFreePreview } from "../../../../../../../../lib/server/free-previews";

type Context = { params: Promise<{ slug: string; mediaId: string }> };
const headers = { "cache-control": "private, no-store" };

function failure(request: Request, reason: unknown, scope: string) {
  const response = brandStudioError(reason);
  if (
    response.status >= 500 &&
    !request.signal.aborted &&
    !(reason instanceof Error && reason.name === "AbortError")
  )
    logError(scope, reason, { request, status: response.status });
  return response;
}

export async function GET(request: Request, context: Context) {
  const { slug, mediaId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_viewer");
  if (auth.response) return auth.response;
  try {
    return Response.json(await getFreePreview(auth.channel.id, auth.channel.channelType, mediaId), {
      headers,
    });
  } catch (reason) {
    return failure(request, reason, "studio.official-media.free-preview-get");
  }
}

/** Marks or unmarks one of the channel's short videos as a trailer or teaser. */
export async function PUT(request: Request, context: Context) {
  const { slug, mediaId } = await context.params;
  const auth = await requireBrandChannel(request, slug, "brand_editor", { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const input = await readBoundedJson<{ freePreview?: unknown }>(request);
    return Response.json(
      await setFreePreview(
        auth.channel.id,
        auth.channel.channelType,
        mediaId,
        auth.principal.actor,
        input?.freePreview,
      ),
      { headers },
    );
  } catch (reason) {
    return failure(request, reason, "studio.official-media.free-preview-put");
  }
}

import { logError } from "../../../../../../lib/server/log";
import { env } from "cloudflare:workers";
import {
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
  BrandStudioInputError,
} from "../../../../../../lib/server/brand-studio";
import { createStudioMux } from "../../../../../../lib/server/studio-mux";
import {
  listStudioMuxUploads,
  startStudioMuxUpload,
} from "../../../../../../lib/server/studio-mux-uploads";
import { muxPlaybackConfigured } from "../../../../../../lib/server/mux-playback";
type Context = { params: Promise<{ slug: string }> };
const provider = () =>
  createStudioMux({ tokenId: env.MUX_TOKEN_ID, tokenSecret: env.MUX_TOKEN_SECRET });
export async function POST(request: Request, context: Context) {
  const auth = await requireBrandChannel(request, (await context.params).slug, "brand_editor", {
    sameOrigin: true,
  });
  if (auth.response) return auth.response;
  try {
    if (!env.MUX_TOKEN_ID || !env.MUX_TOKEN_SECRET || !muxPlaybackConfigured())
      throw new BrandStudioInputError("MUX_UPLOAD_UNAVAILABLE", "Upload unavailable.", 503);
    const body = await readBoundedJson<Record<string, unknown>>(request, 16384);
    return Response.json(
      { upload: await startStudioMuxUpload(auth, request, body, provider()) },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.mux-uploads.post", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
export async function GET(request: Request, context: Context) {
  const auth = await requireBrandChannel(request, (await context.params).slug);
  if (auth.response) return auth.response;
  try {
    return Response.json(
      { uploads: await listStudioMuxUploads(auth, provider()) },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.mux-uploads.get", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}

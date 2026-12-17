import { logError } from "../../../../../../lib/server/log";
import { env } from "cloudflare:workers";
import {
  brandStudioError,
  readBoundedJson,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";
import {
  listStudioCaptions,
  saveStudioCaptions,
} from "../../../../../../lib/server/studio-captions";
import { createStudioCaptionProvider } from "../../../../../../lib/server/studio-mux-captions";
type Context = { params: Promise<{ slug: string }> };
const provider = () =>
  env.MUX_TOKEN_ID && env.MUX_TOKEN_SECRET
    ? createStudioCaptionProvider({ tokenId: env.MUX_TOKEN_ID, tokenSecret: env.MUX_TOKEN_SECRET })
    : undefined;
const headers = { "cache-control": "private, no-store" };
export async function GET(request: Request, context: Context) {
  const auth = await requireBrandChannel(request, (await context.params).slug);
  if (auth.response) return auth.response;
  try {
    const items = await listStudioCaptions(
      auth,
      provider(),
      new URL(request.url).searchParams.get("cursor"),
    );
    return Response.json({ items, nextCursor: items.nextCursor }, { headers });
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("studio.captions.get", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
export async function POST(request: Request, context: Context) {
  const auth = await requireBrandChannel(request, (await context.params).slug, "brand_admin", {
    sameOrigin: true,
  });
  if (auth.response) return auth.response;
  try {
    return Response.json(
      await saveStudioCaptions(
        auth,
        await readBoundedJson<Record<string, unknown>>(request, 64000),
        provider(),
      ),
      { headers },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("studio.captions.post", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}

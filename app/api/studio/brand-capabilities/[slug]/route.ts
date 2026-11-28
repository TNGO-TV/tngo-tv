import { logError } from "../../../../../lib/server/log";
import { requireStudioOwner } from "../../../../../lib/server/studio";
import { brandStudioError, readBoundedJson } from "../../../../../lib/server/brand-studio";
import {
  getBrandCapabilitiesBySlug,
  setBrandCapabilities,
} from "../../../../../lib/server/brand-capabilities";
type Context = { params: Promise<{ slug: string }> };
const headers = { "cache-control": "private, no-store" };
export async function GET(request: Request, context: Context) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(
      { capabilities: await getBrandCapabilitiesBySlug((await context.params).slug) },
      { headers },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.brand-capabilities.get", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
export async function PATCH(request: Request, context: Context) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const input = await readBoundedJson(request);
    return Response.json(
      {
        capabilities: await setBrandCapabilities(
          (await context.params).slug,
          auth.actor,
          request,
          input,
        ),
      },
      { headers },
    );
  } catch (error) {
    const failureResponse = brandStudioError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.brand-capabilities.patch", error, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}

import { logError } from "../../../../lib/server/log";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { homepageWorkspace, mutateHomepage } from "../../../../lib/server/homepage";
import { HomepageInputError } from "../../../../lib/domain/homepage-validation";
import { apiError } from "../../../../lib/server/request";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(await homepageWorkspace(), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    if (
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.homepage.get", error, { request, status: 503 });
    return apiError(
      "HOMEPAGE_UNAVAILABLE",
      "The homepage workspace could not load. Please retry.",
      503,
    );
  }
}
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    if (!request.headers.get("content-type")?.includes("application/json"))
      return apiError("INVALID_CONTENT_TYPE", "Send a JSON document.", 415);
    if (Number(request.headers.get("content-length") ?? 0) > 160000)
      return apiError("CONTENT_TOO_LARGE", "The homepage draft is too large.", 413);
    const reader = request.body?.getReader();
    if (!reader) return apiError("BODY_REQUIRED", "A draft is required.");
    const parts: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const r = await reader.read();
      if (r.done) break;
      size += r.value.byteLength;
      if (size > 160000) {
        await reader.cancel();
        return apiError("CONTENT_TOO_LARGE", "The homepage draft is too large.", 413);
      }
      parts.push(r.value);
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const p of parts) {
      bytes.set(p, at);
      at += p.length;
    }
    const input = JSON.parse(new TextDecoder().decode(bytes));
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new HomepageInputError("Invalid homepage request.");
    return Response.json(await mutateHomepage(input, auth.actor), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof HomepageInputError) {
      if (
        e.status >= 500 &&
        !request.signal.aborted &&
        !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
      )
        logError("studio.homepage.post", e, { request, status: e.status });
      return apiError("HOMEPAGE_INPUT", e.message, e.status);
    }
    if (e instanceof SyntaxError) return apiError("INVALID_JSON", "The draft could not be read.");
    if (
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("studio.homepage.post", e, { request, status: 503 });
    return apiError(
      "HOMEPAGE_SAVE_FAILED",
      "Your draft could not be saved. Keep this page open and retry.",
      503,
    );
  }
}

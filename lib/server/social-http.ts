import { logError } from "./log";
import { SocialError } from "../domain/social";
export async function socialJson(request: Request, max = 32768): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new SocialError("JSON_REQUIRED", 415);
  const bytes = await boundedBody(request, max);
  let value;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new SocialError("INVALID_JSON");
  }
  if (!value || Array.isArray(value) || typeof value !== "object")
    throw new SocialError("INVALID_JSON");
  return value;
}
export async function boundedBody(request: Request, max: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new SocialError("BODY_REQUIRED");
  let size = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new SocialError("UPLOAD_TOO_LARGE", 413);
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let i = 0;
  for (const c of chunks) {
    all.set(c, i);
    i += c.length;
  }
  return all;
}
export async function socialReply(action: () => Promise<unknown>, status = 200, request?: Request) {
  try {
    return Response.json(await action(), {
      status,
      headers: { "cache-control": "private, no-store" },
    });
  } catch (e) {
    const failureStatus = e instanceof SocialError ? e.status : 503;
    if (
      failureStatus >= 500 &&
      !request?.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    ) {
      logError("public.social.request", e, { request, status: failureStatus });
    }
    if (e instanceof SocialError)
      return Response.json(
        { error: e.code },
        { status: e.status, headers: { "cache-control": "no-store" } },
      );
    return Response.json(
      { error: "SOCIAL_UNAVAILABLE" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}

import { logError } from "./log";
import { PrerollError } from "./prerolls";
import { apiError } from "./request";

export function prerollFailure(request: Request, reason: unknown, scope: string) {
  if (reason instanceof PrerollError) return apiError(reason.code, reason.message, reason.status);
  if (!request.signal.aborted && !(reason instanceof Error && reason.name === "AbortError"))
    logError(scope, reason, { request, status: 500 });
  return apiError("PREROLL_UNAVAILABLE", "Pre-rolls are unavailable right now.", 500);
}

export async function readPrerollBody(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new PrerollError("INVALID_JSON", "The request body must be a JSON object.");
  return body;
}

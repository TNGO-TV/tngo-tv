import { SocialError } from "../domain/social";
import { ShowError } from "./live-shows";
import { logError } from "./log";
import { apiError } from "./request";

/** Runs a show route: known refusals answer in words, anything else is logged and answers 503. */
export async function showReply(
  request: Request,
  scope: string,
  run: () => Promise<Response>,
): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ShowError) return apiError(error.code, error.message, error.status);
    if (error instanceof SocialError)
      return apiError(
        error.code,
        error.code === "RATE_LIMITED"
          ? "You're sending messages quickly. Wait a minute and try again."
          : "Your TNGO profile can't send this.",
        error.status,
      );
    if (error instanceof SyntaxError) return apiError("INVALID_JSON", "Send valid JSON.");
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError(scope, error, { request, status: 503 });
    return apiError("SHOW_UNAVAILABLE", "This isn't available right now. Try again soon.", 503);
  }
}

export const privateJson = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

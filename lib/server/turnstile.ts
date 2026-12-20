import { logError } from "./log";
export async function verifyTurnstile(request: Request, action: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    const host = new URL(request.url).hostname.toLowerCase();
    if (host === "tngo.tv" || host === "shop.tngo.tv")
      return Response.json(
        {
          error: "BOT_CHECK_UNAVAILABLE",
          message: "Verification is temporarily unavailable. Please try again later.",
        },
        { status: 503, headers: { "cache-control": "no-store" } },
      );
    return null;
  }
  const token = request.headers.get("cf-turnstile-response");
  const denied = () =>
    Response.json(
      {
        error: "BOT_CHECK_REQUIRED",
        message: "Please complete the verification and try again.",
      },
      { status: 403, headers: { "cache-control": "no-store" } },
    );
  if (!token || token.length > 2048) return denied();
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(10000),
      redirect: "manual",
    });
    // Do not forward a challenge or secret to a redirect destination. Workers
    // supports manual mode without the fetch_redirect_error compatibility flag.
    if (response.status >= 300 && response.status < 400) return denied();
    if (!response.ok) return denied();
    const result = (await response.json()) as {
      success?: boolean;
      hostname?: string;
      action?: string;
    };
    if (
      result.success === true &&
      result.hostname === new URL(request.url).hostname &&
      result.action === action
    )
      return null;
  } catch (error) {
    logError("turnstile.verify", error, { request, status: 403 });
    return denied();
  }
  return denied();
}

import { logError } from "./log";
import { verifyToken } from "@clerk/backend";
import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "./clerk-configuration";

type SessionEnv = ClerkEnvironment;

function sessionSubject(data: unknown) {
  if (!data || typeof data !== "object" || !("sub" in data)) return "";
  return typeof data.sub === "string" ? data.sub : "";
}

/** Says only whether the Clerk session is valid. The person is not named. */
export async function readMobileSession(request: Request): Promise<{ signedIn: boolean }> {
  const token = /^Bearer\s+(\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!token) return { signedIn: false };
  const settings = env as SessionEnv;
  const config = clerkConfiguration(settings);
  if (!config.enabled) return { signedIn: false };
  if (!config.secretKey.startsWith("sk_live_")) {
    return { signedIn: false };
  }
  try {
    const verified = await verifyToken(token, { secretKey: config.secretKey });
    return { signedIn: /^user_[A-Za-z0-9]+$/.test(sessionSubject(verified)) };
  } catch (error) {
    // Invalid, expired and incorrectly signed tokens are normal signed-out results.
    const reason = (error as { reason?: string } | null)?.reason;
    const providerFailure =
      !reason ||
      [
        "secret-key-invalid",
        "jwk-local-missing",
        "jwk-remote-failed-to-load",
        "jwk-remote-invalid",
        "jwk-failed-to-resolve",
      ].includes(reason);
    if (
      providerFailure &&
      !request.signal.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    ) {
      logError("public.clerk.mobile-session", error, { request });
    }
    return { signedIn: false };
  }
}

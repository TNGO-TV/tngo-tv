import { verifyToken } from "@clerk/backend";
import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "./clerk-configuration";

type SessionEnv = ClerkEnvironment & { TNGO_ENVIRONMENT?: string };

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
  const testSite = settings.TNGO_ENVIRONMENT === "test";
  if (testSite ? !config.secretKey.startsWith("sk_test_") : !config.secretKey.startsWith("sk_live_")) {
    return { signedIn: false };
  }
  try {
    const verified = await verifyToken(token, { secretKey: config.secretKey });
    return { signedIn: /^user_[A-Za-z0-9]+$/.test(sessionSubject(verified.data)) };
  } catch {
    return { signedIn: false };
  }
}

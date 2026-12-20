import { env } from "cloudflare:workers";
import {
  triggerConfiguration,
  verifyTriggerJwt,
  type TriggerEnvironment,
} from "./trigger-customer";
/** Exposes only validity; customer identity and provider tokens remain server-side. */
export async function readMobileSession(request: Request): Promise<{ signedIn: boolean }> {
  const config = triggerConfiguration(env as TriggerEnvironment);
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  return { signedIn: Boolean(config && token && (await verifyTriggerJwt(token, config))) };
}

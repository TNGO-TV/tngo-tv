import { timingSafeEqual } from "node:crypto";

// Dedicated server credentials only. Browser sessions and Odoo API keys are not accepted.
export function validOdooBridgeAuthorization(request: Request, secret: string | undefined) {
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) return false;
  const supplied = request.headers.get("authorization") ?? "";
  if (!/^Bearer [a-f0-9]{64}$/.test(supplied)) return false;
  const encoder = new TextEncoder();
  return timingSafeEqual(encoder.encode(secret), encoder.encode(supplied.slice(7)));
}

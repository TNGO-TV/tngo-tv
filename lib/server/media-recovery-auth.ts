import { timingSafeEqual } from "node:crypto";

export function validRecoveryAuthorization(request: Request, secret: string | undefined) {
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) return false;
  const supplied = request.headers.get("authorization") ?? "";
  if (!/^Bearer [a-f0-9]{64}$/.test(supplied)) return false;
  const encoder = new TextEncoder();
  return timingSafeEqual(encoder.encode(supplied.slice(7)), encoder.encode(secret));
}

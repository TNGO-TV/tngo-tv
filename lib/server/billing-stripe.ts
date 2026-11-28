import { logStripeFailure, requireStripeTestApiKey } from "./stripe-academy";
import { CommerceError } from "../domain/commerce-policy";
/** Credentials stay inside the existing Worker secret binding. */
export async function billingStripe(
  path: string,
  params: Record<string, string>,
  key: string,
): Promise<Record<string, unknown>> {
  if (!/^\/v1\/[A-Za-z0-9_/-]+$/.test(path) || !key || key.length > 200)
    throw new CommerceError("INVALID_STRIPE_REQUEST");
  const response = await fetch("https://api.stripe.com" + path, {
    method: "POST",
    headers: {
      authorization: `Bearer ${requireStripeTestApiKey()}`,
      "content-type": "application/x-www-form-urlencoded",
      "idempotency-key": key,
    },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15000),
  });
  try {
    if (!response.ok) throw new CommerceError("PAYMENT_UNAVAILABLE", 503);
    const data = (await response.json()) as Record<string, unknown>;
    if (data.livemode === true) throw new CommerceError("LIVE_PAYMENT_FORBIDDEN", 503);
    return data;
  } catch (error) {
    if ((error as { status?: number })?.status !== 409) logStripeFailure(response, error);
    throw error;
  }
}
export function stripePaymentUrl(value: unknown) {
  if (typeof value !== "string") throw new CommerceError("PAYMENT_UNAVAILABLE", 503);
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    !["checkout.stripe.com", "invoice.stripe.com", "pay.stripe.com", "connect.stripe.com"].includes(
      u.hostname,
    )
  )
    throw new CommerceError("PAYMENT_UNAVAILABLE", 503);
  return value;
}

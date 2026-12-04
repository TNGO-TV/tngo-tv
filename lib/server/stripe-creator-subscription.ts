import { logError } from "./log";
import {
  accountSiteOrigin,
  logStripeFailure,
  requireStripeTestApiKey,
  stripeTestConfigurationStatus,
} from "./stripe-academy";
import { CommerceError } from "../domain/commerce-policy";
import { applyStripeAdaptivePricing } from "./commerce-currency";
export const CREATOR_SUBSCRIPTION_PLAN_ID = "creator-usd100-monthly-v1";
export const CREATOR_STRIPE_API_VERSION = "2025-06-30.basil";
type ObjectValue = Record<string, unknown>;
export function stripeObject(value: unknown): ObjectValue {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new CommerceError("CREATOR_PROVIDER_INVALID", 502);
  return value as ObjectValue;
}
export function stripeId(value: unknown, prefix: string): string {
  if (
    typeof value !== "string" ||
    !value.startsWith(prefix) ||
    !/^[A-Za-z0-9_]{4,255}$/.test(value)
  )
    throw new CommerceError("CREATOR_PROVIDER_INVALID", 502);
  return value;
}
export function creatorCheckoutUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 4096)
    throw new CommerceError("CREATOR_PROVIDER_INVALID", 502);
  const url = new URL(value);
  if (url.origin !== "https://checkout.stripe.com" || url.username || url.password)
    throw new CommerceError("CREATOR_PROVIDER_INVALID", 502);
  return url.toString();
}
const providerPaths = [
  /^\/v1\/checkout\/sessions(?:\/cs_test_[A-Za-z0-9_]+)?$/,
  /^\/v1\/subscriptions\/sub_[A-Za-z0-9_]+$/,
  /^\/v1\/invoices\/in_[A-Za-z0-9_]+$/,
  /^\/v1\/payment_intents\/pi_[A-Za-z0-9_]+$/,
  /^\/v1\/charges\/ch_[A-Za-z0-9_]+$/,
  /^\/v1\/disputes\/dp_[A-Za-z0-9_]+$/,
  /^\/v1\/invoice_payments\?invoice=in_[A-Za-z0-9_]+&limit=10&status=paid$/,
];
async function request(
  path: string,
  body?: URLSearchParams,
  idempotency?: string,
): Promise<ObjectValue> {
  if (!providerPaths.some((pattern) => pattern.test(path)))
    throw new CommerceError("CREATOR_PROVIDER_PATH_INVALID", 500);
  const key = requireStripeTestApiKey();
  let response: Response;
  try {
    response = await fetch("https://api.stripe.com" + path, {
      method: body ? "POST" : "GET",
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: {
        authorization: "Bearer " + key,
        accept: "application/json",
        "stripe-version": CREATOR_STRIPE_API_VERSION,
        ...(body
          ? { "content-type": "application/x-www-form-urlencoded", "idempotency-key": idempotency! }
          : {}),
      },
    });
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.creator.fetch", error, { status: 503 });
    throw new CommerceError("CREATOR_PROVIDER_UNAVAILABLE", 503);
  }
  try {
    if (!response.ok) throw new CommerceError("CREATOR_PROVIDER_UNAVAILABLE", 503);
    const value = stripeObject(await response.json());
    if (
      path !== "/v1/checkout/sessions" &&
      !path.startsWith("/v1/invoice_payments?") &&
      value.id !== path.split("/").at(-1)
    )
      throw new Error();
    return value;
  } catch (error) {
    logStripeFailure(response, error);
    if (!response.ok) throw error;
    throw new CommerceError("CREATOR_PROVIDER_INVALID", 502);
  }
}
export const retrieveCreatorStripeObject = (path: string) => request(path);
export async function createCreatorStripeCheckout(input: {
  id: string;
  accountUserId: string;
  channelId: string;
  email: string;
}) {
  if (!stripeTestConfigurationStatus().checkoutConfigured)
    throw new CommerceError("CREATOR_CHECKOUT_NOT_CONFIGURED", 503);
  const metadata = {
    tngo_creator_subscription_id: input.id,
    tngo_account_user_id: input.accountUserId,
    tngo_channel_id: input.channelId,
    tngo_organization_id: "org_tngo",
    tngo_company_id: "1",
    tngo_website_id: "1",
    tngo_plan_id: CREATOR_SUBSCRIPTION_PLAN_ID,
  };
  const body = new URLSearchParams({
    mode: "subscription",
    success_url: accountSiteOrigin() + "/account/billing",
    cancel_url: accountSiteOrigin() + "/account/billing",
    client_reference_id: input.id,
    customer_email: input.email,
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": "10000",
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][recurring][interval_count]": "1",
    "line_items[0][price_data][product_data][name]": "TNGo Creator monthly plan",
    "line_items[0][quantity]": "1",
    "payment_method_types[0]": "card",
    "automatic_tax[enabled]": "false",
    allow_promotion_codes: "false",
  });
  for (const [key, value] of Object.entries(metadata)) {
    body.set("metadata[" + key + "]", value);
    body.set("subscription_data[metadata][" + key + "]", value);
  }
  applyStripeAdaptivePricing(body);
  return request("/v1/checkout/sessions", body, "tngo-creator-checkout:" + input.id);
}
export async function cancelCreatorStripeSubscription(subscriptionId: string, localId: string) {
  return request(
    "/v1/subscriptions/" + stripeId(subscriptionId, "sub_"),
    new URLSearchParams({ cancel_at_period_end: "true" }),
    "tngo-creator-cancel:" + localId,
  );
}

import { logError } from "./log";
import { env } from "cloudflare:workers";
import { applyStripeAdaptivePricing } from "./commerce-currency";

const STRIPE_API_ORIGIN = "https://api.stripe.com";
const STRIPE_REQUEST_TIMEOUT_MS = 15_000;
const STRIPE_WEBHOOK_TOLERANCE_SECONDS = 300;
const encoder = new TextEncoder();

export class StripeAcademyError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "StripeAcademyError";
    this.code = code;
    this.status = status;
  }
}

export type StripeTestConfigurationStatus = {
  enabled: boolean;
  apiKeyConfigured: boolean;
  webhookConfigured: boolean;
  checkoutConfigured: boolean;
};

export type StripeTestCheckoutInput = {
  orderId: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  accountUserId: string;
  email: string;
  priceMinor: number;
  currency: "USD";
};

export type StripeTestCheckoutSession = {
  id: string;
  url: string;
  status: string | null;
  payment_status: string | null;
  payment_intent: string | null;
};

type StripeCheckoutSessionEnvelope = {
  id?: unknown;
  object?: unknown;
  url?: unknown;
  status?: unknown;
  livemode?: unknown;
  payment_status?: unknown;
  payment_intent?: unknown;
};

/** Customer-facing site origin for provider return links: tngo.tv, the only TNGO site. */
export function accountSiteOrigin() {
  return "https://tngo.tv";
}

function configuredStripeApiKey() {
  return env.STRIPE_TEST_SECRET_KEY?.trim() ?? "";
}

function configuredStripeWebhookSecret() {
  return env.STRIPE_TEST_WEBHOOK_SECRET?.trim() ?? "";
}

function isStripeTestApiKey(value: string) {
  return /^(?:sk|rk)_test_[A-Za-z0-9_]+$/.test(value);
}

function isStripeLiveApiKey(value: string) {
  return /^(?:sk|rk)_live_/.test(value);
}

function isStripeWebhookSecret(value: string) {
  return /^whsec_[A-Za-z0-9_]+$/.test(value);
}

export function stripeTestConfigurationStatus(): StripeTestConfigurationStatus {
  const enabled = (env.STRIPE_TEST_CHECKOUT_ENABLED?.trim().toLowerCase() ?? "") === "true";
  const apiKeyConfigured = isStripeTestApiKey(configuredStripeApiKey());
  const webhookConfigured = isStripeWebhookSecret(configuredStripeWebhookSecret());
  return {
    enabled,
    apiKeyConfigured,
    webhookConfigured,
    checkoutConfigured: enabled && apiKeyConfigured && webhookConfigured,
  };
}

export function requireStripeTestApiKey() {
  const apiKey = configuredStripeApiKey();
  if (isStripeLiveApiKey(apiKey)) {
    throw new StripeAcademyError(
      "STRIPE_LIVE_KEY_FORBIDDEN",
      "Live Stripe credentials are not permitted for Academy checkout.",
      503,
    );
  }
  if (!isStripeTestApiKey(apiKey)) {
    throw new StripeAcademyError(
      "STRIPE_TEST_API_KEY_NOT_CONFIGURED",
      "Checkout is not configured yet.",
      503,
    );
  }
  return apiKey;
}

export function requireStripeTestWebhookSecret() {
  const secret = configuredStripeWebhookSecret();
  if (!isStripeWebhookSecret(secret)) {
    throw new StripeAcademyError(
      "STRIPE_TEST_WEBHOOK_NOT_CONFIGURED",
      "Payment confirmation is not configured yet.",
      503,
    );
  }
  return secret;
}

function requireOpaqueId(value: string, field: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value)) {
    throw new StripeAcademyError(
      "STRIPE_TEST_CHECKOUT_INPUT_INVALID",
      `The ${field} is invalid.`,
      400,
    );
  }
  return value;
}

function requireDisplayText(value: string, field: string, maximumLength: number) {
  const normalized = value.trim();
  if (
    normalized.length < 1 ||
    normalized.length > maximumLength ||
    /[\u0000-\u001f\u007f]/.test(normalized)
  ) {
    throw new StripeAcademyError(
      "STRIPE_TEST_CHECKOUT_INPUT_INVALID",
      `The ${field} is invalid.`,
      400,
    );
  }
  return normalized;
}

function requireEmail(value: string) {
  const normalized = value.trim().toLowerCase();
  if (
    normalized.length < 3 ||
    normalized.length > 320 ||
    /[\u0000-\u0020\u007f]/.test(normalized) ||
    !/^[^@]+@[^@]+$/.test(normalized)
  ) {
    throw new StripeAcademyError(
      "STRIPE_TEST_CHECKOUT_INPUT_INVALID",
      "The checkout email is invalid.",
      400,
    );
  }
  return normalized;
}

function stripeApiUrl(path: string) {
  if (!path.startsWith("/v1/") || path.includes("\\")) {
    throw new StripeAcademyError(
      "STRIPE_TEST_PATH_INVALID",
      "The Stripe API path is invalid.",
      500,
    );
  }
  let url: URL;
  try {
    url = new URL(path, STRIPE_API_ORIGIN);
  } catch (error) {
    logError("payments.stripe.endpoint", error, { status: 500 });
    throw new StripeAcademyError(
      "STRIPE_TEST_PATH_INVALID",
      "The Stripe API path is invalid.",
      500,
    );
  }
  if (
    url.origin !== STRIPE_API_ORIGIN ||
    !url.pathname.startsWith("/v1/") ||
    url.username ||
    url.password
  ) {
    throw new StripeAcademyError(
      "STRIPE_TEST_PATH_INVALID",
      "The Stripe API path is invalid.",
      500,
    );
  }
  return url.toString();
}

function stripeRequestError(responseStatus: number) {
  return new StripeAcademyError(
    "STRIPE_TEST_REQUEST_FAILED",
    responseStatus === 401 || responseStatus === 403
      ? "Checkout is temporarily unavailable."
      : "Checkout is temporarily unavailable.",
    responseStatus === 401 || responseStatus === 403 ? 503 : 502,
  );
}

export async function stripeRequest<T>(path: string, init?: RequestInit) {
  const apiKey = requireStripeTestApiKey();
  let response: Response;
  try {
    response = await fetch(stripeApiUrl(path), {
      ...init,
      cache: "no-store",
      signal: init?.signal ?? AbortSignal.timeout(STRIPE_REQUEST_TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${apiKey}`,
        accept: "application/json",
        ...init?.headers,
      },
    });
  } catch (reason) {
    if (reason instanceof StripeAcademyError) throw reason;
    if (!(reason instanceof Error && reason.name === "AbortError"))
      logError("payments.stripe.fetch", reason, { status: 503 });
    throw new StripeAcademyError(
      "STRIPE_TEST_REQUEST_FAILED",
      "Checkout is temporarily unavailable.",
      503,
    );
  }

  let result: T | null = null;
  try {
    result = (await response.json()) as T;
    if (!response.ok || result === null) throw stripeRequestError(response.status);
  } catch (error) {
    logStripeFailure(response, error);
    if (error instanceof StripeAcademyError) throw error;
    throw stripeRequestError(response.status);
  }
  return result;
}

export async function retrieveStripeTestObject<T>(path: string) {
  return stripeRequest<T>(path, { method: "GET" });
}

export async function createStripeTestCheckoutSession(
  input: StripeTestCheckoutInput,
): Promise<StripeTestCheckoutSession> {
  const orderId = requireOpaqueId(input.orderId, "order ID");
  const courseId = requireOpaqueId(input.courseId, "course ID");
  const accountUserId = requireOpaqueId(input.accountUserId, "account user ID");
  const courseSlug = requireDisplayText(input.courseSlug, "course slug", 200);
  const courseTitle = requireDisplayText(input.courseTitle, "course title", 200);
  const email = requireEmail(input.email);
  if (
    input.currency !== "USD" ||
    !Number.isSafeInteger(input.priceMinor) ||
    input.priceMinor <= 0
  ) {
    throw new StripeAcademyError(
      "STRIPE_TEST_CHECKOUT_INPUT_INVALID",
      "The checkout price must be a positive USD minor-unit amount.",
      400,
    );
  }

  const successUrl =
    `https://tngo.tv/academy/checkout/${encodeURIComponent(orderId)}` +
    "?session_id={CHECKOUT_SESSION_ID}";
  const cancelUrl = `https://tngo.tv/academy/courses/${encodeURIComponent(courseSlug)}`;
  const body = new URLSearchParams({
    mode: "payment",
    success_url: successUrl,
    cancel_url: cancelUrl,
    client_reference_id: orderId,
    customer_email: email,
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(input.priceMinor),
    "line_items[0][price_data][product_data][name]": courseTitle,
    "line_items[0][quantity]": "1",
    "metadata[academy_order_id]": orderId,
    "metadata[academy_course_id]": courseId,
    "metadata[academy_account_user_id]": accountUserId,
    "payment_intent_data[metadata][academy_order_id]": orderId,
    "payment_intent_data[metadata][academy_course_id]": courseId,
    "payment_intent_data[metadata][academy_account_user_id]": accountUserId,
  });
  applyStripeAdaptivePricing(body);

  const result = await stripeRequest<StripeCheckoutSessionEnvelope>("/v1/checkout/sessions", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "idempotency-key": `tngo-academy-checkout:${orderId}`,
    },
  });

  const paymentIntent = typeof result.payment_intent === "string" ? result.payment_intent : null;
  if (
    result.object !== "checkout.session" ||
    result.livemode !== false ||
    typeof result.id !== "string" ||
    !result.id.startsWith("cs_test_") ||
    typeof result.url !== "string" ||
    !isStripeCheckoutUrl(result.url) ||
    (result.status !== null && typeof result.status !== "string") ||
    (result.payment_status !== null && typeof result.payment_status !== "string") ||
    (result.payment_intent !== null && typeof result.payment_intent !== "string")
  ) {
    throw new StripeAcademyError(
      "STRIPE_TEST_RESPONSE_INVALID",
      "Checkout returned an invalid session.",
      502,
    );
  }

  return {
    id: result.id,
    url: result.url,
    status: typeof result.status === "string" ? result.status : null,
    payment_status: typeof result.payment_status === "string" ? result.payment_status : null,
    payment_intent: paymentIntent,
  };
}

export function isStripeCheckoutUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.origin === "https://checkout.stripe.com" &&
    !url.username &&
    !url.password
  );
}

function bytesToHex(value: ArrayBuffer) {
  return Array.from(new Uint8Array(value), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function stripeHmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return bytesToHex(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

function constantTimeEqual(left: string, right: string) {
  const maximumLength = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < maximumLength; index += 1) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}

export async function verifyStripeTestWebhook(
  rawBody: string,
  signatureHeader: string | null,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  const secret = requireStripeTestWebhookSecret();
  if (!signatureHeader || !Number.isSafeInteger(nowSeconds) || nowSeconds < 0) return false;

  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of signatureHeader.split(",")) {
    const separator = part.indexOf("=");
    if (separator < 1) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === "t" && timestamp === null && /^\d+$/.test(value)) {
      const parsed = Number(value);
      if (Number.isSafeInteger(parsed)) timestamp = parsed;
    } else if (key === "v1" && /^[a-f0-9]{64}$/i.test(value)) {
      signatures.push(value.toLowerCase());
    }
  }

  if (
    timestamp === null ||
    signatures.length === 0 ||
    Math.abs(nowSeconds - timestamp) > STRIPE_WEBHOOK_TOLERANCE_SECONDS
  ) {
    return false;
  }

  const expected = await stripeHmacHex(secret, `${timestamp}.${rawBody}`);
  let matched = 0;
  for (const signature of signatures) {
    matched |= constantTimeEqual(expected, signature) ? 1 : 0;
  }
  return matched === 1;
}

export function logStripeFailure(response: Response, error: unknown) {
  if (
    (!response.ok && response.status < 500) ||
    (error instanceof Error && error.name === "AbortError")
  )
    return;
  const context = { status: response.ok ? 502 : response.status };
  // Stripe references are not UUIDs. Use the logger's cause field, preserving the
  // original exception, stack and any cause that the provider already supplied.
  const id = response.headers.get("request-id");
  const attachId =
    error instanceof Error &&
    Object.isExtensible(error) &&
    !("cause" in error) &&
    id !== null &&
    /^req_[A-Za-z0-9]{1,64}$/.test(id);
  if (attachId) Object.defineProperty(error, "cause", { value: id, configurable: true });
  // Native JSON parser messages can quote the response body.
  if (error instanceof SyntaxError) error.message = "Invalid Stripe response JSON";
  try {
    logError("payments.stripe.response", error, context);
  } finally {
    if (attachId) delete error.cause;
  }
}

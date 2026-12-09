import { type JsonObject } from "./types";

/** A request the signed Stripe webhook refuses; signature.ts turns it into a safe API error. */
export class WebhookRequestError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "WebhookRequestError";
    this.code = code;
    this.status = status;
  }
}

export function stripeId(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > 255 ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value)
  ) {
    return null;
  }
  return value;
}

export function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

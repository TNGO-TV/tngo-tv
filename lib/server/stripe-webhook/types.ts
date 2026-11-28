export type JsonObject = Record<string, unknown>;

export type StripeWebhookEvent = {
  id: string;
  type: string;
  livemode: false;
  created: number;
  dataObject: JsonObject;
  objectId: string;
};

export type PaymentEventRow = {
  payloadSha256: string;
  status: "received" | "applied" | "ignored" | "failed";
  outcomeCode: string | null;
};

type CheckoutOrderStatus =
  "creating" | "open" | "processing" | "paid" | "expired" | "failed" | "refunded" | "disputed";

export type CheckoutOrder = {
  id: string;
  organizationId: string;
  courseId: string;
  accountUserId: string;
  userEmail: string;
  provider: string;
  mode: string;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
  stripeChargeId: string | null;
  priceMinor: number;
  currency: string;
  status: CheckoutOrderStatus;
  version: number;
};

export type CheckoutSession = JsonObject & {
  id?: unknown;
  object?: unknown;
  livemode?: unknown;
  mode?: unknown;
  status?: unknown;
  payment_status?: unknown;
  payment_intent?: unknown;
  client_reference_id?: unknown;
  metadata?: unknown;
  amount_total?: unknown;
  currency?: unknown;
};

export type StripeRefund = JsonObject & {
  id?: unknown;
  object?: unknown;
  livemode?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
  payment_intent?: unknown;
};

export type StripeDispute = JsonObject & {
  id?: unknown;
  object?: unknown;
  livemode?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
  payment_intent?: unknown;
  charge?: unknown;
};

export type EnrollmentBinding = {
  id: string;
  entitlementId: string | null;
  entitlementStatus: "active" | "revoked" | "expired" | null;
  accountUserId: string;
  userEmail: string;
  status: "active" | "completed" | "withdrawn";
  completedAt: string | null;
  withdrawnAt: string | null;
  version: number;
};

export type EntitlementRow = {
  id: string;
  status: "active" | "revoked" | "expired";
};

export type VersionedEntitlementRow = EntitlementRow & {
  version: number;
};

export type WebhookDecision = {
  status: "applied" | "ignored";
  outcomeCode: string;
  orderId: string | null;
};

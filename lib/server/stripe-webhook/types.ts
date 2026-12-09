export type JsonObject = Record<string, unknown>;

export type StripeWebhookEvent = {
  id: string;
  type: string;
  livemode: false;
  created: number;
  dataObject: JsonObject;
  objectId: string;
};

import { processCreatorSubscriptionWebhook } from "../creator-subscriptions";
import { checkoutEventTypes, creatorLifecycleEventTypes } from "./events";
import { type StripeWebhookEvent } from "./types";

export async function handleCreator(
  db: D1Database,
  event: StripeWebhookEvent,
  payloadSha256: string,
) {
  // Reuse the existing verified webhook endpoint and secret. Subscription
  // evidence is isolated from Academy course payment/access mutations.
  if (
    creatorLifecycleEventTypes.has(event.type) ||
    (checkoutEventTypes.has(event.type) && event.dataObject.mode === "subscription")
  ) {
    const creator = await processCreatorSubscriptionWebhook(db, event, payloadSha256);
    if (creator)
      return Response.json(creator, { headers: { "cache-control": "private, no-store" } });
  }
  return null;
}

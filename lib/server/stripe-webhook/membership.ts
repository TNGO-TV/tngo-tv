import type {JsonObject,StripeWebhookEvent} from "./types";
import {sha256Hex} from "../crypto";
export async function handleMembership(shopReader:D1Database|D1DatabaseSession,event:StripeWebhookEvent,rawBody:string){
    if (event.type.startsWith("customer.subscription.") || event.type.startsWith("invoice.")) {
      const details = event.dataObject.subscription_details as
        { metadata?: JsonObject } | undefined;
      const parent = event.dataObject.parent as
        { subscription_details?: typeof details } | undefined;
      const metadata = event.dataObject.metadata as JsonObject | undefined;
      if (
        metadata?.tngo_plan_id === "tngo_membership" ||
        (parent?.subscription_details ?? details)?.metadata?.tngo_plan_id === "tngo_membership"
      ) {
        const { membershipEventSubscription, applyMembershipEvent } =
          await import("../membership-webhook");
        const id = membershipEventSubscription(event);
        if (id) {
          await applyMembershipEvent(shopReader, event, id, await sha256Hex(rawBody));
          return Response.json({ received: true }, { headers: { "cache-control": "no-store" } });
        }
      }
    }
return null;
}
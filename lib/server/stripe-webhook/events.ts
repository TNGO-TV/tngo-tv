export const checkoutEventTypes = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
]);

// Closed selection excludes preview/upcoming invoices and unrelated billing events.

export const creatorLifecycleEventTypes = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.finalized",
  "invoice.voided",
  "invoice.marked_uncollectible",
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.closed",
]);

export const refundEventTypes = new Set(["refund.created", "refund.updated", "refund.failed"]);

export const disputeEventTypes = new Set(["charge.dispute.created", "charge.dispute.closed"]);

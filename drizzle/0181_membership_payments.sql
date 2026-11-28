CREATE TABLE membership_payments (
  charge_id TEXT PRIMARY KEY NOT NULL,
  payment_intent_id TEXT NOT NULL UNIQUE,
  invoice_id TEXT NOT NULL,
  period_end TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount > 0),
  stripe_subscription_id TEXT NOT NULL,
  account_user_id TEXT NOT NULL
);

--> statement-breakpoint
CREATE INDEX membership_payment_period ON membership_payments(stripe_subscription_id,period_end);
--> statement-breakpoint
CREATE TABLE membership_reversals (
  event_id TEXT PRIMARY KEY NOT NULL,
  subscription_id TEXT NOT NULL,
  charge_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('refunded','disputed')),
  finished INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX membership_reversed_subscription ON membership_reversals(subscription_id);

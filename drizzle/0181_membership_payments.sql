CREATE TABLE membership_payments (
  charge_id TEXT PRIMARY KEY NOT NULL,
  payment_intent_id TEXT NOT NULL UNIQUE,
  invoice_id TEXT NOT NULL,
  stripe_subscription_id TEXT NOT NULL,
  account_user_id TEXT NOT NULL
);

CREATE TABLE memberships (
  account_user_id TEXT PRIMARY KEY NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','past_due','inactive','unpaid','canceled','refunded','disputed')),
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL CHECK (cancel_at_period_end IN (0,1)),
  stripe_customer_id TEXT NOT NULL,
  stripe_subscription_id TEXT NOT NULL UNIQUE,
  stripe_event_created INTEGER NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1)
);
--> statement-breakpoint
CREATE TABLE membership_events (
  stripe_event_id TEXT PRIMARY KEY NOT NULL,
  account_user_id TEXT NOT NULL,
  stripe_subscription_id TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  event_type TEXT NOT NULL,
  created INTEGER NOT NULL
);

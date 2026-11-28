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
  created INTEGER NOT NULL,
  duplicate_action TEXT CHECK (duplicate_action IN ('pending','done'))
);

--> statement-breakpoint
CREATE INDEX membership_duplicate_subscription ON membership_events(stripe_subscription_id) WHERE duplicate_action IS NOT NULL;
--> statement-breakpoint
CREATE TABLE membership_checkout_attempts (
  account_user_id TEXT PRIMARY KEY NOT NULL,
  attempt_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  stripe_session_id TEXT UNIQUE
);

--> statement-breakpoint
CREATE TABLE membership_duplicate_resolutions (
  stripe_subscription_id TEXT PRIMARY KEY NOT NULL,
  stripe_invoice_id TEXT,
  amount_paid INTEGER NOT NULL CHECK (amount_paid >= 0)
);

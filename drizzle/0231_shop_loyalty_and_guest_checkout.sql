CREATE TABLE IF NOT EXISTS `shop_loyalty_ledger` (
	`id` text PRIMARY KEY NOT NULL,
	`account_user_id` text NOT NULL,
	`order_id` text,
	`points_delta` integer NOT NULL,
	`reason` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_shop_loyalty_account` ON `shop_loyalty_ledger` (`account_user_id`, `created_at` DESC);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `shop_guest_checkouts` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`phone` text NOT NULL,
	`full_name` text NOT NULL,
	`address_line1` text NOT NULL,
	`address_line2` text DEFAULT '' NOT NULL,
	`city` text NOT NULL,
	`state` text NOT NULL,
	`postal_code` text NOT NULL,
	`id_verified_confirmed` integer DEFAULT 0 NOT NULL,
	`ffl_choice` text DEFAULT '' NOT NULL,
	`items_json` text NOT NULL,
	`subtotal_minor` integer NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`payment_provider` text DEFAULT '2a_pending' NOT NULL,
	`status` text DEFAULT 'pending_payment' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_shop_guest_checkouts_email` ON `shop_guest_checkouts` (`email`, `created_at` DESC);

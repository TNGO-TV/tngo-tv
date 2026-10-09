-- Sponsor billing where Stripe takes the payment and Odoo keeps the books.
-- The owner sets the price; Odoo holds the quotation, order, invoice and credit note.
CREATE TABLE sponsor_billing_orders (
 id TEXT PRIMARY KEY NOT NULL CHECK(id GLOB 'sponsor_bill_*' AND length(id)=77),
 organization_id TEXT NOT NULL DEFAULT 'org_tngo' REFERENCES organizations(id) ON DELETE RESTRICT CHECK(organization_id='org_tngo'),
 mode TEXT NOT NULL DEFAULT 'test' CHECK(mode='test'),
 message_id TEXT NOT NULL REFERENCES partner_messages(id) ON DELETE RESTRICT,
 message_version INTEGER NOT NULL CHECK(message_version>0),
 content_sha256 TEXT NOT NULL CHECK(length(content_sha256)=64 AND content_sha256 NOT GLOB '*[^a-f0-9]*'),
 headline TEXT NOT NULL CHECK(length(headline) BETWEEN 1 AND 255),
 sponsor_account_user_id TEXT NOT NULL CHECK(sponsor_account_user_id GLOB 'clerk:user_*' AND length(sponsor_account_user_id)<=200),
 sponsor_channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0 AND amount_minor<=100000000),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 reference TEXT NOT NULL UNIQUE,
 odoo_order_id INTEGER CHECK(odoo_order_id IS NULL OR odoo_order_id>0),
 total_minor INTEGER CHECK(total_minor IS NULL OR total_minor>0),
 status TEXT NOT NULL CHECK(status IN ('creating','quoted','payment_pending','paid','partially_refunded','refunded','disputed')),
 checkout_json TEXT CHECK(checkout_json IS NULL OR json_valid(checkout_json)),
 settlement_json TEXT CHECK(settlement_json IS NULL OR json_valid(settlement_json)),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 created_by TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX sponsor_billing_orders_sponsor ON sponsor_billing_orders(sponsor_account_user_id, created_at);

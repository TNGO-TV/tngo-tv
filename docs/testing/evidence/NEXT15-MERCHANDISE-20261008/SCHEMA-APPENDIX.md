# Merchandise migration 0057 — central integration appendix

Migration: drizzle/0057_merchandise_commerce.sql.
No db/schema.ts or migration journal edit was made in this lane. Root owns registration after 0056 and combined parity checks.
All three tables are application workflow/evidence records, not a second product catalog or Odoo accounting authority. Every order is company 1, website 1 and test-only. Prices are pinned from the existing trusted Odoo mapping and rechecked against native products/pricelist/order lines. Tax and shipping are accepted only from a verified native quotation.

Append to db/schema.ts using its existing imports:

~~~ts
export const merchandiseCarts = sqliteTable("merchandise_carts", {
 organizationId: text("organization_id").notNull().default("org_tngo"),
 accountUserId: text("account_user_id").notNull(),
 version: integer("version").notNull(),
 linesJson: text("lines_json").notNull(),
 updatedAt: text("updated_at").notNull(),
}, table => [
 primaryKey({columns:[table.organizationId,table.accountUserId]}),
 check("merchandise_carts_org_check",sql.raw("organization_id='org_tngo'")),
 check("merchandise_carts_account_check",sql.raw("account_user_id LIKE 'clerk:user_%'")),
 check("merchandise_carts_version_check",sql.raw("version>0")),
 check("merchandise_carts_lines_check",sql.raw("json_valid(lines_json)")),
]);

export const merchandiseOrders = sqliteTable("merchandise_orders", {
 id: text("id").primaryKey().notNull(),
 organizationId: text("organization_id").notNull().default("org_tngo"),
 companyId: integer("company_id").notNull().default(1),
 websiteId: integer("website_id").notNull().default(1),
 mode: text("mode").notNull().default("test"),
 accountUserId: text("account_user_id").notNull(),
 idempotencyKey: text("idempotency_key").notNull(),
 requestSha256: text("request_sha256").notNull(),
 cartVersion: integer("cart_version").notNull(),
 version: integer("version").notNull().default(1),
 status: text("status").notNull(),
 basketJson: text("basket_json").notNull(),
 nativeJson: text("native_json"),
 checkoutJson: text("checkout_json"),
 settlementJson: text("settlement_json"),
 operationToken: text("operation_token").notNull(),
 createdAt: text("created_at").notNull(),
 updatedAt: text("updated_at").notNull(),
}, table => [
 unique("merchandise_orders_idempotency_unique").on(table.organizationId,table.accountUserId,table.idempotencyKey),
 unique("merchandise_orders_cart_unique").on(table.organizationId,table.accountUserId,table.cartVersion),
 index("merchandise_orders_account").on(table.organizationId,table.accountUserId,sql.raw("created_at DESC")),
 check("merchandise_orders_org_check",sql.raw("organization_id='org_tngo'")),
 check("merchandise_orders_company_check",sql.raw("company_id=1")),
 check("merchandise_orders_website_check",sql.raw("website_id=1")),
 check("merchandise_orders_mode_check",sql.raw("mode='test'")),
 check("merchandise_orders_account_check",sql.raw("account_user_id LIKE 'clerk:user_%'")),
 check("merchandise_orders_hash_check",sql.raw("length(request_sha256)=64")),
 check("merchandise_orders_cart_version_check",sql.raw("cart_version>0")),
 check("merchandise_orders_version_check",sql.raw("version>0")),
 check("merchandise_orders_status_check",sql.raw("status IN ('preparing','outcome_unknown','quoted','checkout_pending','payment_pending','paid','partially_refunded','refunded')")),
 check("merchandise_orders_basket_check",sql.raw("json_valid(basket_json)")),
 check("merchandise_orders_native_check",sql.raw("native_json IS NULL OR json_valid(native_json)")),
 check("merchandise_orders_checkout_check",sql.raw("checkout_json IS NULL OR json_valid(checkout_json)")),
 check("merchandise_orders_settlement_check",sql.raw("settlement_json IS NULL OR json_valid(settlement_json)")),
]);

export const merchandiseOrderEvents = sqliteTable("merchandise_order_events", {
 id: text("id").primaryKey().notNull(),
 organizationId: text("organization_id").notNull().default("org_tngo"),
 orderId: text("order_id").notNull().references(()=>merchandiseOrders.id),
 accountUserId: text("account_user_id").notNull(),
 action: text("action").notNull(),
 orderVersion: integer("order_version").notNull(),
 receiptSha256: text("receipt_sha256").notNull(),
 payloadJson: text("payload_json").notNull(),
 createdAt: text("created_at").notNull(),
}, table => [
 unique("merchandise_order_events_version_unique").on(table.orderId,table.orderVersion),
 check("merchandise_order_events_org_check",sql.raw("organization_id='org_tngo'")),
 check("merchandise_order_events_version_check",sql.raw("order_version>0")),
 check("merchandise_order_events_hash_check",sql.raw("length(receipt_sha256)=64")),
 check("merchandise_order_events_payload_check",sql.raw("json_valid(payload_json)")),
]);
~~~

Suggested root-owned hooks: Creator public navigation to /shop/creator/{profile.slug}; Instructor navigation to /shop/instructor/{profile.slug}; account navigation to /shop/orders. The shop itself contains links to cart and account. Shared navigation, auth return allowlists and billing/subscription files were not edited. Unknown or unpublished storefronts return 404 through existing reviewed identity gates.

No foreign identity is inferred from email. Production must provide an explicitly reviewed account-subject → Odoo partner/shipping-partner/pricelist mapping. The native RPC/checkout transport is deliberately not installed by the HTTP composition.

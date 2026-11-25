-- Native merchandise commerce. No seeded products or prices.
CREATE TABLE shop_products (
 id TEXT PRIMARY KEY NOT NULL,
 slug TEXT UNIQUE NOT NULL,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
 price_minor INTEGER NOT NULL CHECK(price_minor BETWEEN 1 AND 99999999),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 stock INTEGER NOT NULL DEFAULT 0 CHECK(stock BETWEEN 0 AND 999999),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 image_key TEXT,
 version INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX shop_products_public ON shop_products(status,created_at,id);
CREATE TABLE shop_cart_items (
 account_user_id TEXT NOT NULL,
 product_id TEXT NOT NULL REFERENCES shop_products(id),
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 20),
 PRIMARY KEY(account_user_id,product_id)
);
CREATE TABLE shop_orders (
 id TEXT PRIMARY KEY NOT NULL,
 account_user_id TEXT NOT NULL,
 checkout_key TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(amount_minor BETWEEN 1 AND 99999999),
 currency TEXT NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 status TEXT NOT NULL DEFAULT 'creating' CHECK(status IN ('creating','open','paid','partially_refunded','refunded','disputed','expired','failed')),
 stripe_session_id TEXT UNIQUE,
 stripe_intent_id TEXT UNIQUE,
 stripe_charge_id TEXT UNIQUE,
 refunded_minor INTEGER NOT NULL DEFAULT 0 CHECK(refunded_minor BETWEEN 0 AND amount_minor),
 disputed INTEGER NOT NULL DEFAULT 0 CHECK(disputed IN (0,1)),
 inventory_released INTEGER NOT NULL DEFAULT 0 CHECK(inventory_released IN (0,1)),
 shipping_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(shipping_json)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(account_user_id,checkout_key)
);
CREATE INDEX shop_orders_account ON shop_orders(account_user_id,created_at,id);
CREATE TABLE shop_order_items (
 order_id TEXT NOT NULL REFERENCES shop_orders(id),
 product_id TEXT NOT NULL REFERENCES shop_products(id),
 title TEXT NOT NULL,
 price_minor INTEGER NOT NULL CHECK(price_minor>0),
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 20),
 PRIMARY KEY(order_id,product_id)
);
CREATE TRIGGER shop_order_reserve BEFORE INSERT ON shop_order_items BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM shop_products p WHERE p.id=NEW.product_id
  AND p.status='published' AND p.stock>=NEW.quantity AND p.price_minor=NEW.price_minor AND p.title=NEW.title)
 THEN RAISE(ABORT,'SHOP_STOCK_CHANGED') END;
 UPDATE shop_products SET stock=stock-NEW.quantity,version=version+1 WHERE id=NEW.product_id;
END;
CREATE TRIGGER shop_order_release AFTER UPDATE OF inventory_released ON shop_orders
WHEN OLD.inventory_released=0 AND NEW.inventory_released=1 BEGIN
 UPDATE shop_products SET stock=stock+COALESCE((SELECT quantity FROM shop_order_items i WHERE i.order_id=NEW.id AND i.product_id=shop_products.id),0),version=version+1
 WHERE id IN (SELECT product_id FROM shop_order_items WHERE order_id=NEW.id);
END;
CREATE TABLE shop_webhook_events (
 id TEXT PRIMARY KEY NOT NULL,
 payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256)=64),
 order_id TEXT NOT NULL REFERENCES shop_orders(id),
 event_type TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE shop_refund_requests (
 id TEXT PRIMARY KEY NOT NULL,
 order_id TEXT NOT NULL REFERENCES shop_orders(id),
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
 requested_by TEXT NOT NULL,
 stripe_refund_id TEXT UNIQUE,
 status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','pending','requires_action','succeeded','failed','canceled')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER shop_webhook_payload_conflict BEFORE INSERT ON shop_webhook_events
WHEN EXISTS(SELECT 1 FROM shop_webhook_events WHERE id=NEW.id AND payload_sha256<>NEW.payload_sha256)
BEGIN SELECT RAISE(ABORT,'SHOP_EVENT_CONFLICT'); END;
CREATE TABLE shop_credits (
 stripe_refund_id TEXT PRIMARY KEY NOT NULL,
 order_id TEXT NOT NULL REFERENCES shop_orders(id),
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
 currency TEXT NOT NULL CHECK(currency='USD'),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE shop_request_limits (
 identity TEXT NOT NULL,
 window INTEGER NOT NULL,
 count INTEGER NOT NULL CHECK(count>0),
 PRIMARY KEY(identity,window)
);

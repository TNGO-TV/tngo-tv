-- Additive indexes for owner merchandise pagination.
CREATE INDEX shop_products_history_idx ON shop_products(created_at DESC,id DESC);
CREATE INDEX shop_orders_history_idx ON shop_orders(created_at DESC,id DESC);
CREATE INDEX shop_refunds_history_idx ON shop_refund_requests(created_at DESC,id DESC);
CREATE INDEX shop_credits_history_idx ON shop_credits(created_at DESC,stripe_refund_id DESC);

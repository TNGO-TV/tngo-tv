-- Checker fixture: one published Shop product for /shop/[product] (disposable local D1 only).
INSERT INTO shop_products (id, slug, title, price_minor, currency, stock, status, image_key) VALUES ('fixture_check_product', 'fixture-product', 'Cap', 2500, 'USD', 10, 'published', NULL);

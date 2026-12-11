-- Isolated ordinary-goods regression data. Only loaded into the disposable local checker.
WITH RECURSIVE goods(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM goods WHERE n<60)
INSERT INTO shop_products(id,slug,title,price_minor,currency,stock,status,featured,collection,brand,cost_minor,description,variants_json,specs_json,gallery_json)
SELECT printf('security-cap-%03d',n),printf('cotton-cap-%03d',n),
  CASE WHEN n%5=0 THEN 'Limited cotton cap & tote' ELSE 'Cotton cap' END,
  1000+(n%4)*100,'USD',10,'published',CASE WHEN n%3=0 THEN 1 ELSE 0 END,
  CASE WHEN n%7=0 THEN 'tngo-collabs' ELSE 'all' END,
  CASE WHEN n%2=0 THEN 'Canvas' ELSE 'Cotton Works' END,987654,
  'Cotton fabric. Size < 10 > 2. Care: wash & dry.',
  '[{"id":"blue","title":"Blue","sku":"CAP-B","priceMinor":1000,"stock":3,"options":{"Color":"Blue","email":"PRIVATE_READ_SENTINEL"},"cost_minor":"PRIVATE_READ_SENTINEL"}]',
  '[{"label":"Fabric","value":"Cotton","email":"PRIVATE_READ_SENTINEL"}]','[]'
FROM goods;
INSERT INTO shop_orders(id,account_user_id,checkout_key,amount_minor,currency,status,shipping_json,stripe_session_id)
VALUES('security-order','clerk:fixture_owner','security-order-key',1000,'USD','paid','{"name":"PRIVATE_READ_SENTINEL","email":"PRIVATE_READ_SENTINEL","address":{"line1":"PRIVATE_READ_SENTINEL"}}','PRIVATE_PROVIDER_SENTINEL');

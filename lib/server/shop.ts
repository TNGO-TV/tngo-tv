import { logError } from "./log";
import { getD1 } from "../../db";

export class ShopError extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
  ) {
    super(code);
  }
}
export type ShopDatabase = D1Database | D1DatabaseSession;
export type ShopProduct = {
  id: string;
  slug: string;
  title: string;
  price_minor: number;
  currency: string;
  stock: number;
  status: string;
  image_key: string | null;
  version: number;
};
export type ShopOrder = {
  id: string;
  account_user_id: string;
  checkout_key: string;
  amount_minor: number;
  currency: string;
  status: string;
  stripe_session_id: string | null;
  stripe_intent_id: string | null;
  stripe_charge_id: string | null;
  refunded_minor: number;
  disputed: number;
  inventory_released: number;
  created_at: string;
};
export type ShopLine = {
  product_id: string;
  title: string;
  price_minor: number;
  quantity: number;
  slug?: string;
  status?: string;
  stock?: number;
};
export function shopText(value: unknown, maximum = 200): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maximum ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    throw new ShopError("SHOP_INPUT_INVALID");
  return value.trim();
}
export function shopInteger(value: unknown, minimum: number, maximum: number): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  )
    throw new ShopError("SHOP_INPUT_INVALID");
  return value;
}
export function shopKey(value: unknown): string {
  const text = shopText(value, 80);
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(text)) throw new ShopError("SHOP_INPUT_INVALID");
  return text;
}
export async function shopCatalogue(cursor = "", db: ShopDatabase = getD1()) {
  if (cursor.length > 200) throw new ShopError("SHOP_INPUT_INVALID");
  const result = await db
    .prepare(
      "SELECT id,slug,title,price_minor,currency,stock,image_key FROM shop_products WHERE status='published' AND (?='' OR id>?) ORDER BY id LIMIT 25",
    )
    .bind(cursor, cursor)
    .all<ShopProduct>();
  const products = (result.results ?? []).slice(0, 24);
  return {
    products: products.map(publicProduct),
    next: (result.results ?? []).length > 24 ? products.at(-1)?.id : null,
  };
}
export function publicProduct(row: ShopProduct) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    price_minor: row.price_minor,
    currency: row.currency,
    stock: row.stock,
    image: row.image_key ? `/api/shop/images/${encodeURIComponent(row.id)}` : null,
  };
}
export async function shopProduct(slug: string, db: ShopDatabase = getD1()) {
  const row = await db
    .prepare("SELECT * FROM shop_products WHERE slug=? AND status='published'")
    .bind(shopText(slug))
    .first<ShopProduct>();
  if (!row) throw new ShopError("SHOP_NOT_FOUND", 404);
  return publicProduct(row);
}
export async function shopCart(account: string, db: ShopDatabase = getD1()) {
  const { results } = await db
    .prepare(
      "SELECT i.product_id,i.quantity,p.title,p.slug,p.price_minor,p.currency,p.stock,p.status FROM shop_cart_items i JOIN shop_products p ON p.id=i.product_id WHERE i.account_user_id=? ORDER BY i.product_id",
    )
    .bind(account)
    .all<ShopLine>();
  const pending = await db
    .prepare(
      "SELECT id FROM shop_orders WHERE account_user_id=? AND status IN ('creating','open') AND inventory_released=0 ORDER BY created_at DESC,id DESC LIMIT 1",
    )
    .bind(account)
    .first<{ id: string }>();
  return { items: results ?? [], pendingOrderId: pending?.id ?? null };
}
export async function saveShopCart(
  account: string,
  input: Record<string, unknown>,
  db: ShopDatabase = getD1(),
) {
  const id = shopText(input.productId),
    quantity = shopInteger(input.quantity, 0, 20);
  if (quantity === 0) {
    await db
      .prepare("DELETE FROM shop_cart_items WHERE account_user_id=? AND product_id=?")
      .bind(account, id)
      .run();
  } else {
    const row = await db
      .prepare(
        "INSERT INTO shop_cart_items(account_user_id,product_id,quantity) SELECT ?,id,? FROM shop_products WHERE id=? AND status='published' AND stock>=? AND ((SELECT COUNT(*) FROM shop_cart_items WHERE account_user_id=?)<20 OR EXISTS(SELECT 1 FROM shop_cart_items WHERE account_user_id=? AND product_id=?)) ON CONFLICT(account_user_id,product_id) DO UPDATE SET quantity=excluded.quantity RETURNING product_id",
      )
      .bind(account, quantity, id, quantity, account, account, id)
      .first();
    if (!row) throw new ShopError("SHOP_UNAVAILABLE", 409);
  }
  return shopCart(account, db);
}
export async function shopOrders(account: string, cursor = "", db: ShopDatabase = getD1()) {
  if (cursor.length > 300) throw new ShopError("SHOP_INPUT_INVALID");
  let before: { created: string; id: string } | null = null;
  if (cursor) {
    try {
      const value = JSON.parse(atob(cursor));
      if (
        !Array.isArray(value) ||
        value.length !== 2 ||
        typeof value[0] !== "string" ||
        typeof value[1] !== "string" ||
        !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value[0]) ||
        !value[1] ||
        value[1].length > 100
      )
        throw new Error();
      before = { created: value[0], id: value[1] };
    } catch {
      throw new ShopError("SHOP_INPUT_INVALID");
    }
  }
  const { results } = await db
    .prepare(
      `SELECT id,amount_minor,currency,status,refunded_minor,created_at FROM shop_orders WHERE account_user_id=? AND (?='' OR created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT 51`,
    )
    .bind(
      account,
      before?.created ?? "",
      before?.created ?? "",
      before?.created ?? "",
      before?.id ?? "",
    )
    .all<ShopOrder>();
  const orders = (results ?? []).slice(0, 50),
    last = orders.at(-1);
  return {
    orders,
    next:
      (results ?? []).length > 50 && last ? btoa(JSON.stringify([last.created_at, last.id])) : null,
  };
}
export async function shopOrder(account: string, id: string, db: ShopDatabase = getD1()) {
  const order = await db
    .prepare("SELECT * FROM shop_orders WHERE id=? AND account_user_id=?")
    .bind(shopText(id), account)
    .first<ShopOrder>();
  if (!order) throw new ShopError("SHOP_NOT_FOUND", 404);
  const { results } = await db
    .prepare(
      "SELECT product_id,title,price_minor,quantity FROM shop_order_items WHERE order_id=? ORDER BY product_id",
    )
    .bind(id)
    .all<ShopLine>();
  // No provider IDs or account identifiers are exposed to another browser context.
  return {
    order: {
      id: order.id,
      amount_minor: order.amount_minor,
      currency: order.currency,
      status: order.status,
      refunded_minor: order.refunded_minor,
      created_at: order.created_at,
      checkout_key: ["creating", "open"].includes(order.status) ? order.checkout_key : undefined,
    },
    items: results ?? [],
  };
}
/** Snapshot current catalogue prices and reserve stock in one D1 transaction. */
export async function prepareShopOrder(
  account: string,
  key: string,
  db: ShopDatabase = getD1(),
): Promise<ShopOrder> {
  shopKey(key);
  const existing = await db
    .prepare("SELECT * FROM shop_orders WHERE account_user_id=? AND checkout_key=?")
    .bind(account, key)
    .first<ShopOrder>();
  if (existing) return existing;
  const id = `shop_${crypto.randomUUID()}`;
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO shop_orders(id,account_user_id,checkout_key,amount_minor)
        SELECT ?,?,?,SUM(p.price_minor*i.quantity) FROM shop_cart_items i JOIN shop_products p ON p.id=i.product_id
        WHERE i.account_user_id=? HAVING COUNT(*) BETWEEN 1 AND 20
        AND SUM(CASE WHEN p.status='published' AND p.stock>=i.quantity THEN 0 ELSE 1 END)=0
        AND SUM(p.price_minor*i.quantity) BETWEEN 1 AND 99999999`,
        )
        .bind(id, account, key, account),
      db
        .prepare(
          `INSERT INTO shop_order_items(order_id,product_id,title,price_minor,quantity)
        SELECT ?,p.id,p.title,p.price_minor,i.quantity FROM shop_cart_items i JOIN shop_products p ON p.id=i.product_id
        WHERE i.account_user_id=? AND EXISTS(SELECT 1 FROM shop_orders WHERE id=?)`,
        )
        .bind(id, account, id),
      db
        .prepare(
          "DELETE FROM shop_cart_items WHERE account_user_id=? AND EXISTS(SELECT 1 FROM shop_orders WHERE id=?)",
        )
        .bind(account, id),
    ]);
  } catch {
    // A concurrent retry may have claimed the same stable key.
    const winner = await db
      .prepare("SELECT * FROM shop_orders WHERE account_user_id=? AND checkout_key=?")
      .bind(account, key)
      .first<ShopOrder>();
    if (winner) return winner;
    throw new ShopError("SHOP_CART_CHANGED", 409);
  }
  const order = await db
    .prepare("SELECT * FROM shop_orders WHERE id=? AND account_user_id=?")
    .bind(id, account)
    .first<ShopOrder>();
  if (!order) throw new ShopError("SHOP_CART_CHANGED", 409);
  return order;
}
export async function shopWriteLimit(identity: string, db: ShopDatabase = getD1()) {
  const window = Math.floor(Date.now() / 60000);
  const row = await db
    .prepare(
      "INSERT INTO shop_request_limits(identity,window,count) VALUES(?,?,1) ON CONFLICT(identity,window) DO UPDATE SET count=count+1 WHERE count<30 RETURNING count",
    )
    .bind(identity, window)
    .first();
  if (!row) throw new ShopError("SHOP_RATE_LIMITED", 429);
  await db
    .prepare("DELETE FROM shop_request_limits WHERE identity=? AND window<?")
    .bind(identity, window - 5)
    .run();
}
export async function saveShopProduct(input: Record<string, unknown>, db: ShopDatabase = getD1()) {
  const id = input.id ? shopText(input.id) : `product_${crypto.randomUUID()}`;
  const slug = shopText(input.slug, 120);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || ["cart", "orders"].includes(slug))
    throw new ShopError("SHOP_SLUG_INVALID");
  const title = shopText(input.title),
    price = shopInteger(input.priceMinor, 1, 99999999),
    stock = shopInteger(input.stock, 0, 999999);
  const status = shopText(input.status);
  if (!["draft", "published", "archived"].includes(status))
    throw new ShopError("SHOP_INPUT_INVALID");
  const previous = await db
    .prepare("SELECT * FROM shop_products WHERE id=?")
    .bind(id)
    .first<ShopProduct>();
  if (input.id && (!previous || previous.version !== input.version))
    throw new ShopError("SHOP_PRODUCT_CHANGED", 409);
  const row = previous
    ? await db
        .prepare(
          "UPDATE shop_products SET slug=?,title=?,price_minor=?,stock=?,status=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=? RETURNING id,version",
        )
        .bind(slug, title, price, stock, status, id, previous.version)
        .first()
    : await db
        .prepare(
          "INSERT INTO shop_products(id,slug,title,price_minor,stock,status) VALUES(?,?,?,?,?,?) RETURNING id,version",
        )
        .bind(id, slug, title, price, stock, status)
        .first();
  if (!row) throw new ShopError("SHOP_PRODUCT_CHANGED", 409);
  return row;
}
export async function shopStudio(db: ShopDatabase = getD1(), tab = "", cursor = "") {
  const tables = {
    products: { table: "shop_products", key: "id", fields: "*" },
    orders: {
      table: "shop_orders",
      key: "id",
      fields: "id,amount_minor,currency,status,refunded_minor,created_at,shipping_json",
    },
    refunds: {
      table: "shop_refund_requests",
      key: "id",
      fields: "id,order_id,amount_minor,status,created_at",
    },
    credits: {
      table: "shop_credits",
      key: "stripe_refund_id",
      fields: "stripe_refund_id,order_id,amount_minor,currency,created_at",
    },
  };
  if ((tab && !Object.hasOwn(tables, tab)) || cursor.length > 300 || (cursor && !tab))
    throw new ShopError("SHOP_INPUT_INVALID");
  let created = "",
    id = "";
  if (cursor) {
    try {
      const value = JSON.parse(atob(cursor));
      if (
        !Array.isArray(value) ||
        value.length !== 2 ||
        typeof value[0] !== "string" ||
        typeof value[1] !== "string" ||
        !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value[0]) ||
        !value[1] ||
        value[1].length > 100
      )
        throw new Error();
      [created, id] = value;
    } catch {
      throw new ShopError("SHOP_INPUT_INVALID");
    }
  }
  const output: Record<string, unknown> = {},
    next: Record<string, string | null> = {};
  await Promise.all(
    Object.entries(tables)
      .filter(([name]) => !tab || name === tab)
      .map(async ([name, source]) => {
        const { results } = await db
          .prepare(
            `SELECT ${source.fields} FROM ${source.table} WHERE (?='' OR created_at<? OR (created_at=? AND ${source.key}<?)) ORDER BY created_at DESC,${source.key} DESC LIMIT 101`,
          )
          .bind(created, created, created, id)
          .all<Record<string, unknown>>();
        const rows = (results ?? []).slice(0, 100),
          last = rows.at(-1);
        next[name] =
          (results ?? []).length > 100 && last
            ? btoa(JSON.stringify([last.created_at, last[source.key]]))
            : null;
        if (name === "orders" && rows.length) {
          const { results: lines } = await db
            .prepare(
              `SELECT order_id,product_id,title,price_minor,quantity FROM shop_order_items WHERE order_id IN (${rows.map(() => "?").join(",")}) ORDER BY order_id,product_id`,
            )
            .bind(...rows.map((row) => row.id))
            .all<ShopLine & { order_id: string }>();
          output[name] = rows.map((row) => {
            const { shipping_json, ...order } = row;
            let shipping: unknown = {};
            try {
              shipping = JSON.parse(String(shipping_json));
            } catch (error) {
              if (error instanceof SyntaxError) error.message = "Invalid stored JSON";
              if (!(error instanceof Error && error.name === "AbortError"))
                logError("payments.shop.shipping", error);
            }
            return {
              ...order,
              shipping,
              items: (lines ?? [])
                .filter((line) => line.order_id === row.id)
                .map((line) => ({
                  product_id: line.product_id,
                  title: line.title,
                  price_minor: line.price_minor,
                  quantity: line.quantity,
                })),
            };
          });
        } else output[name] = rows;
      }),
  );
  return { ...output, next };
}

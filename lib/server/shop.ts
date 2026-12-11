import {
  readTags,
  readSpecs,
  readVariants,
  readGallery,
  readDimensions,
} from "../domain/shop-read-dto";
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
  sku?: string | null;
  brand?: string | null;
  subtitle?: string | null;
  description?: string | null;
  collection?: string | null;
  category?: string | null;
  tags_json?: string | null;
  compare_at_minor?: number | null;
  cost_minor?: number | null;
  member_discount_pct?: number | null;
  loyalty_points_multiplier?: number | null;
  fulfillment_type?: string | null;
  requires_ffl?: number | null;
  age_gate?: number | null;
  requires_adult_signature?: number | null;
  weight_grams?: number | null;
  dimensions_json?: string | null;
  gtin?: string | null;
  mpn?: string | null;
  condition?: string | null;
  low_stock_threshold?: number | null;
  featured?: number | null;
  badge?: string | null;
  specs_json?: string | null;
  variants_json?: string | null;
  video_url?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_focus_keyword?: string | null;
  image_alt?: string | null;
  gallery_json?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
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
function optionalShopText(value: unknown, maximum = 200, allowNewlines = false): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new ShopError("SHOP_INPUT_INVALID");
  const trimmed = value.trim();
  if (!trimmed) return null;
  const controlPattern = allowNewlines
    ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
    : /[\u0000-\u001f\u007f]/;
  if (trimmed.length > maximum || controlPattern.test(trimmed))
    throw new ShopError("SHOP_INPUT_INVALID");
  return trimmed;
}
function optionalShopInt(value: unknown, minimum: number, maximum: number): number | null {
  if (value === undefined || value === null || value === "") return null;
  return shopInteger(value, minimum, maximum);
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
const LISTING_FIELDS =
  "id,slug,title,price_minor,currency,stock,image_key,brand,collection,compare_at_minor,member_discount_pct,loyalty_points_multiplier,badge,image_alt,featured";
const PUBLIC_FIELDS =
  "id,slug,title,price_minor,currency,stock,image_key,brand,collection,compare_at_minor,member_discount_pct,loyalty_points_multiplier,badge,image_alt,featured,sku,subtitle,description,category,tags_json,fulfillment_type,requires_ffl,age_gate,requires_adult_signature,gtin,mpn,condition,specs_json,variants_json,video_url,seo_title,seo_description,gallery_json,updated_at";
const STUDIO_FIELDS =
  "id,slug,title,price_minor,currency,stock,image_key,brand,collection,compare_at_minor,member_discount_pct,loyalty_points_multiplier,badge,image_alt,featured,sku,subtitle,description,category,tags_json,fulfillment_type,requires_ffl,age_gate,requires_adult_signature,gtin,mpn,condition,specs_json,variants_json,video_url,seo_title,seo_description,gallery_json,updated_at,status,version,cost_minor,weight_grams,dimensions_json,low_stock_threshold,seo_focus_keyword,created_at";
export type CatalogueOptions = { query?: string; collection?: string; sort?: string };
export async function shopCatalogue(
  cursor = "",
  db: ShopDatabase = getD1(),
  options: CatalogueOptions = {},
) {
  const query = (options.query ?? "").trim().toLowerCase();
  const collection = options.collection === "tngo-collabs" ? "tngo-collabs" : "all";
  const sort = ["price-asc", "price-desc"].includes(options.sort ?? "")
    ? options.sort!
    : "featured";
  if (cursor.length > 4000) throw new ShopError("SHOP_INPUT_INVALID");
  let after: [number, number, string] | null = null;
  if (cursor) {
    try {
      const value = JSON.parse(decodeURIComponent(cursor));
      if (
        !Array.isArray(value) ||
        value.length !== 6 ||
        value[0] !== query ||
        value[1] !== collection ||
        value[2] !== sort ||
        ![0, 1].includes(value[3]) ||
        !Number.isSafeInteger(value[4]) ||
        typeof value[5] !== "string" ||
        !value[5]
      )
        throw new Error();
      after = [value[3], value[4], value[5]];
    } catch {
      throw new ShopError("SHOP_INPUT_INVALID");
    }
  }
  const collabText = "LOWER(title || ' ' || slug || ' ' || COALESCE(badge,''))";
  const conditions = ["status='published'"];
  if (collection === "tngo-collabs")
    conditions.push(
      `(collection IN ('tngo-collabs','kit-boxes') OR ${["collab", "cerakote", "kit", "box", "limited", "edition"].map((word) => `instr(${collabText}, '${word}') > 0`).join(" OR ")})`,
    );
  const order =
    sort === "featured"
      ? "COALESCE(featured,0) DESC,id"
      : `price_minor ${sort === "price-asc" ? "ASC" : "DESC"},COALESCE(featured,0) DESC,id`;
  const matched: ShopProduct[] = [];
  // SQLite LOWER is ASCII-only. Filter display text in JS to retain the storefront's
  // Unicode case-folding and literal substring semantics, scanning only light rows.
  while (matched.length < 25) {
    const where = [...conditions],
      args: (string | number)[] = [];
    if (after) {
      const [featured, price, id] = after;
      const tie = "(COALESCE(featured,0) < ? OR (COALESCE(featured,0) = ? AND id > ?))";
      if (sort === "featured") {
        where.push(tie);
        args.push(featured, featured, id);
      } else {
        where.push(
          `(price_minor ${sort === "price-asc" ? ">" : "<"} ? OR (price_minor = ? AND ${tie}))`,
        );
        args.push(price, price, featured, featured, id);
      }
    }
    const batchSize = query ? 100 : 25;
    const result = await db
      .prepare(
        `SELECT ${LISTING_FIELDS} FROM shop_products WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ?`,
      )
      .bind(...args, batchSize)
      .all<ShopProduct>();
    const batch = result.results ?? [];
    matched.push(
      ...batch.filter(
        (row) =>
          !query ||
          `${row.title} ${row.slug} ${row.brand ?? ""} ${row.badge ?? ""}`
            .toLowerCase()
            .includes(query),
      ),
    );
    const lastScanned = batch.at(-1);
    if (batch.length < batchSize || !lastScanned) break;
    after = [lastScanned.featured ?? 0, lastScanned.price_minor, lastScanned.id];
  }
  const rows = matched.slice(0, 24),
    last = rows.at(-1);
  return {
    products: rows.map(publicListing),
    next:
      matched.length > 24 && last
        ? encodeURIComponent(
            JSON.stringify([
              query,
              collection,
              sort,
              last.featured ?? 0,
              last.price_minor,
              last.id,
            ]),
          )
        : null,
  };
}
export function publicListing(row: ShopProduct) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    price_minor: row.price_minor,
    currency: row.currency,
    stock: row.stock,
    image: row.image_key ? `/api/shop/images/${encodeURIComponent(row.id)}` : null,
    brand: row.brand ?? null,
    collection: row.collection ?? "all",
    compare_at_minor: row.compare_at_minor ?? null,
    member_discount_pct: row.member_discount_pct ?? 10,
    loyalty_points_multiplier: row.loyalty_points_multiplier ?? 10,
    badge: row.badge ?? null,
    featured: Boolean(row.featured),
    image_alt: row.image_alt ?? null,
  };
}
export async function listPublishedShopProductsForSeo(db: ShopDatabase = getD1()) {
  const result = await db
    .prepare(
      `SELECT ${PUBLIC_FIELDS} FROM shop_products WHERE status='published' ORDER BY updated_at DESC, id LIMIT 500`,
    )
    .all<ShopProduct>();
  return (result.results ?? []).map(publicProduct);
}
/** Strictly returns at most 4 featured published products for a brand page, plus total count to drive store clicks. */
export async function listFeaturedBrandProducts(
  brandName: string,
  limit = 4,
  db: ShopDatabase = getD1(),
) {
  const cleaned = brandName.trim();
  if (!cleaned) return { products: [], totalCount: 0 };
  const cap = Math.max(1, Math.min(4, limit));
  const [rows, countRow] = await Promise.all([
    db
      .prepare(
        `SELECT ${LISTING_FIELDS} FROM shop_products WHERE status='published' AND LOWER(TRIM(COALESCE(brand,'')))=LOWER(?) ORDER BY featured DESC, updated_at DESC, id LIMIT ?`,
      )
      .bind(cleaned, cap)
      .all<ShopProduct>(),
    db
      .prepare(
        "SELECT COUNT(*) AS count FROM shop_products WHERE status='published' AND LOWER(TRIM(COALESCE(brand,'')))=LOWER(?)",
      )
      .bind(cleaned)
      .first<{ count: number }>(),
  ]);
  return {
    products: (rows.results ?? []).slice(0, 4).map(publicListing),
    totalCount: Number(countRow?.count ?? 0),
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
    sku: row.sku ?? null,
    brand: row.brand ?? null,
    subtitle: row.subtitle ?? null,
    description: row.description ?? null,
    collection: row.collection ?? "all",
    category: row.category ?? null,
    tags: readTags(row.tags_json),
    compare_at_minor: row.compare_at_minor ?? null,
    member_discount_pct: row.member_discount_pct ?? 10,
    loyalty_points_multiplier: row.loyalty_points_multiplier ?? 10,
    fulfillment_type: row.fulfillment_type ?? "direct",
    requires_ffl: Boolean(row.requires_ffl),
    age_gate: row.age_gate ?? 18,
    requires_adult_signature: Boolean(row.requires_adult_signature),
    gtin: row.gtin ?? null,
    mpn: row.mpn ?? null,
    condition: row.condition ?? "new",
    featured: Boolean(row.featured),
    badge: row.badge ?? null,
    specs: readSpecs(row.specs_json),
    variants: readVariants(row.variants_json),
    video_url: row.video_url ?? null,
    seo_title: row.seo_title ?? null,
    seo_description: row.seo_description ?? null,
    image_alt: row.image_alt ?? null,
    gallery: readGallery(row.gallery_json),
    updated_at: row.updated_at ?? null,
  };
}
export async function shopProduct(slug: string, db: ShopDatabase = getD1()) {
  const row = await db
    .prepare(`SELECT ${PUBLIC_FIELDS} FROM shop_products WHERE slug=? AND status='published'`)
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
const VALID_COLLECTIONS = new Set([
  "all",
  "tngo-collabs",
  "range-gear",
  "apparel",
  "optics-parts",
  "kit-boxes",
]);
const VALID_FULFILLMENT = new Set(["direct", "ffl", "collab", "digital"]);
const VALID_CONDITIONS = new Set(["new", "refurbished", "used"]);

function sanitiseTags(raw: unknown): string {
  if (!Array.isArray(raw)) return "[]";
  const tags = raw
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 20);
  return JSON.stringify([...new Set(tags)]);
}

function sanitiseSpecs(raw: unknown): string {
  if (!Array.isArray(raw)) return "[]";
  const specs = raw
    .filter(
      (item): item is { label: string; value: string } =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as Record<string, unknown>).label === "string" &&
        typeof (item as Record<string, unknown>).value === "string",
    )
    .map((item) => ({
      label: item.label.trim().slice(0, 80),
      value: item.value.trim().slice(0, 200),
    }))
    .filter((item) => item.label && item.value)
    .slice(0, 30);
  return JSON.stringify(specs);
}

function sanitiseVariants(raw: unknown): string {
  if (!Array.isArray(raw)) return "[]";
  const variants = raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item, idx) => {
      const title = typeof item.title === "string" ? item.title.trim().slice(0, 120) : "";
      const sku = typeof item.sku === "string" ? item.sku.trim().slice(0, 64) : "";
      const priceMinor =
        typeof item.priceMinor === "number" &&
        Number.isSafeInteger(item.priceMinor) &&
        item.priceMinor > 0
          ? Math.min(item.priceMinor, 99999999)
          : 0;
      const stock =
        typeof item.stock === "number" && Number.isSafeInteger(item.stock) && item.stock >= 0
          ? Math.min(item.stock, 999999)
          : 0;
      const options: Record<string, string> = {};
      if (item.options && typeof item.options === "object" && !Array.isArray(item.options)) {
        for (const [k, v] of Object.entries(item.options as Record<string, unknown>)) {
          if (typeof v === "string" && k.trim() && v.trim()) {
            options[k.trim().slice(0, 40)] = v.trim().slice(0, 60);
          }
        }
      }
      return {
        id:
          typeof item.id === "string" && item.id.trim()
            ? item.id.trim().slice(0, 64)
            : `var_${idx + 1}`,
        title,
        sku,
        priceMinor,
        stock,
        options,
      };
    })
    .filter((v) => v.title)
    .slice(0, 50);
  return JSON.stringify(variants);
}

function sanitiseDimensions(raw: unknown): string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "{}";
  const obj = raw as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const key of ["lengthMm", "widthMm", "heightMm"]) {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val) && val > 0 && val <= 10000) {
      out[key] = Math.round(val);
    }
  }
  return JSON.stringify(out);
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

  const has = (key: string) => Object.prototype.hasOwnProperty.call(input, key);

  const sku = has("sku") ? optionalShopText(input.sku, 64) : (previous?.sku ?? null);
  const brand = has("brand") ? optionalShopText(input.brand, 100) : (previous?.brand ?? null);
  const subtitle = has("subtitle")
    ? optionalShopText(input.subtitle, 200)
    : (previous?.subtitle ?? null);
  const description = has("description")
    ? optionalShopText(input.description, 8000, true)
    : (previous?.description ?? null);
  const collectionRaw = has("collection")
    ? (optionalShopText(input.collection, 60) ?? "all")
    : (previous?.collection ?? "all");
  const collection = VALID_COLLECTIONS.has(collectionRaw) ? collectionRaw : "all";
  const category = has("category")
    ? optionalShopText(input.category, 160)
    : (previous?.category ?? null);
  const tagsJson = has("tags") ? sanitiseTags(input.tags) : (previous?.tags_json ?? "[]");
  const compareAtMinor = has("compareAtMinor")
    ? optionalShopInt(input.compareAtMinor, 1, 99999999)
    : (previous?.compare_at_minor ?? null);
  const costMinor = has("costMinor")
    ? optionalShopInt(input.costMinor, 0, 99999999)
    : (previous?.cost_minor ?? null);
  const memberDiscountPct = has("memberDiscountPct")
    ? shopInteger(input.memberDiscountPct, 0, 50)
    : (previous?.member_discount_pct ?? 10);
  const loyaltyPointsMultiplier = has("loyaltyPointsMultiplier")
    ? shopInteger(input.loyaltyPointsMultiplier, 0, 100)
    : (previous?.loyalty_points_multiplier ?? 10);
  const fulfillmentRaw = has("fulfillmentType")
    ? (optionalShopText(input.fulfillmentType, 40) ?? "direct")
    : (previous?.fulfillment_type ?? "direct");
  const fulfillmentType = VALID_FULFILLMENT.has(fulfillmentRaw) ? fulfillmentRaw : "direct";
  const requiresFfl = has("requiresFfl")
    ? input.requiresFfl
      ? 1
      : 0
    : (previous?.requires_ffl ?? (fulfillmentType === "ffl" ? 1 : 0));
  const ageGate = has("ageGate") ? (input.ageGate === 21 ? 21 : 18) : (previous?.age_gate ?? 18);
  const requiresAdultSignature = has("requiresAdultSignature")
    ? input.requiresAdultSignature
      ? 1
      : 0
    : (previous?.requires_adult_signature ?? 0);
  const weightGrams = has("weightGrams")
    ? optionalShopInt(input.weightGrams, 1, 500000)
    : (previous?.weight_grams ?? null);
  const dimensionsJson = has("dimensions")
    ? sanitiseDimensions(input.dimensions)
    : (previous?.dimensions_json ?? "{}");
  const gtin = has("gtin") ? optionalShopText(input.gtin, 32) : (previous?.gtin ?? null);
  const mpn = has("mpn") ? optionalShopText(input.mpn, 64) : (previous?.mpn ?? null);
  const conditionRaw = has("condition")
    ? (optionalShopText(input.condition, 32) ?? "new")
    : (previous?.condition ?? "new");
  const condition = VALID_CONDITIONS.has(conditionRaw) ? conditionRaw : "new";
  const lowStockThreshold = has("lowStockThreshold")
    ? shopInteger(input.lowStockThreshold, 0, 10000)
    : (previous?.low_stock_threshold ?? 5);
  const featured = has("featured") ? (input.featured ? 1 : 0) : (previous?.featured ?? 0);
  const badge = has("badge") ? optionalShopText(input.badge, 40) : (previous?.badge ?? null);
  const specsJson = has("specs") ? sanitiseSpecs(input.specs) : (previous?.specs_json ?? "[]");
  const variantsJson = has("variants")
    ? sanitiseVariants(input.variants)
    : (previous?.variants_json ?? "[]");
  const videoUrlRaw = has("videoUrl")
    ? optionalShopText(input.videoUrl, 300)
    : (previous?.video_url ?? null);
  const videoUrl =
    videoUrlRaw && (videoUrlRaw.startsWith("/") || /^https?:\/\//i.test(videoUrlRaw))
      ? videoUrlRaw
      : null;
  const seoTitle = has("seoTitle")
    ? optionalShopText(input.seoTitle, 120)
    : (previous?.seo_title ?? null);
  const seoDescription = has("seoDescription")
    ? optionalShopText(input.seoDescription, 320)
    : (previous?.seo_description ?? null);
  const seoFocusKeyword = has("seoFocusKeyword")
    ? optionalShopText(input.seoFocusKeyword, 100)
    : (previous?.seo_focus_keyword ?? null);
  const imageAlt = has("imageAlt")
    ? optionalShopText(input.imageAlt, 200)
    : (previous?.image_alt ?? null);

  const row = previous
    ? await db
        .prepare(
          `UPDATE shop_products SET
            slug=?,title=?,price_minor=?,stock=?,status=?,
            sku=?,brand=?,subtitle=?,description=?,collection=?,category=?,tags_json=?,
            compare_at_minor=?,cost_minor=?,member_discount_pct=?,loyalty_points_multiplier=?,
            fulfillment_type=?,requires_ffl=?,age_gate=?,requires_adult_signature=?,
            weight_grams=?,dimensions_json=?,gtin=?,mpn=?,condition=?,
            low_stock_threshold=?,featured=?,badge=?,specs_json=?,variants_json=?,
            video_url=?,seo_title=?,seo_description=?,seo_focus_keyword=?,image_alt=?,
            version=version+1,updated_at=CURRENT_TIMESTAMP
          WHERE id=? AND version=? RETURNING id,version`,
        )
        .bind(
          slug,
          title,
          price,
          stock,
          status,
          sku,
          brand,
          subtitle,
          description,
          collection,
          category,
          tagsJson,
          compareAtMinor,
          costMinor,
          memberDiscountPct,
          loyaltyPointsMultiplier,
          fulfillmentType,
          requiresFfl,
          ageGate,
          requiresAdultSignature,
          weightGrams,
          dimensionsJson,
          gtin,
          mpn,
          condition,
          lowStockThreshold,
          featured,
          badge,
          specsJson,
          variantsJson,
          videoUrl,
          seoTitle,
          seoDescription,
          seoFocusKeyword,
          imageAlt,
          id,
          previous.version,
        )
        .first()
    : await db
        .prepare(
          `INSERT INTO shop_products(
            id,slug,title,price_minor,stock,status,
            sku,brand,subtitle,description,collection,category,tags_json,
            compare_at_minor,cost_minor,member_discount_pct,loyalty_points_multiplier,
            fulfillment_type,requires_ffl,age_gate,requires_adult_signature,
            weight_grams,dimensions_json,gtin,mpn,condition,
            low_stock_threshold,featured,badge,specs_json,variants_json,
            video_url,seo_title,seo_description,seo_focus_keyword,image_alt
          ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          RETURNING id,version`,
        )
        .bind(
          id,
          slug,
          title,
          price,
          stock,
          status,
          sku,
          brand,
          subtitle,
          description,
          collection,
          category,
          tagsJson,
          compareAtMinor,
          costMinor,
          memberDiscountPct,
          loyaltyPointsMultiplier,
          fulfillmentType,
          requiresFfl,
          ageGate,
          requiresAdultSignature,
          weightGrams,
          dimensionsJson,
          gtin,
          mpn,
          condition,
          lowStockThreshold,
          featured,
          badge,
          specsJson,
          variantsJson,
          videoUrl,
          seoTitle,
          seoDescription,
          seoFocusKeyword,
          imageAlt,
        )
        .first();
  if (!row) throw new ShopError("SHOP_PRODUCT_CHANGED", 409);
  return row;
}

export async function bulkSaveShopProducts(
  items: unknown,
  db: ShopDatabase = getD1(),
): Promise<{ created: number; updated: number; errors: Array<{ row: number; error: string }> }> {
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    throw new ShopError("SHOP_INPUT_INVALID");
  }
  let created = 0;
  let updated = 0;
  const errors: Array<{ row: number; error: string }> = [];
  for (let idx = 0; idx < items.length; idx++) {
    const raw = items[idx];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push({ row: idx + 1, error: "Invalid row object" });
      continue;
    }
    const item = raw as Record<string, unknown>;
    try {
      const slug = typeof item.slug === "string" ? item.slug.trim() : "";
      const existing = slug
        ? await db
            .prepare("SELECT id, version FROM shop_products WHERE slug=?")
            .bind(slug)
            .first<{ id: string; version: number }>()
        : null;
      if (existing) {
        await saveShopProduct({ ...item, id: existing.id, version: existing.version }, db);
        updated += 1;
      } else {
        await saveShopProduct(item, db);
        created += 1;
      }
    } catch (error) {
      errors.push({
        row: idx + 1,
        error: error instanceof ShopError ? error.code : "SHOP_INPUT_INVALID",
      });
    }
  }
  return { created, updated, errors };
}

export async function syncShopProductGalleryJson(productId: string, db: ShopDatabase = getD1()) {
  const { results } = await db
    .prepare(
      "SELECT id, alt_text FROM shop_product_images WHERE product_id=? ORDER BY sort_order ASC, created_at ASC, id ASC",
    )
    .bind(productId)
    .all<{ id: string; alt_text: string }>();
  const gallery = (results ?? []).map((row) => ({
    id: row.id,
    url: `/api/shop/gallery/${encodeURIComponent(productId)}/${encodeURIComponent(row.id)}`,
    alt: row.alt_text,
  }));
  await db
    .prepare("UPDATE shop_products SET gallery_json=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
    .bind(JSON.stringify(gallery), productId)
    .run();
  return gallery;
}
export async function shopStudio(db: ShopDatabase = getD1(), tab = "products", cursor = "") {
  const tables = {
    products: { table: "shop_products", key: "id", fields: STUDIO_FIELDS },
    orders: {
      table: "shop_orders",
      key: "id",
      fields: "id,amount_minor,currency,status,refunded_minor,created_at",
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
  tab = tab || "products";
  if (!Object.hasOwn(tables, tab) || cursor.length > 300) throw new ShopError("SHOP_INPUT_INVALID");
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
      .filter(([name]) => name === tab)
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
            return {
              id: row.id,
              amount_minor: row.amount_minor,
              currency: row.currency,
              status: row.status,
              refunded_minor: row.refunded_minor,
              created_at: row.created_at,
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
        } else if (name === "products")
          output[name] = rows.map((row) => {
            const dto = Object.fromEntries(STUDIO_FIELDS.split(",").map((key) => [key, row[key]]));
            return {
              ...dto,
              tags_json: JSON.stringify(readTags(row.tags_json as string)),
              specs_json: JSON.stringify(readSpecs(row.specs_json as string)),
              variants_json: JSON.stringify(readVariants(row.variants_json as string)),
              gallery_json: JSON.stringify(readGallery(row.gallery_json as string)),
              dimensions_json: JSON.stringify(readDimensions(row.dimensions_json as string)),
            };
          });
        else
          output[name] = rows.map((row) =>
            Object.fromEntries(source.fields.split(",").map((key) => [key, row[key]])),
          );
      }),
  );
  return { ...output, next };
}

import { logError } from "./log";
import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { getCustomerContext } from "./customer-context";
import { requireSameOrigin } from "./request";
import { requireStudioOwner } from "./studio";
import { JsonBodyError, readJsonBody } from "./json-body";
import { sanitiseFlareWebp } from "../domain/social";
import { sha256Hex } from "./crypto";
import { accountRequestScope, accountScopeMatches } from "./account-scope";
import {
  ShopError,
  shopCatalogue,
  shopProduct,
  shopCart,
  saveShopCart,
  shopOrders,
  shopOrder,
  shopStudio,
  shopWriteLimit,
  saveShopProduct,
  type ShopProduct,
} from "./shop";
import { startShopCheckout, requestShopRefund } from "./shop-stripe";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
export async function shopRoute(request: Request, parts: string[]) {
  try {
    const path = parts.join("/"),
      write = !["GET", "HEAD"].includes(request.method),
      db = getD1().withSession("first-primary");
    if (write) {
      const denied = requireSameOrigin(request);
      if (denied) return denied;
    }
    if (request.method === "GET" && path === "products")
      return json(await shopCatalogue(new URL(request.url).searchParams.get("after") ?? "", db));
    if (request.method === "GET" && parts[0] === "products" && parts.length === 2) {
      try {
        return json({ product: await shopProduct(parts[1], db) });
      } catch (error) {
        if (error instanceof ShopError && error.code === "SHOP_NOT_FOUND")
          return json({ product: null });
        throw error;
      }
    }
    if (request.method === "GET" && parts[0] === "images" && parts.length === 2) {
      const row = await db
        .prepare("SELECT image_key FROM shop_products WHERE id=? AND status='published'")
        .bind(parts[1])
        .first<{ image_key: string | null }>();
      if (!row?.image_key) throw new ShopError("SHOP_NOT_FOUND", 404);
      const object = await env.BUCKET.get(row.image_key);
      if (!object) throw new ShopError("SHOP_NOT_FOUND", 404);
      return new Response(object.body, {
        headers: {
          "content-type": object.httpMetadata?.contentType ?? "image/jpeg",
          "cache-control": "public, max-age=0, must-revalidate",
          "x-content-type-options": "nosniff",
        },
      });
    }
    const user = getCustomerContext()?.user;
    if (!user) return json({ error: "SIGN_IN_REQUIRED" }, 401);
    if (write && !(await accountScopeMatches(request, user.accountUserId)))
      throw new ShopError("SHOP_ACCOUNT_CHANGED", 409);
    if (write) await shopWriteLimit(await sha256Hex(`shop\n${user.accountUserId}`), db);
    const account = user.accountUserId;
    if (parts[0] === "studio") {
      const auth = await requireStudioOwner(request, { sameOrigin: write });
      if (auth.response) return auth.response;
      if (request.method === "GET" && path === "studio")
        return json({
          scope: await accountRequestScope(account),
          ...(await shopStudio(
            db,
            new URL(request.url).searchParams.get("tab") ?? "",
            new URL(request.url).searchParams.get("after") ?? "",
          )),
        });
      if (request.method === "POST" && path === "studio/products")
        return json(await saveShopProduct(await record(request), db), 201);
      if (request.method === "POST" && path === "studio/refunds") {
        const body = await record(request);
        if (typeof body.orderId !== "string") throw new ShopError("SHOP_INPUT_INVALID");
        return json(
          await requestShopRefund(
            body.orderId,
            body.amountMinor,
            request.headers.get("idempotency-key") ?? "",
            account,
            db,
          ),
        );
      }
      if (request.method === "PUT" && parts[1] === "images" && parts.length === 3) {
        const product = await db
          .prepare("SELECT * FROM shop_products WHERE id=?")
          .bind(parts[2])
          .first<ShopProduct>();
        if (!product) throw new ShopError("SHOP_NOT_FOUND", 404);
        const length = Number(request.headers.get("content-length") ?? 0);
        if (length > 8 * 1024 * 1024) throw new ShopError("SHOP_IMAGE_TOO_LARGE", 413);
        if (!request.body) throw new ShopError("SHOP_IMAGE_INVALID");
        const reader = request.body.getReader(),
          chunks: Uint8Array[] = [];
        let size = 0;
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > 8 * 1024 * 1024) {
              await reader.cancel();
              throw new ShopError("SHOP_IMAGE_TOO_LARGE", 413);
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.length;
        }
        let image;
        try {
          image = sanitiseFlareWebp(bytes);
        } catch {
          throw new ShopError("SHOP_IMAGE_4_5_REQUIRED");
        }
        if (image.width < 1080 || image.height < 1350)
          throw new ShopError("SHOP_IMAGE_4_5_REQUIRED");
        if (request.headers.get("x-tngo-product-version") !== String(product.version))
          throw new ShopError("SHOP_PRODUCT_CHANGED", 409);
        const key = `shop/products/${product.id}/${crypto.randomUUID()}`;
        await env.BUCKET.put(key, image.bytes, { httpMetadata: { contentType: "image/webp" } });
        const saved = await db
          .prepare(
            "UPDATE shop_products SET image_key=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=? RETURNING id",
          )
          .bind(key, product.id, product.version)
          .first();
        if (!saved) {
          await env.BUCKET.delete(key);
          throw new ShopError("SHOP_PRODUCT_CHANGED", 409);
        }
        return json({ saved: true });
      }
    }
    if (path === "cart" && request.method === "GET")
      return json({ scope: await accountRequestScope(account), ...(await shopCart(account, db)) });
    if (path === "cart" && request.method === "PUT")
      return json({
        scope: await accountRequestScope(account),
        ...(await saveShopCart(account, await record(request), db)),
      });
    if (path === "checkout" && request.method === "POST")
      return json(
        await startShopCheckout(
          account,
          user.email,
          request.headers.get("idempotency-key") ?? "",
          db,
        ),
      );
    if (path === "orders" && request.method === "GET")
      return json(
        await shopOrders(account, new URL(request.url).searchParams.get("after") ?? "", db),
      );
    if (parts[0] === "orders" && parts.length === 2 && request.method === "GET")
      return json({
        scope: await accountRequestScope(account),
        ...(await shopOrder(account, parts[1], db)),
      });
    return json({ error: "SHOP_NOT_FOUND" }, 404);
  } catch (error) {
    if (error instanceof ShopError) {
      if (
        error.status >= 500 &&
        !request.signal.aborted &&
        !(error instanceof Error && error.name === "AbortError")
      )
        logError("payments.shop.dispatch", error, { request, status: error.status });
      return json({ error: error.code }, error.status);
    }
    if (error instanceof JsonBodyError)
      return json({ error: error.code }, error.code === "PAYLOAD_TOO_LARGE" ? 413 : 400);
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.shop.dispatch", error, { request, status: 503 });
    return json({ error: "SHOP_UNAVAILABLE" }, 503);
  }
}
async function record(request: Request) {
  const body = await readJsonBody(request, 8192);
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ShopError("SHOP_INPUT_INVALID");
  return body as Record<string, unknown>;
}

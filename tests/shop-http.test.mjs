import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
async function fixture(t) {
  const f = await d1Fixture(t);
  let user = null;
  let providerCalls = 0;
  const stored = new Map();
  f.db.withSession = (hint) => {
    assert.equal(hint, "first-primary");
    return f.db;
  };
  const subject = await loadD1Module("lib/domain/account-scope.ts");
  const scope = await loadD1Module("lib/server/account-scope.ts", subject);
  const context = {
    getCustomerContext: () => ({
      user,
      clerkSessionPresent: Boolean(user),
      canUseOwnerMembership: user?.accountUserId === "clerk:user_owner",
    }),
  };
  const requests = await loadD1Module("lib/server/request.ts", {
    ...context,
    getD1: () => f.db,
    sha256Hex: f.sha256Hex,
  });
  const auth = await loadD1Module("lib/server/studio.ts", {
    ...requests,
    getD1: () => f.db,
    ownerIdentityAllowed: () => user?.accountUserId === "clerk:user_owner",
  });
  const shop = await loadD1Module("lib/server/shop.ts", { getD1: () => f.db });
  const body = await loadD1Module("lib/server/json-body.ts");
  const image = await loadD1Module("lib/domain/social.ts");
  const http = await loadD1Module("lib/server/shop-http.ts", {
    ...requests,
    ...auth,
    ...shop,
    ...body,
    ...image,
    ...context,
    ...scope,
    getD1: () => f.db,
    env: {
      BUCKET: {
        get: async (key) => stored.get(key) ?? null,
        put: async (key, bytes, options) => {
          stored.set(key, { body: bytes, httpMetadata: options.httpMetadata });
        },
        delete: async (key) => {
          stored.delete(key);
        },
      },
    },
    sha256Hex: f.sha256Hex,
    startShopCheckout: async () => {
      providerCalls++;
      return {};
    },
    requestShopRefund: async () => {
      providerCalls++;
      return {};
    },
  });
  f.raw.exec(
    "INSERT INTO shop_products(id,slug,title,price_minor,stock,status) VALUES('p','p','Title',2500,3,'published')",
  );
  f.raw.exec(
    "INSERT INTO organization_memberships(id,organization_id,user_email,role,status,account_user_id) VALUES('shop_owner','org_tngo','owner@fixture.test','owner','active','clerk:user_owner')",
  );
  const setUser = (id) => {
    user = id ? { accountUserId: `clerk:user_${id}`, email: `${id}@fixture.test` } : null;
  };
  const handlers = await loadD1Module("app/api/shop/[...path]/route.ts", http);
  const dispatch = async (path, method = "GET", data, headers = {}) =>
    handlers[method](
      new Request(`https://tngo.tv/api/shop/${path}`, {
        method,
        headers: {
          "x-tngo-account-scope": user ? await scope.accountRequestScope(user.accountUserId) : "",
          ...(method === "GET"
            ? {}
            : { origin: "https://tngo.tv", "content-type": "application/json" }),
          ...headers,
        },
        ...(data === undefined
          ? {}
          : {
              body:
                typeof data === "string" || data instanceof Uint8Array
                  ? data
                  : JSON.stringify(data),
            }),
      }),
      { params: Promise.resolve({ path: path.split("?")[0].split("/") }) },
    );
  return { ...f, shop, dispatch, setUser, stored, providerCalls: () => providerCalls };
}
test("shop HTTP never treats caller identity headers as a customer session", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.dispatch("products")).status, 200);
  assert.equal(
    (
      await f.dispatch("cart", "GET", undefined, {
        "oai-authenticated-user-email": "owner@fixture.test",
        "oai-authenticated-user-id": "clerk:user_owner",
      })
    ).status,
    401,
  );
  assert.equal(
    (await f.dispatch("checkout", "POST", {}, { "idempotency-key": "checkout-key" })).status,
    401,
  );
  assert.equal(f.providerCalls(), 0);
});
test("shop HTTP rejects cross-origin and oversized bodies before account mutation", async (t) => {
  const f = await fixture(t);
  f.setUser("a");
  assert.equal(
    (
      await f.dispatch(
        "cart",
        "PUT",
        { productId: "p", quantity: 1 },
        { origin: "https://other.invalid" },
      )
    ).status,
    403,
  );
  assert.equal(
    (await f.dispatch("cart", "PUT", JSON.stringify({ padding: "x".repeat(9000) }))).status,
    413,
  );
  assert.equal((await f.dispatch("cart", "PUT", "{")).status, 400);
  assert.equal((await f.shop.shopCart("clerk:user_a")).items.length, 0);
});
test("shop HTTP scopes carts and orders to trusted account, ignoring caller account IDs", async (t) => {
  const f = await fixture(t);
  f.setUser("a");
  assert.equal(
    (
      await f.dispatch("cart", "PUT", {
        productId: "p",
        quantity: 1,
        accountUserId: "clerk:user_b",
        priceMinor: 1,
        currency: "EUR",
      })
    ).status,
    200,
  );
  assert.equal((await f.shop.shopCart("clerk:user_b")).items.length, 0);
  const order = await f.shop.prepareShopOrder("clerk:user_a", "checkout-key");
  f.setUser("b");
  assert.equal((await f.dispatch(`orders/${order.id}`)).status, 404);
  assert.deepEqual((await (await f.dispatch("orders")).json()).orders, []);
});
test("merchandise product mutations and refunds require actual Studio owner membership", async (t) => {
  const f = await fixture(t);
  f.setUser("a");
  assert.equal((await f.dispatch("studio")).status, 403);
  assert.equal(
    (
      await f.dispatch("studio/products", "POST", {
        title: "Title",
        slug: "new-product",
        priceMinor: 100,
        stock: 2,
        status: "draft",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.dispatch(
        "studio/refunds",
        "POST",
        { orderId: "arbitrary", amountMinor: 1 },
        { "idempotency-key": "refund-key" },
      )
    ).status,
    403,
  );
  assert.equal(f.providerCalls(), 0);
  f.setUser("owner");
  assert.equal((await f.dispatch("studio")).status, 200);
  assert.equal(
    (
      await f.dispatch("studio/products", "POST", {
        title: "Title",
        slug: "new-product",
        priceMinor: 100,
        stock: 2,
        status: "draft",
      })
    ).status,
    201,
  );
  assert.equal((await f.shop.shopCatalogue()).products.length, 1);
});
test("merchandise images refuse incorrect shapes without writing storage", async (t) => {
  const f = await fixture(t);
  f.setUser("owner");
  const response = await f.dispatch("studio/images/p", "PUT", "not an image", {
    "content-type": "image/png",
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "SHOP_IMAGE_4_5_REQUIRED");
});
test("Shop sign-in resumes through account orders while legacy return-path restrictions stay intact", async () => {
  const { safeAccountReturnTo } = await loadD1Module("lib/auth/customer.ts", {
    PAYWALL_ENFORCED: false,
  });
  assert.equal(safeAccountReturnTo("/shop/cart"), "/account");
  assert.equal(safeAccountReturnTo("/account/orders"), "/account/orders");
  assert.equal(safeAccountReturnTo("//other.invalid/shop"), "/account");
  assert.equal(safeAccountReturnTo("/shop\\cart"), "/account");
  const { isCustomerPath } = await loadD1Module("lib/server/customer-authentication.ts");
  for (const path of [
    "/shop",
    "/shop/cart",
    "/shop/item.rsc",
    "/api/shop/cart",
    "/api/shop/studio",
  ])
    assert.equal(isCustomerPath(path), true, path);
  assert.equal(isCustomerPath("/shopping"), false);
});

test("a stale account-switch scope cannot mutate the newly signed-in account", async (t) => {
  const f = await fixture(t);
  f.setUser("a");
  const scope = (await (await f.dispatch("cart")).json()).scope;
  f.setUser("b");
  assert.equal(
    (
      await f.dispatch(
        "cart",
        "PUT",
        { productId: "p", quantity: 1 },
        { "x-tngo-account-scope": scope },
      )
    ).status,
    409,
  );
  assert.equal((await f.shop.shopCart("clerk:user_b")).items.length, 0);
});

function imageBytes() {
  const chunk = (tag, payload) => {
    const value = Buffer.alloc(8 + payload.length + (payload.length % 2));
    value.write(tag);
    value.writeUInt32LE(payload.length, 4);
    payload.copy(value, 8);
    return value;
  };
  const pixels = Buffer.alloc(5);
  pixels[0] = 0x2f;
  pixels.writeUInt32LE((1079 | (1349 << 14)) >>> 0, 1);
  const image = Buffer.concat([
    Buffer.from("RIFF0000WEBP"),
    chunk("EXIF", Buffer.from("GPS location")),
    chunk("VP8L", pixels),
  ]);
  image.writeUInt32LE(image.length - 8, 4);
  return image;
}
test("merchandise image writes strip metadata, require a current product version and respect publication", async (t) => {
  const f = await fixture(t);
  f.setUser("owner");
  const image = imageBytes();
  assert.equal(
    (
      await f.dispatch("studio/images/p", "PUT", image, {
        "content-type": "image/webp",
        "x-tngo-product-version": "99",
      })
    ).status,
    409,
  );
  assert.equal(f.stored.size, 0);
  assert.equal(
    (
      await f.dispatch("studio/images/p", "PUT", image, {
        "content-type": "image/webp",
        "x-tngo-product-version": "1",
      })
    ).status,
    200,
  );
  assert.equal(f.stored.size, 1);
  const object = [...f.stored.values()][0];
  assert.equal(object.httpMetadata.contentType, "image/webp");
  assert.equal(Buffer.from(object.body).includes(Buffer.from("GPS location")), false);
  f.setUser(null);
  assert.equal((await f.dispatch("images/p")).status, 200);
  f.raw.exec("UPDATE shop_products SET status='archived' WHERE id='p'");
  assert.equal((await f.dispatch("images/p")).status, 404);
});

test("missing and unpublished products retain an empty public frame without failed requests", async (t) => {
  const f = await fixture(t);
  const missing = await f.dispatch("products/missing");
  assert.equal(missing.status, 200);
  assert.deepEqual(await missing.json(), { product: null });
  f.raw.exec("UPDATE shop_products SET status='draft' WHERE id='p'");
  const draft = await f.dispatch("products/p");
  assert.equal(draft.status, 200);
  assert.deepEqual(await draft.json(), { product: null });
  assert.equal((await (await f.dispatch("products")).json()).products.length, 0);
});

test("Studio read tabs authorize every role and omit bulk contact/provider data", async (t) => {
  const f = await fixture(t);
  const marker = "PRIVATE_STUDIO_SENTINEL";
  f.raw
    .prepare(
      "INSERT INTO shop_orders(id,account_user_id,checkout_key,amount_minor,currency,status,shipping_json,stripe_session_id) VALUES('read-only-order','clerk:user_a','read-only-key',2500,'USD','paid',?,?)",
    )
    .run(JSON.stringify({ name: marker, email: marker, address: { line1: marker } }), marker);
  f.raw.exec(
    "INSERT INTO organization_memberships(id,organization_id,user_email,role,status,account_user_id) VALUES('shop_editor','org_tngo','editor@fixture.test','brand_editor','active','clerk:user_editor')",
  );
  for (const identity of [null, "a", "editor", "owner"]) {
    f.setUser(identity);
    for (const tab of ["products", "orders", "refunds", "credits"]) {
      const check = await f.dispatch(`studio?tab=${tab}`);
      assert.equal(check.status, identity === "owner" ? 200 : identity ? 403 : 401);
    }
    const result = await f.dispatch("studio");
    assert.equal(result.status, identity === "owner" ? 200 : identity ? 403 : 401);
    if (identity === "owner") {
      const data = await result.json();
      assert.deepEqual(Object.keys(data).sort(), ["next", "products", "scope"]);
      assert.doesNotMatch(JSON.stringify(data), /PRIVATE_STUDIO_SENTINEL|shipping|stripe_/);
    }
  }
  for (const tab of ["products", "orders", "refunds", "credits"]) {
    const response = await f.dispatch(`studio?tab=${tab}`);
    const data = await response.json();
    assert.deepEqual(Object.keys(data).sort(), ["next", "scope", tab].sort());
    assert.doesNotMatch(JSON.stringify(data), /PRIVATE_STUDIO_SENTINEL|shipping/);
  }
  assert.equal(f.providerCalls(), 0);
});

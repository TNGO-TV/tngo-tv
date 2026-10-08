import assert from "node:assert/strict";
import test from "node:test";
import { timingSafeEqual } from "node:crypto";
import { load } from "./helpers/studios-fixture.mjs";
import { createBusinessBucketFixture } from "./support/odoo-business-bucket-fixture.mjs";

const catalog = await load("lib/server/odoo-business-catalog.ts");
const at = new Date().toISOString(), now = Date.parse(at);
const scope = { organizationId: "org_tngo", companyId: 1, websiteId: 1 };
const product = (id, kind, channelId) => ({ productId: id, templateId: id + 100, companyId: 1, websiteId: 1,
  kind, ...(channelId ? { channelId } : {}), title: "Synthetic product " + id, sourceRevision: at,
  active: true, websitePublished: true, price: { status: "available", amountMinor: 3500, currency: "USD" }, availability: "available" });
const envelope = () => {
  const products = [product(1, "physical_book"), product(2, "creator_merchandise", "channel_creator"),
    product(3, "instructor_merchandise", "channel_instructor"), product(4, "creator_merchandise", "channel_other")];
  return { schemaVersion: 1, sequence: 1, ...scope, catalog: { source: "odoo_native", updatedAt: at, products },
    mappings: products.map(p => ({ ...scope, storefrontKey: "product-" + p.productId, productId: p.productId, productRevision: at })),
    lastSync: { at, ok: true, code: "SYNCED", productCount: products.length } };
};

test("books, creators and instructors receive only their explicitly scoped Odoo products and counts", async () => {
  const f = createBusinessBucketFixture();
  await catalog.storeOdooBusinessCatalogSnapshot(f.bucket, envelope());
  const books = await catalog.getOdooBookCatalog(f.bucket, { now });
  assert.deepEqual(books.items.map(i => i.product.productId), [1]);
  assert.equal(books.productCount, 1); assert.equal(books.mappingCount, 1);
  for (const [channel, id] of [["channel_creator", 2], ["channel_instructor", 3], ["channel_other", 4]]) {
    const view = await catalog.getOdooMerchandiseCatalog(f.bucket, channel, { now });
    assert.deepEqual(view.items.map(i => i.product.productId), [id]);
    assert.equal(view.productCount, 1); assert.equal(view.mappingCount, 1);
  }
  assert.deepEqual((await catalog.getOdooMerchandiseCatalog(f.bucket, "channel_missing", { now })).items, []);
  assert.equal((await catalog.getOdooBookByStorefrontKey(f.bucket, "product-2", { now })).status, "unmapped");
});

test("unavailable merchandise never leaks to book or other-channel views and unavailable prices remain unset", async () => {
  for (const change of [
    p => { p.active = false; }, p => { p.websitePublished = false; },
    p => { p.availability = "unknown"; }, p => { p.availability = "unavailable"; },
    p => { p.price = { status: "unavailable" }; },
  ]) {
    const f = createBusinessBucketFixture(), value = envelope(); change(value.catalog.products[1]);
    await catalog.storeOdooBusinessCatalogSnapshot(f.bucket, value);
    const own = await catalog.getOdooMerchandiseCatalog(f.bucket, "channel_creator", { now });
    assert.equal(own.items.length, 1); assert.equal(own.items[0].product, null);
    assert.equal((await catalog.getOdooBookCatalog(f.bucket, { now })).items.length, 1);
    assert.equal((await catalog.getOdooMerchandiseCatalog(f.bucket, "channel_other", { now })).items.length, 1);
  }
  const f = createBusinessBucketFixture(); await catalog.storeOdooBusinessCatalogSnapshot(f.bucket, envelope());
  const stale = await catalog.getOdooMerchandiseCatalog(f.bucket, "channel_creator", { now: now + 86400001 });
  assert.equal(stale.status, "stale"); assert.deepEqual(stale.items, []); assert.equal(stale.productCount, null);
});

test("merchandise snapshots require explicit channel ownership, fixed company/website and strict fields", async () => {
  for (const change of [
    v => { delete v.catalog.products[1].channelId; },
    v => { v.catalog.products[1].channelId = "../other"; },
    v => { v.catalog.products[0].channelId = "channel_other"; },
    v => { v.catalog.products[1].companyId = 3; },
    v => { v.catalog.products[1].websiteId = 2; },
    v => { v.catalog.products[1].kind = "merchandise"; },
    v => { v.catalog.products[1].price.amountMinor = 34.99; },
    v => { v.catalog.products[1].checkoutUrl = "https://external.invalid/pay"; },
  ]) {
    const f = createBusinessBucketFixture(), value = envelope(); change(value);
    await assert.rejects(catalog.storeOdooBusinessCatalogSnapshot(f.bucket, value), { code: "INVALID_SNAPSHOT" });
    assert.equal(f.calls.length, 0);
  }
  const f = createBusinessBucketFixture();
  await assert.rejects(catalog.getOdooMerchandiseCatalog(f.bucket, "../other"), { code: "INVALID_ARGUMENT" });
  assert.equal(f.calls.length, 0);
});

test("channel reassignment cannot silently change a source revision or overwrite a concurrent snapshot", async () => {
  const f = createBusinessBucketFixture(), original = envelope();
  assert.equal((await catalog.storeOdooBusinessCatalogSnapshot(f.bucket, original)).code, "STORED");
  const changed = structuredClone(original); changed.sequence = 2; changed.catalog.products[1].channelId = "channel_other";
  assert.equal((await catalog.storeOdooBusinessCatalogSnapshot(f.bucket, changed)).code, "SOURCE_REVISION_CONFLICT");
  const later = new Date(now + 1000).toISOString(); changed.catalog.updatedAt = later; changed.lastSync.at = later;
  changed.catalog.products[1].sourceRevision = later; changed.mappings[1].productRevision = later;
  assert.equal((await catalog.storeOdooBusinessCatalogSnapshot(f.bucket, changed)).code, "STORED");
  assert.equal((await catalog.storeOdooBusinessCatalogSnapshot(f.bucket, changed)).code, "REPLAYED");
  assert.deepEqual((await catalog.getOdooMerchandiseCatalog(f.bucket, "channel_creator", { now: now + 1000 })).items, []);
});

test("catalog bridge requires dedicated server authentication, bounded JSON and fixed scope", async () => {
  const f = createBusinessBucketFixture(), token = "a".repeat(64);
  const env = { BUCKET: f.bucket, TNGO_ODOO_CATALOG_TOKEN: token };
  const auth = await load("lib/server/odoo-bridge-auth.ts", { timingSafeEqual });
  const body = await load("lib/server/odoo-bridge-body.ts");
  const route = await load("app/api/internal/odoo/business-catalog/route.ts", { env, ...catalog, ...auth, ...body });
  const request = (value = envelope(), headers = {}, suffix = "") => new Request("https://tngo.tv/api/internal/odoo/business-catalog" + suffix, {
    method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers }, body: JSON.stringify(value),
  });
  env.TNGO_ODOO_CATALOG_TOKEN = "";
  assert.equal((await route.POST(request())).status, 503);
  env.TNGO_ODOO_CATALOG_TOKEN = token;
  assert.equal((await route.POST(request(undefined, { authorization: "Bearer " + "b".repeat(64) }))).status, 401);
  for (const headers of [{ origin: "https://tngo.tv" }, { "content-encoding": "gzip" }, { "content-type": "text/plain" }]) {
    assert.equal((await route.POST(request(undefined, headers))).status, 400);
  }
  assert.equal((await route.POST(request(undefined, {}, "?companyId=3"))).status, 400);
  assert.equal((await route.POST(request({ ...envelope(), companyId: 3 }))).status, 400);
  assert.equal((await route.POST(request({ padding: "a".repeat(300000) }))).status, 413);
  assert.equal(f.calls.length, 0);
  const accepted = await route.POST(request());
  assert.equal(accepted.status, 200); assert.equal((await accepted.json()).code, "STORED");
  assert.equal(accepted.headers.get("cache-control"), "private, no-store");
  assert.equal((await (await route.POST(request())).json()).code, "REPLAYED");
});

test("channel endpoint authenticates before storage and uses only the server-resolved channel", async () => {
  const f = createBusinessBucketFixture(); await catalog.storeOdooBusinessCatalogSnapshot(f.bucket, envelope());
  let allowed = false;
  const route = await load("app/api/brand-studio/channels/[slug]/merchandise/route.ts", {
    env: { BUCKET: f.bucket }, ...catalog,
    requireBrandChannel: async (_request, slug, role) => {
      assert.equal(slug, "chosen-channel"); assert.equal(role, "brand_viewer");
      return allowed ? { channel: { id: "channel_creator" } } : { response: Response.json({ code: "FORBIDDEN" }, { status: 403 }) };
    },
  });
  const context = { params: Promise.resolve({ slug: "chosen-channel" }) };
  const request = suffix => new Request("https://tngo.tv/api/brand-studio/channels/chosen-channel/merchandise" + suffix);
  f.calls.length = 0;
  assert.equal((await route.GET(request(""), context)).status, 403); assert.equal(f.calls.length, 0);
  allowed = true;
  assert.equal((await route.GET(request("?channelId=channel_other"), context)).status, 400); assert.equal(f.calls.length, 0);
  const response = await route.GET(request(""), context), payload = await response.json();
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(payload.checkout, "not_activated"); assert.equal(payload.inventoryAuthority, "odoo");
  assert.deepEqual(payload.items.map(i => i.product.productId), [2]); assert.equal(payload.productCount, 1);
});

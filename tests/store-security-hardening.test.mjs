import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

const privateMarker = "PRIVATE_READ_SENTINEL";
const variant = {
  id: "blue",
  title: "Blue",
  sku: "CAP-B",
  priceMinor: 2500,
  stock: 3,
  options: { Color: "Blue", email: privateMarker, nested: { cost: privateMarker } },
  cost_minor: privateMarker,
  contact: { email: privateMarker },
};

test("JSON-LD preserves ordinary retail text and escapes every HTML-significant character", async () => {
  const { safeJsonLd } = await loadD1Module("lib/domain/safe-json-ld.ts");
  const value = {
    title: "Cotton cap & tote",
    description: "Size < 10 > 2",
    separators: "\u2028\u2029",
    quote: 'Cotton "Blue"',
  };
  const encoded = safeJsonLd(value);
  assert.doesNotMatch(encoded, /[<>&\u2028\u2029]/);
  assert.deepEqual(JSON.parse(encoded), value);
  for (const file of ["app/shop/page.tsx", "app/shop/[product]/page.tsx"]) {
    assert.match(readFileSync(file, "utf8"), /__html: safeJsonLd\(jsonLd\)/);
  }
});

test("paused guest endpoint never reads a body, calls a provider, or writes D1", async (t) => {
  const { raw, db } = await d1Fixture(t);
  const before = raw.prepare("SELECT total_changes() AS n").get().n;
  let bindingReads = 0;
  const { POST } = await loadD1Module("app/api/shop/guest-checkout/route.ts", {
    requireSameOrigin: () => null,
    getD1: () => {
      bindingReads++;
      return db;
    },
    createTwoACheckoutIntent: () => {
      throw new Error("Provider must not be called");
    },
  });
  const request = new Request("https://tngo.tv/api/shop/guest-checkout", {
    method: "POST",
    body: "{}",
  });
  request.json = () => {
    throw new Error("Body must not be read");
  };
  const response = await POST(request);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "GUEST_CHECKOUT_PAUSED");
  assert.equal(request.bodyUsed, false);
  assert.equal(bindingReads, 0);
  assert.equal(raw.prepare("SELECT total_changes() AS n").get().n, before);
  assert.equal(raw.prepare("SELECT count(*) AS n FROM shop_guest_checkouts").get().n, 0);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const denied = await loadD1Module("app/api/shop/guest-checkout/route.ts", {
    requireSameOrigin: () => new Response(null, { status: 403 }),
  });
  assert.equal((await denied.POST(request)).status, 403);
});

test("public and Studio nested read DTOs discard unknown fields, including malformed imported JSON", async (t) => {
  const { raw, db } = await d1Fixture(t);
  raw
    .prepare(
      "INSERT INTO shop_products(id,slug,title,price_minor,stock,status,cost_minor,variants_json,specs_json,gallery_json,tags_json,dimensions_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      "cap",
      "cotton-cap",
      "Cotton cap",
      2500,
      3,
      "published",
      987654,
      JSON.stringify([variant]),
      JSON.stringify([{ label: "Fabric", value: "Cotton", email: privateMarker }]),
      JSON.stringify([
        {
          id: "angle",
          url: "/api/shop/gallery/cap/angle",
          alt: "Cap side",
          address: privateMarker,
        },
      ]),
      JSON.stringify(["cotton", { email: privateMarker }]),
      JSON.stringify({ lengthMm: 10, address: privateMarker }),
    );
  const shop = await loadD1Module("lib/server/shop.ts", { getD1: () => db });
  const product = await shop.shopProduct("cotton-cap");
  assert.doesNotMatch(JSON.stringify(product), /PRIVATE_READ_SENTINEL|987654|cost_minor/);
  assert.deepEqual(product.variants[0].options, { Color: "Blue" });
  const listing = await shop.shopCatalogue();
  assert.equal("variants" in listing.products[0], false);
  const studio = await shop.shopStudio(db);
  assert.deepEqual(Object.keys(studio).sort(), ["next", "products"]);
  assert.equal(studio.products[0].cost_minor, 987654); // Authorized product economics remain available.
  assert.doesNotMatch(JSON.stringify(studio), /PRIVATE_READ_SENTINEL/);
  raw
    .prepare("UPDATE shop_products SET variants_json=?,specs_json=?,gallery_json=?,tags_json=?")
    .run("{}", "null", "[null,4]", "{}");
  const malformed = await shop.shopProduct("cotton-cap");
  assert.deepEqual(malformed.variants, []);
  assert.deepEqual(malformed.specs, []);
  assert.deepEqual(malformed.gallery, []);
  assert.deepEqual(malformed.tags, []);
});

test("catalogue traverses mixed featured and ordinary goods with identical global filters and stable sort ties", async (t) => {
  const { raw, db } = await d1Fixture(t);
  const rows = [];
  for (let i = 0; i < 77; i++) {
    const row = {
      id: `cap-${String(i).padStart(3, "0")}`,
      title: i % 5 === 0 ? "Limited cotton cap" : "Cotton cap",
      slug: `cotton-cap-${i}`,
      price: 1000 + (i % 4) * 100,
      featured: i % 3 === 0 ? 1 : 0,
      collection: i % 7 === 0 ? "tngo-collabs" : "all",
      brand: i % 2 ? "Cotton Works" : "Canvas",
      badge: "",
    };
    rows.push(row);
    raw
      .prepare(
        "INSERT INTO shop_products(id,slug,title,price_minor,stock,status,featured,collection,brand) VALUES(?,?,?,?,3,'published',?,?,?)",
      )
      .run(row.id, row.slug, row.title, row.price, row.featured, row.collection, row.brand);
  }
  const shop = await loadD1Module("lib/server/shop.ts", { getD1: () => db });
  for (const sort of ["featured", "price-asc", "price-desc"])
    for (const collection of ["all", "tngo-collabs"])
      for (const query of ["", "cotton works"]) {
        const options = { sort, collection, query },
          found = [];
        let cursor = "";
        do {
          const page = await shop.shopCatalogue(cursor, db, options);
          assert.ok(page.products.length <= 24);
          found.push(...page.products.map((p) => p.id));
          cursor = page.next;
        } while (cursor);
        const expected = rows
          .filter(
            (p) =>
              collection === "all" ||
              p.collection === "tngo-collabs" ||
              /collab|cerakote|kit|box|limited|edition/i.test(`${p.title} ${p.slug} ${p.badge}`),
          )
          .filter((p) => `${p.title} ${p.slug} ${p.brand} ${p.badge}`.toLowerCase().includes(query))
          .sort(
            (a, b) =>
              (sort === "featured" ? 0 : (a.price - b.price) * (sort === "price-asc" ? 1 : -1)) ||
              b.featured - a.featured ||
              a.id.localeCompare(b.id),
          )
          .map((p) => p.id);
        assert.deepEqual(found, expected);
        assert.equal(new Set(found).size, found.length);
      }

  raw.prepare("UPDATE shop_products SET brand='CAFÉ' WHERE id='cap-000'").run();
  const unicode = await shop.shopCatalogue("", db, { query: "café" });
  assert.deepEqual(
    unicode.products.map((p) => p.id),
    ["cap-000"],
  );
  const brand = await shop.listFeaturedBrandProducts("Cotton Works", 4, db);
  assert.equal(brand.products.length, 4);
  assert.equal(brand.products[0].featured, true);
  const first = await shop.shopCatalogue();
  await assert.rejects(
    () => shop.shopCatalogue(first.next, db, { sort: "price-asc" }),
    /SHOP_INPUT_INVALID/,
  );
  await assert.rejects(() => shop.shopCatalogue("invalid", db), /SHOP_INPUT_INVALID/);
});

test("DOMPurify is pinned to the compatible advisory-fixed runtime version", () => {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  assert.equal(lock.packages["node_modules/dompurify"].version, "3.5.0");
  assert.equal(lock.packages["node_modules/posthog-js"].dependencies.dompurify, "^3.4.13");
});

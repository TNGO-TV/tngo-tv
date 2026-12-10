import test from "node:test";
import assert from "node:assert/strict";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

test("Smart CSV Mapper auto-maps Shopify exports, strips HTML, and generates Google SEO", async () => {
  const csv = await loadD1Module("lib/domain/shop-csv-mapper.ts");
  const shopifyExport = [
    "Handle,Title,Body (HTML),Vendor,Type,Variant SKU,Variant Price,Variant Compare At Price,Variant Inventory Qty,Variant Barcode",
    `tngo-range-bag,"TNGO Pro Range Bag","<p>Heavyweight 1000D Cordura.<br/>Fits 3 pistols &amp; optics.</p>",TNGO,"Range Gear",TNGO-RB-01,"$129.00","$159.00",18,012345678905`,
  ].join("\n");

  const parsed = csv.parseRawCsv(shopifyExport);
  assert.equal(parsed.delimiter, ",");
  const mapping = csv.autoMapCsvHeaders(parsed.headers);
  assert.equal(mapping[0], "slug");
  assert.equal(mapping[1], "title");
  assert.equal(mapping[2], "description");
  assert.equal(mapping[3], "brand");
  assert.equal(mapping[5], "sku");
  assert.equal(mapping[6], "price");
  assert.equal(mapping[7], "compare_at");
  assert.equal(mapping[8], "stock");
  assert.equal(mapping[9], "gtin");

  const rows = csv.buildMappedCsvRows(parsed.rows, mapping, csv.DEFAULT_TRANSFORM_OPTIONS);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].error, undefined);
  assert.equal(rows[0].payload.priceMinor, 12900);
  assert.equal(rows[0].payload.compareAtMinor, 15900);
  assert.equal(rows[0].payload.stock, 18);
  assert.equal(rows[0].payload.description, "Heavyweight 1000D Cordura.\nFits 3 pistols & optics.");
  assert.ok(String(rows[0].payload.seoTitle).includes("TNGO Store"));
  assert.ok(String(rows[0].payload.seoDescription).length >= 80);
});

test("Smart CSV Mapper handles semicolon distributor sheets, auto-markup from dealer cost, FFL detection, and clean CSV export", async () => {
  const csv = await loadD1Module("lib/domain/shop-csv-mapper.ts");
  const distributorSheet = [
    "\uFEFFRSR Stock Number;UPC Code;Item Description;Manufacturer Name;Department Name;Dealer Cost;Qty Available",
    "GLPA195S203;764503037252;G19 Gen5 9mm Compact Pistol;Glock;Handguns;$450.00;12",
    "GLPA195S203-B;764503037253;G19 Gen5 9mm Compact Pistol;Glock;Handguns;$450.00;Out of Stock",
  ].join("\n");

  const parsed = csv.parseRawCsv(distributorSheet);
  assert.equal(parsed.delimiter, ";");
  const mapping = csv.autoMapCsvHeaders(parsed.headers);
  assert.equal(mapping[0], "sku");
  assert.equal(mapping[1], "gtin");
  assert.equal(mapping[2], "title");
  assert.equal(mapping[3], "brand");
  assert.equal(mapping[4], "category");
  assert.equal(mapping[5], "cost");
  assert.equal(mapping[6], "stock");

  const rows = csv.buildMappedCsvRows(parsed.rows, mapping, {
    ...csv.DEFAULT_TRANSFORM_OPTIONS,
    markupPctFromCost: 30,
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].error, undefined);
  assert.equal(rows[0].payload.costMinor, 45000);
  assert.equal(rows[0].payload.priceMinor, 58500); // $450 * 1.30
  assert.equal(rows[0].payload.requiresFfl, true);
  assert.equal(rows[0].payload.fulfillmentType, "ffl");
  assert.equal(rows[0].payload.ageGate, 21);
  // Deduplicated slugs for identical titles
  assert.notEqual(rows[0].payload.slug, rows[1].payload.slug);
  assert.equal(rows[1].payload.stock, 0);

  const cleanCsv = csv.serializeCleanTngoCsv(rows);
  assert.match(cleanCsv, /^title,slug,brand,sku,price,compare_at,cost,stock,/);
  assert.match(cleanCsv, /585\.00,,450\.00,12/);
});

test("Smart CSV Mapper handles tab-separated Excel pastes cleanly", async () => {
  const csv = await loadD1Module("lib/domain/shop-csv-mapper.ts");
  const tsv = [
    "Product Name\tMake\tRetail\tInventory",
    "Strike Eagle 1-8x24\tVortex\tUSD 399.99\tIn Stock",
  ].join("\n");

  const parsed = csv.parseRawCsv(tsv);
  assert.equal(parsed.delimiter, "\t");
  const mapping = csv.autoMapCsvHeaders(parsed.headers);
  const rows = csv.buildMappedCsvRows(parsed.rows, mapping, csv.DEFAULT_TRANSFORM_OPTIONS);
  assert.equal(rows[0].error, undefined);
  assert.equal(rows[0].payload.brand, "Vortex");
  assert.equal(rows[0].payload.priceMinor, 39999);
  assert.equal(rows[0].payload.stock, 10);
});

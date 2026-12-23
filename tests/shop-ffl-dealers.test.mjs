import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  googleMapsDirectionsUrl,
  parseAtfFflText,
  projectUsPoint,
} from "../lib/domain/ffl-directory.ts";
import { US_MAP_HEIGHT, US_MAP_WIDTH, US_STATE_SHAPES } from "../lib/domain/us-state-shapes.ts";
import { buildShopSitemapXml } from "../lib/domain/shop-seo.ts";
import { publicBrowsingPage } from "../lib/domain/public-browsing.ts";

test("parseAtfFflText parses official ATF tab/CSV format and filters out Type 03 C&R collectors", () => {
  const sampleAtf = [
    "LIC_REGN\tLIC_DIST\tLIC_CNTY\tLIC_TYPE\tLIC_XPRDTE\tLIC_SEQN\tLICENSE_NAME\tBUSINESS_NAME\tPREMISE_STREET\tPREMISE_CITY\tPREMISE_STATE\tPREMISE_ZIP_CODE\tVOICE_PHONE",
    "5\t74\t453\t01\t8A\t12345\tLONE STAR ARMORY LLC\tLONE STAR ARMORY\t100 CONGRESS AVE\tAUSTIN\tTX\t78701\t5125550199",
    "5\t74\t453\t03\t8A\t99999\tCOLLECTOR PERSON\t\t200 OAK ST\tAUSTIN\tTX\t78702\t5125550100",
    "9\t86\t013\t07\t9B\t54321\tDESERT PRECISION MFG INC\tDESERT PRECISION\t500 RANGE RD\tPHOENIX\tAZ\t85004\t6025550144",
  ].join("\n");

  const parsed = parseAtfFflText(sampleAtf);
  assert.equal(parsed.dealers.length, 2);
  assert.equal(parsed.skippedNonRetail, 1);
  assert.equal(parsed.skippedInvalid, 0);
  assert.equal(parsed.dealers[0].licenseNumber, "5-74-453-01-8A-12345");
  assert.equal(parsed.dealers[0].phone, "(512) 555-0199");
  assert.equal(parsed.dealers[1].state, "AZ");

  const dirUrl = googleMapsDirectionsUrl(parsed.dealers[0]);
  assert.match(dirUrl, /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
  const pt = projectUsPoint(null, null, "TX", parsed.dealers[0].licenseNumber);
  assert.ok(pt.x > 0 && pt.y > 0);
});

test("a dealer's pin lands inside the drawn shape of its own state", () => {
  const rings = (path) =>
    path
      .split("Z")
      .filter(Boolean)
      .map((ring) =>
        ring
          .slice(1)
          .split("L")
          .map((point) => point.split(" ").map(Number)),
      );
  const inside = ([x, y], ring) =>
    ring.reduce((hit, [ax, ay], index) => {
      const [bx, by] = ring[(index + 1) % ring.length];
      return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !hit : hit;
    }, false);
  assert.equal(US_STATE_SHAPES.length, 51);
  const cities = [
    ["TX", 30.2672, -97.7431],
    ["WA", 47.6588, -117.426],
    ["ME", 44.8016, -68.7712],
    ["FL", 28.5384, -81.3789],
    ["AZ", 33.4484, -112.074],
    ["RI", 41.7798, -71.4373],
    ["AK", 64.8378, -147.7164],
    ["HI", 19.7074, -155.4],
  ];
  for (const [code, lat, lng] of cities) {
    const { x, y } = projectUsPoint(lat, lng, code);
    assert.ok(x > 0 && x < US_MAP_WIDTH && y > 0 && y < US_MAP_HEIGHT, code);
    const state = US_STATE_SHAPES.find((shape) => shape.code === code);
    assert.ok(
      rings(state.path).some((ring) => inside([x, y], ring)),
      `${code} at ${x},${y}`,
    );
  }
});

test("0236_shop_ffl_dealers migration applies cleanly and supports indexed state/zip lookups", () => {
  const db = new DatabaseSync(":memory:");
  const sql = fs.readFileSync(
    path.join(process.cwd(), "drizzle/0236_shop_ffl_dealers.sql"),
    "utf8",
  );
  db.exec(sql);
  db.prepare(
    `INSERT INTO shop_ffl_dealers (
      license_number, license_type, business_name, dba_name, street, city, state, zip, phone,
      ffl_on_file, preferred, active, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  ).run(
    "5-74-453-01-8A-12345",
    "01",
    "LONE STAR ARMORY LLC",
    "LONE STAR ARMORY",
    "100 CONGRESS AVE",
    "AUSTIN",
    "TX",
    "78701",
    "(512) 555-0199",
    1,
    0,
    "2026-12-13T00:00:00.000Z",
  );

  const row = db
    .prepare("SELECT business_name, state, zip, ffl_on_file FROM shop_ffl_dealers WHERE zip = ?")
    .get("78701");
  assert.equal(row.business_name, "LONE STAR ARMORY LLC");
  assert.equal(row.state, "TX");
  assert.equal(row.ffl_on_file, 1);
  db.close();
});

test("/shop/dealers is public, indexed in sitemap, rewritten on shop.tngo.tv, and uses safeJsonLd", () => {
  assert.equal(publicBrowsingPage("/shop/dealers"), true);
  assert.match(buildShopSitemapXml([]), /\/shop\/dealers<\/loc>/);

  const root = process.cwd();
  const workerSrc = fs.readFileSync(path.join(root, "worker/index.ts"), "utf8");
  assert.match(workerSrc, /url\.pathname === "\/dealers"/);
  assert.match(workerSrc, /url\.pathname === "\/feed\.xml"/);

  const pageSrc = fs.readFileSync(path.join(root, "app/shop/dealers/page.tsx"), "utf8");
  assert.match(pageSrc, /safeJsonLd\(/);
  assert.doesNotMatch(pageSrc, /JSON\.stringify\(/);

  const cartSrc = fs.readFileSync(path.join(root, "app/shop/cart/page.tsx"), "utf8");
  assert.match(cartSrc, /<SelectedFflBanner\s*\/>/);

  const homeSrc = fs.readFileSync(path.join(root, "app/homepage-view.tsx"), "utf8");
  assert.match(homeSrc, /function LazyAutoplayVideo/);
  assert.match(homeSrc, /IntersectionObserver/);
});

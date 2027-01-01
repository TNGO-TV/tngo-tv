import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
const { indexablePublicRequest } = await load(
  "lib/domain/public-indexing.ts",
  await load("lib/domain/public-browsing.ts"),
);

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("shop.tngo.tv host routing, Clerk SSO, HSTS, and SEO indexing are wired cleanly", () => {
  const worker = read("worker/index.ts");
  assert.ok(worker.includes('url.hostname === "shop.tngo.tv"'));
  assert.ok(worker.includes('url.pathname = "/shop"'));
  assert.match(
    worker,
    /indexablePublicRequest\(url\.hostname, url\.pathname, env\.TNGO_PUBLIC_INDEXING_ENABLED\)/,
  );
  assert.equal(indexablePublicRequest("shop.tngo.tv", "/shop"), false);
  assert.equal(indexablePublicRequest("shop.tngo.tv", "/shop", "true"), true);
  assert.equal(indexablePublicRequest("shop.tngo.tv", "/shop/checkout", "true"), false);

  const clerk = read("lib/server/customer-authentication.ts");
  assert.ok(clerk.includes('"https://shop.tngo.tv"'));

  const headers = read("worker/security-headers.ts");
  assert.ok(headers.includes('"shop.tngo.tv"'));

  const access = read("lib/domain/access.ts");
  assert.match(access, /"\/shop": "visitor"/);
  assert.match(access, /"\/shop\/\[product\]": "visitor"/);
  assert.match(access, /"\/api\/shop\/guest-checkout": "visitor"/);
  assert.match(access, /"\/api\/shop\/loyalty": "visitor"/);
});

test("migration 0231 creates shop_loyalty_ledger and shop_guest_checkouts tables", () => {
  const journal = JSON.parse(read("drizzle/meta/_journal.json"));
  const db = new DatabaseSync(":memory:");
  try {
    for (const entry of journal.entries) {
      db.exec(read(`drizzle/${entry.tag}.sql`));
    }
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('shop_loyalty_ledger','shop_guest_checkouts') ORDER BY name",
      )
      .all()
      .map((r) => r.name);
    assert.deepEqual(tables, ["shop_guest_checkouts", "shop_loyalty_ledger"]);
  } finally {
    db.close();
  }
});

test("2A payment provider adapter stays strictly isolated from Stripe", () => {
  const payments = read("lib/server/shop-payments.ts");
  assert.ok(!payments.toLowerCase().includes("stripe.com"));
  assert.ok(payments.includes("authorize_net"));
  assert.ok(payments.includes("nmi"));
  assert.ok(payments.includes("fortis"));
  assert.ok(payments.includes("SHOP_LOYALTY_POINTS_PER_DOLLAR"));
  assert.ok(payments.includes("SHOP_MEMBER_DISCOUNT_PERCENT"));
});

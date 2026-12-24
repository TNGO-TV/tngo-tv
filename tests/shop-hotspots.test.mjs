import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";

const OWNER = "owner@fixture.test";

/** Builds a minimal valid PNG header (>= 30 bytes) with the requested pixel dimensions. */
function fakePng(width = 1920, height = 1080) {
  const bytes = new Uint8Array(32);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

/** Builds a minimal valid WebP (VP8X) header (>= 30 bytes) with the requested pixel dimensions. */
function fakeWebp(width = 1920, height = 1080) {
  const bytes = new Uint8Array(32);
  const ascii = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) bytes[offset + i] = str.charCodeAt(i);
  };
  ascii(0, "RIFF");
  ascii(8, "WEBP");
  ascii(12, "VP8X");
  const w = width - 1;
  const h = height - 1;
  bytes[24] = w & 0xff;
  bytes[25] = (w >> 8) & 0xff;
  bytes[26] = (w >> 16) & 0xff;
  bytes[27] = h & 0xff;
  bytes[28] = (h >> 8) & 0xff;
  bytes[29] = (h >> 16) & 0xff;
  return bytes;
}

async function setup() {
  const f = await studiosFixture();
  const { db, raw } = f;
  const bucketObjects = new Map();

  const env = {
    BUCKET: {
      put: async (key, body, opts) => {
        bucketObjects.set(key, {
          body,
          httpMetadata: opts?.httpMetadata ?? {},
        });
      },
      get: async (key) => bucketObjects.get(key) ?? null,
      delete: async (key) => {
        bucketObjects.delete(key);
      },
    },
  };

  const domain = await load("lib/domain/shop-hotspots.ts");
  const newsImage = await load("lib/domain/news-image.ts");
  const cryptoMod = await load("lib/server/crypto.ts");
  const d1Changes = await load("lib/server/d1-changes.ts");

  class BrandStudioInputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }

  const server = await load("lib/server/shop-hotspots.ts", {
    env,
    getD1: () => db,
    ...domain,
    ...newsImage,
    ...cryptoMod,
    ...d1Changes,
    BrandStudioInputError,
    apiError: (code, message, status = 400) => Response.json({ error: code, message }, { status }),
  });

  // Seed store products: 2 published (1 with compareAt & FFL, 1 without), 1 draft.
  const insertProduct = raw.prepare(
    `INSERT INTO shop_products
      (id, slug, title, brand, price_minor, compare_at_minor, currency, stock, status, requires_ffl, image_key)
     VALUES (?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?, ?)`,
  );
  insertProduct.run(
    "prod_chassis",
    "mdt-acc-elite-chassis",
    "MDT ACC Elite Chassis",
    "MDT",
    159995,
    179995,
    8,
    "published",
    0,
    "shop/products/prod_chassis/hero.webp",
  );
  insertProduct.run(
    "prod_rifle",
    "precision-match-action",
    "Precision Match Barreled Action",
    "POF USA",
    249500,
    null,
    3,
    "published",
    1,
    null,
  );
  insertProduct.run(
    "prod_draft",
    "unreleased-optic",
    "Unreleased Prototype Optic",
    "TNGO",
    129900,
    null,
    5,
    "draft",
    0,
    "shop/products/prod_draft/hero.webp",
  );

  return { domain, server, raw, bucketObjects };
}

test("domain helpers clamp coordinates, slugify titles, and validate scenes and pins", async () => {
  const { domain } = await setup();

  assert.equal(domain.clampCoordinate(-12.4), 0);
  assert.equal(domain.clampCoordinate(145.9), 100);
  assert.equal(domain.clampCoordinate(42.36), 42.4);
  assert.equal(domain.clampCoordinate(Number.NaN), 50);

  assert.equal(
    domain.slugifyHotspotTitle("  PRS Match Rifle (6mm Creedmoor)! "),
    "prs-match-rifle-6mm-creedmoor",
  );
  assert.equal(domain.slugifyHotspotTitle("!!!"), "build-scene");

  const validScene = domain.validateHotspotScene({
    title: "Precision Competition Build",
    subtitle: "Tap any part to add straight to your bag.",
    placement: "shop",
    status: "draft",
  });
  assert.equal(validScene.ok, true);
  assert.equal(validScene.scene.slug, "precision-competition-build");
  assert.equal(validScene.scene.placement, "shop");

  const badScene = domain.validateHotspotScene({ title: "A", placement: "invalid" });
  assert.equal(badScene.ok, false);

  const badPlacement = domain.validateHotspotScene({
    title: "Good Title",
    placement: "homepage",
  });
  assert.equal(badPlacement.ok, false);

  const validPin = domain.validateHotspotPin({
    productId: "prod_chassis",
    xPct: 33.44,
    yPct: 61.78,
    label: "Chassis",
  });
  assert.equal(validPin.ok, true);
  assert.equal(validPin.pin.xPct, 33.4);
  assert.equal(validPin.pin.yPct, 61.8);

  const outOfRangePin = domain.validateHotspotPin({
    productId: "prod_chassis",
    xPct: 101,
    yPct: 50,
  });
  assert.equal(outOfRangePin.ok, false);

  const missingProductPin = domain.validateHotspotPin({
    productId: "",
    xPct: 50,
    yPct: 50,
  });
  assert.equal(missingProductPin.ok, false);
});

test("scene CRUD, image validation, atomic pin replacement, and cascade deletion", async () => {
  const { server, raw, bucketObjects } = await setup();

  const created = await server.createHotspotScene(
    {
      title: "Match Rifle Setup",
      subtitle: "Built for 1,000-yard consistency.",
      placement: "both",
      status: "draft",
      imageAlt: "Precision match rifle side view",
    },
    OWNER,
  );
  assert.equal(created.status, "draft");
  assert.equal(created.image, null);
  assert.equal(created.pins.length, 0);

  // Reject invalid magic bytes and oversized uploads.
  await assert.rejects(
    server.saveHotspotSceneImage(
      created.id,
      new TextEncoder().encode("not an image at all"),
      OWNER,
    ),
    (error) => error.code === "HOTSPOT_IMAGE_INVALID",
  );
  await assert.rejects(
    server.saveHotspotSceneImage(created.id, new Uint8Array(8 * 1024 * 1024 + 1), OWNER),
    (error) => error.code === "HOTSPOT_IMAGE_TOO_LARGE",
  );

  // Upload valid PNG.
  const uploaded = await server.saveHotspotSceneImage(created.id, fakePng(1920, 1080), OWNER);
  assert.equal(uploaded.contentType, "image/png");
  assert.equal(uploaded.width, 1920);
  assert.equal(uploaded.height, 1080);
  assert.ok(bucketObjects.has(uploaded.imageKey));

  // Studio can read draft scene image, public cannot.
  const studioImg = await server.readHotspotSceneImage(created.id, false);
  assert.equal(studioImg?.contentType, "image/png");
  const publicImgDraft = await server.readHotspotSceneImage(created.id, true);
  assert.equal(publicImgDraft, null);

  // Save initial pins (2 published + 1 draft product).
  const withPins = await server.updateHotspotScene(
    created.id,
    {
      pins: [
        { productId: "prod_chassis", xPct: 45.2, yPct: 58.6, label: "Chassis" },
        { productId: "prod_rifle", xPct: 62.5, yPct: 41.0, label: "Action" },
        { productId: "prod_draft", xPct: 30.0, yPct: 22.0, label: "Draft Optic" },
      ],
    },
    OWNER,
  );
  assert.equal(withPins.pins.length, 3);

  // Replace pins atomically with just 1 pin and verify old pins are gone.
  const replaced = await server.updateHotspotScene(
    created.id,
    {
      title: "Match Rifle Setup v2",
      pins: [{ productId: "prod_chassis", xPct: 51.3, yPct: 49.7, label: "Main Chassis" }],
    },
    OWNER,
  );
  assert.equal(replaced.title, "Match Rifle Setup v2");
  assert.equal(replaced.pins.length, 1);
  assert.equal(replaced.pins[0].productId, "prod_chassis");
  assert.equal(replaced.pins[0].xPct, 51.3);

  const pinCountBeforeDelete = raw
    .prepare("SELECT COUNT(*) AS n FROM shop_hotspot_pins WHERE scene_id = ?")
    .get(created.id).n;
  assert.equal(pinCountBeforeDelete, 1);

  // Delete scene -> cascades pins and deletes R2 image.
  const deleted = await server.deleteHotspotScene(created.id);
  assert.deepEqual(deleted, { deleted: true, id: created.id });

  const pinCountAfterDelete = raw
    .prepare("SELECT COUNT(*) AS n FROM shop_hotspot_pins WHERE scene_id = ?")
    .get(created.id).n;
  assert.equal(pinCountAfterDelete, 0);
  assert.equal(bucketObjects.has(uploaded.imageKey), false);
});

test("public listing filters by published status, placement, image presence, and published products", async () => {
  const { server } = await setup();

  // 1. Published scene for 'shop' only (with 1 published pin + 1 draft product pin)
  const shopOnly = await server.createHotspotScene(
    {
      title: "Store Rifle Build",
      subtitle: "Shop-only build",
      placement: "shop",
      status: "published",
      sortOrder: 1,
    },
    OWNER,
  );
  await server.saveHotspotSceneImage(shopOnly.id, fakeWebp(1920, 1080), OWNER);
  await server.updateHotspotScene(
    shopOnly.id,
    {
      pins: [
        { productId: "prod_chassis", xPct: 40, yPct: 55, label: "Chassis" },
        { productId: "prod_draft", xPct: 60, yPct: 30, label: "Hidden Draft" },
      ],
    },
    OWNER,
  );

  // 2. Published scene for 'live-shopping' only
  const liveOnly = await server.createHotspotScene(
    {
      title: "Live Show Build",
      subtitle: "Featured on broadcast",
      placement: "live-shopping",
      status: "published",
      sortOrder: 2,
    },
    OWNER,
  );
  await server.saveHotspotSceneImage(liveOnly.id, fakePng(1920, 1080), OWNER);
  await server.updateHotspotScene(
    liveOnly.id,
    {
      pins: [{ productId: "prod_rifle", xPct: 55, yPct: 48, label: "Barreled Action" }],
    },
    OWNER,
  );

  // 3. Published scene for 'both'
  const bothScene = await server.createHotspotScene(
    {
      title: "Flagship Precision Build",
      subtitle: "Shown on both pages",
      placement: "both",
      status: "published",
      sortOrder: 0,
    },
    OWNER,
  );
  await server.saveHotspotSceneImage(bothScene.id, fakeWebp(1920, 1080), OWNER);
  await server.updateHotspotScene(
    bothScene.id,
    {
      pins: [
        { productId: "prod_chassis", xPct: 25, yPct: 60, label: "" },
        { productId: "prod_rifle", xPct: 70, yPct: 45, label: "" },
      ],
    },
    OWNER,
  );

  // 4. Draft scene (must never appear publicly)
  const draftScene = await server.createHotspotScene(
    { title: "Draft Build", placement: "both", status: "draft" },
    OWNER,
  );
  await server.saveHotspotSceneImage(draftScene.id, fakePng(), OWNER);
  await server.updateHotspotScene(
    draftScene.id,
    { pins: [{ productId: "prod_chassis", xPct: 50, yPct: 50 }] },
    OWNER,
  );

  // 5. Published scene with no image (must not appear publicly)
  const noImageScene = await server.createHotspotScene(
    { title: "Missing Photo Build", placement: "both", status: "published" },
    OWNER,
  );
  await server.updateHotspotScene(
    noImageScene.id,
    { pins: [{ productId: "prod_chassis", xPct: 50, yPct: 50 }] },
    OWNER,
  );

  // 6. Published scene whose only pin points to a draft product (must not appear publicly)
  const onlyDraftPinScene = await server.createHotspotScene(
    { title: "Draft Pin Only Build", placement: "both", status: "published" },
    OWNER,
  );
  await server.saveHotspotSceneImage(onlyDraftPinScene.id, fakePng(), OWNER);
  await server.updateHotspotScene(
    onlyDraftPinScene.id,
    { pins: [{ productId: "prod_draft", xPct: 50, yPct: 50 }] },
    OWNER,
  );

  // Verify 'shop' placement results
  const shopScenes = await server.listPublishedHotspotScenes("shop");
  assert.deepEqual(
    shopScenes.map((s) => s.id),
    [bothScene.id, shopOnly.id],
  );

  // Verify draft product pin was stripped from shopOnly
  const returnedShopOnly = shopScenes.find((s) => s.id === shopOnly.id);
  assert.equal(returnedShopOnly.pins.length, 1);
  assert.equal(returnedShopOnly.pins[0].product.id, "prod_chassis");
  assert.equal(returnedShopOnly.pins[0].product.priceMinor, 159995);
  assert.equal(returnedShopOnly.pins[0].product.compareAtMinor, 179995);
  assert.equal(returnedShopOnly.pins[0].product.image, "/api/shop/images/prod_chassis");
  assert.equal(returnedShopOnly.pins[0].product.href, "/shop/mdt-acc-elite-chassis");
  assert.equal(returnedShopOnly.pins[0].product.requiresFfl, false);

  // Verify 'live-shopping' placement results
  const liveScenes = await server.listPublishedHotspotScenes("live-shopping");
  assert.deepEqual(
    liveScenes.map((s) => s.id),
    [bothScene.id, liveOnly.id],
  );
  const returnedLiveOnly = liveScenes.find((s) => s.id === liveOnly.id);
  assert.equal(returnedLiveOnly.pins[0].product.requiresFfl, true);
  assert.equal(returnedLiveOnly.pins[0].product.image, null);

  // Published image can be read publicly
  const publicImg = await server.readHotspotSceneImage(shopOnly.id, true);
  assert.equal(publicImg?.contentType, "image/webp");

  // Studio desk sees all 6 scenes and only published catalogue products (2)
  const desk = await server.listStudioHotspotDesk();
  assert.equal(desk.scenes.length, 6);
  assert.deepEqual(desk.catalogue.map((p) => p.id).sort(), ["prod_chassis", "prod_rifle"]);
});

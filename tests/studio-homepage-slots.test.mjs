import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { d1Fixture } from "./support/academy-d1-fixture.mjs";

const root = path.resolve(import.meta.dirname, "..");

test("home_media table accepts upserted homepage slots via actual migrations", async (t) => {
  const { db } = await d1Fixture(t);
  await db
    .prepare(
      `INSERT INTO home_media(slot, mux_playback_id, image, width, height, title, alt, href, published)
       VALUES(?,?,?,?,?,?,?,?,?)
       ON CONFLICT(slot) DO UPDATE SET
         image = COALESCE(excluded.image, home_media.image),
         width = excluded.width,
         height = excluded.height,
         published = excluded.published`,
    )
    .bind(
      "hero",
      null,
      "/api/v1/homepage/assets/asset-hero-1",
      1920,
      1080,
      "Hero",
      "TNGO Hero",
      "",
      1,
    )
    .run();

  const row = await db
    .prepare("SELECT slot, image, width, height, published FROM home_media WHERE slot = ?")
    .bind("hero")
    .first();

  assert.deepEqual(
    { ...row },
    {
      slot: "hero",
      image: "/api/v1/homepage/assets/asset-hero-1",
      width: 1920,
      height: 1080,
      published: 1,
    },
  );
});

test("all brand and studio image uploaders wire shared in-browser auto-optimization", () => {
  const uploaders = [
    "app/studio/homepage/homepage-slots-panel.tsx",
    "app/brands/onboarding/brand-onboarding-form.tsx",
    "app/brand-studio/channel-appearance.tsx",
    "app/brand-studio/brand-flare-composer.tsx",
  ];
  for (const rel of uploaders) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    assert.match(
      src,
      /optimizeImageForSlot/,
      `${rel} should use shared optimizeImageForSlot helper`,
    );
  }
});

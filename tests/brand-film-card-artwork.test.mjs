import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { load } from "./helpers/studios-fixture.mjs";

test("published Archon film cards advertise correctly sized copies of their chosen artwork", async () => {
  const stems = [
    "archon-modular-grip-detail",
    "archon-type-b-slide-detail",
    "archon-pistol-lineup-red",
  ];
  const items = stems.map((id) => ({
    id,
    title: id,
    cardArtworkPath: `/brands/archon/media/${id}.webp`,
    showOnChannel: true,
    shortForm: false,
    playbackStatus: "ready",
    watchPagePath: `/watch/films/${id}`,
  }));
  const results = stems.map((id) => ({
    id,
    width: 1920,
    height: 1080,
    durationMs: 1000,
    version: "1",
    playbackId: id,
  }));
  const { getBrandMedia } = await load("lib/server/brand-presentation.ts", {
    ...(await load("lib/domain/brand-presentation.ts")),
    officialMedia: async () => Response.json({ items }),
    getD1: () => ({ prepare: () => ({ bind: () => ({ all: async () => ({ results }) }) }) }),
  });
  const { tiles } = await getBrandMedia("archon-firearms");
  assert.deepEqual(
    tiles.map((t) => t.image),
    items.map((i) => i.cardArtworkPath),
  );
  const dimensions = (path) =>
    sharp(fileURLToPath(new URL("../public" + path, import.meta.url))).metadata();
  for (const tile of tiles) {
    const original = await dimensions(tile.image);
    const candidates = tile.srcSet.split(", ").map((entry) => entry.split(" "));
    assert.deepEqual(
      candidates.map(([, w]) => w),
      ["384w", "640w", "1080w", "1440w", "1800w"],
    );
    for (const [path, descriptor] of candidates) {
      const { width, height } = await dimensions(path);
      assert.equal(descriptor, `${width}w`);
      assert.equal(height, Math.round((original.height * width) / original.width));
    }
  }
});

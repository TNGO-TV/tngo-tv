import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("published film cards retain the chosen artwork without a bundled derivative", async () => {
  const stems = [
    "test-film",
  ];
  const items = stems.map((id) => ({
    id,
    title: id,
    cardArtworkPath: `/test-art/${id}.webp`,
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
  const { tiles } = await getBrandMedia("test-channel");
  assert.deepEqual(
    tiles.map((t) => t.image),
    items.map((i) => i.cardArtworkPath),
  );
  for (const tile of tiles) assert.equal(tile.srcSet, undefined);
});

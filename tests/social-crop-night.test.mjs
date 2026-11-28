import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./helpers/studios-fixture.mjs";
const { flareCropRect } = await load("lib/domain/social-crop.ts");
test("Explicit 4:5 crop fills the output and clamps to source for portrait and landscape", () => {
  for (const [w, h] of [
    [1080, 1350],
    [4000, 2000],
    [1000, 4000],
  ])
    for (const zoom of [1, 2, 5])
      for (const offset of [-100, 0, 100]) {
        const crop = flareCropRect(w, h, zoom, offset, offset);
        assert.ok(crop.x >= -1e-9 && crop.y >= -1e-9);
        assert.ok(crop.x + crop.width <= w + 1e-9 && crop.y + crop.height <= h + 1e-9);
        assert.ok(Math.abs(crop.width / crop.height - 0.8) < 1e-9);
      }
});
test("Normalized offsets preserve source pixels through phone/desktop resize", () => {
  const before = flareCropRect(4000, 3000, 2, 70 / 350, 80 / 350),
    after = flareCropRect(4000, 3000, 2, 140 / 700, 160 / 700);
  assert.deepEqual(before, after);
  assert.throws(() => flareCropRect(0, 1000, 1, 0, 0));
  assert.throws(() => flareCropRect(1000, 1000, NaN, 0, 0));
});

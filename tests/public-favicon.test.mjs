import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PNG } from "pngjs";

test("the default icon for feed readers contains the approved transparent tab mark at browser sizes", async () => {
  const icon = await readFile(new URL("../public/favicon.ico", import.meta.url));
  assert.equal(icon.readUInt16LE(0), 0);
  assert.equal(icon.readUInt16LE(2), 1);
  const sizes = [];
  for (let i = 0; i < icon.readUInt16LE(4); i++) {
    const entry = 6 + 16 * i;
    const size = icon[entry],
      length = icon.readUInt32LE(entry + 8),
      offset = icon.readUInt32LE(entry + 12);
    const image = PNG.sync.read(icon.subarray(offset, offset + length));
    assert.equal(image.width, size);
    assert.equal(image.height, size);
    assert.equal(image.data[3], 0);
    assert.ok(image.data.some((value, index) => index % 4 === 3 && value === 255));
    sizes.push(size);
  }
  assert.deepEqual(sizes, [16, 32, 48]);
});

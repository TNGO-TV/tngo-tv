import test from "node:test";
import assert from "node:assert/strict";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const domain = await loadD1Module("lib/domain/social.ts");
const edit = await loadD1Module("lib/domain/story-edit.ts", domain);
const { sanitiseStoryMp4 } = await loadD1Module("lib/domain/social-mp4.ts", { ...domain, ...edit });
import { storyMp4Fixture as fixture } from "./support/social-mp4-fixture.mjs";

test("native MP4 metadata is removed without moving media or changing caller bytes", () => {
  const input = fixture(),
    original = Buffer.from(input),
    clean = sanitiseStoryMp4(input);
  assert.equal(clean.bytes.length, input.length);
  assert.deepEqual(input, original);
  for (const value of ["PRIVATE_LOCATION", "PRIVATE_ENCODER", "PRIVATE_TITLE_LOCATION"])
    assert.equal(Buffer.from(clean.bytes).includes(Buffer.from(value)), false);
  assert.equal(
    Buffer.from(clean.bytes).indexOf(Buffer.from("mdat")),
    input.indexOf(Buffer.from("mdat")),
  );
  assert.equal(clean.duration, 60);
  assert.equal(clean.width, 90);
  assert.equal(clean.height, 160);
});
test("native MP4 reports display geometry including portrait rotation and enforces shape and the 60-second bound", () => {
  const rotated = sanitiseStoryMp4(fixture({ width: 160, height: 90, rotation: true }));
  assert.equal(rotated.width, 90);
  assert.equal(rotated.height, 160);
  const landscape = sanitiseStoryMp4(fixture({ width: 160, height: 90 }));
  assert.equal(landscape.width, 160);
  assert.equal(landscape.height, 90);
  for (const options of [{ seconds: 61 }, { seconds: 0 }])
    assert.throws(() => sanitiseStoryMp4(fixture(options)), /STORY_9_16_MAX_60_SECONDS/);
  assert.throws(
    () => sanitiseStoryMp4(fixture({ width: 400, height: 90 })),
    /STORY_SHAPE_UNSUPPORTED/,
  );
});
test("Story edits choose a 9:16 window and a range of at most 60 seconds", () => {
  assert.equal(edit.storyEdit(90, 160, 30, null), null);
  assert.equal(edit.storyEdit(90, 160, 30, { x: 0.2, y: 0.9, zoom: 1, start: 0, end: 30 }), null);
  const wide = edit.storyEdit(1920, 1080, 20, { x: 1, y: 0.5, zoom: 1, start: 2, end: 12 });
  assert.equal(wide.height, 1);
  assert.equal(wide.top, 0);
  assert.ok(Math.abs(wide.width - 0.3164) < 0.0001);
  assert.ok(Math.abs(wide.left + wide.width - 1) < 0.0002);
  assert.equal(wide.start, 2);
  assert.equal(wide.end, 12);
  const zoomed = edit.storyEdit(1080, 1920, 10, { x: 0.5, y: 0.5, zoom: 2 });
  assert.equal(zoomed.width, 0.5);
  assert.equal(zoomed.height, 0.5);
  assert.equal(zoomed.left, 0.25);
  assert.equal(zoomed.top, 0.25);
  for (const bad of [
    { zoom: 4 },
    { x: -1 },
    { start: 5, end: 5.1 },
    { start: 0, end: 61 },
    { end: 31 },
    "whole",
    { zoom: "2" },
  ])
    assert.throws(() => edit.storyEdit(1080, 1920, 30, bad), /STORY_EDIT_INVALID/);
  const placement = edit.storyPlacement(zoomed);
  assert.equal(placement.width, 2);
  assert.equal(placement.left, -0.5);
  assert.deepEqual(edit.parseStoryEdit(JSON.stringify(zoomed)), zoomed);
  assert.equal(edit.parseStoryEdit('{"left":2}'), null);
});
test("native MP4 rejects external references, fragmented media, malformed sizes and excessive inputs", () => {
  assert.throws(() => sanitiseStoryMp4(fixture({ external: true })));
  assert.throws(() =>
    sanitiseStoryMp4(
      Buffer.concat([fixture(), Buffer.from([0, 0, 0, 12, 109, 111, 111, 102, 0, 0, 0, 0])]),
    ),
  );
  const truncated = fixture();
  truncated.writeUInt32BE(0x7fffffff);
  assert.throws(() => sanitiseStoryMp4(truncated));
  assert.throws(() => sanitiseStoryMp4(new Uint8Array(20 * 1024 * 1024 + 1)));
});

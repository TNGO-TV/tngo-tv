import test from 'node:test';
import assert from 'node:assert/strict';
import { loadD1Module } from './support/academy-d1-fixture.mjs';
const domain = await loadD1Module('lib/domain/social.ts');
const { sanitiseStoryMp4 } = await loadD1Module('lib/domain/social-mp4.ts', domain);
import { storyMp4Fixture as fixture } from './support/social-mp4-fixture.mjs';

test('native MP4 metadata is removed without moving media or changing caller bytes', () => {
  const input = fixture(), original = Buffer.from(input), clean = sanitiseStoryMp4(input);
  assert.equal(clean.bytes.length, input.length);assert.deepEqual(input, original);
  for (const value of ['PRIVATE_LOCATION', 'PRIVATE_ENCODER', 'PRIVATE_TITLE_LOCATION']) assert.equal(Buffer.from(clean.bytes).includes(Buffer.from(value)), false);
  assert.equal(Buffer.from(clean.bytes).indexOf(Buffer.from('mdat')), input.indexOf(Buffer.from('mdat')));
  assert.equal(clean.duration, 60);assert.equal(clean.width, 90);assert.equal(clean.height, 160);
});
test('native MP4 validates 9:16 display geometry including portrait rotation and the 60-second bound', () => {
  const rotated = sanitiseStoryMp4(fixture({ width: 160, height: 90, rotation: true }));assert.equal(rotated.width, 90);assert.equal(rotated.height, 160);
  for (const options of [{ width: 160, height: 90 }, { seconds: 61 }, { seconds: 0 }]) assert.throws(() => sanitiseStoryMp4(fixture(options)), /STORY_9_16_MAX_60_SECONDS/);
});
test('native MP4 rejects external references, fragmented media, malformed sizes and excessive inputs', () => {
  assert.throws(() => sanitiseStoryMp4(fixture({ external: true })));
  assert.throws(() => sanitiseStoryMp4(Buffer.concat([fixture(), Buffer.from([0,0,0,12,109,111,111,102,0,0,0,0])])));
  const truncated = fixture();truncated.writeUInt32BE(0x7fffffff);assert.throws(() => sanitiseStoryMp4(truncated));
  assert.throws(() => sanitiseStoryMp4(new Uint8Array(20 * 1024 * 1024 + 1)));
});

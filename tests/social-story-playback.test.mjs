import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("both Story viewers play through TngoPlayer, never a hand-built hls.js player", async () => {
  const [frames, screens, playback] = await Promise.all([
    read("app/social/social-frames.tsx"),
    read("app/social/story-screens.tsx"),
    read("app/social/story-playback.tsx"),
  ]);
  for (const viewer of [frames, screens]) {
    assert.doesNotMatch(viewer, /hls\.js|<video/);
    assert.match(viewer, /<StoryPlayback[\s\S]*?manifestUrl=\{playing\.url\}/);
  }
  assert.match(frames, /edit=\{edit\}/);
  assert.match(screens, /edit=\{null\}/);
  assert.match(
    playback,
    /<TngoPlayer[\s\S]*?mode="film"[\s\S]*?manifestUrl=\{manifestUrl\}[\s\S]*?startOnMount/,
  );
  assert.match(playback, /storyPlacement\(edit\)/);
});

test("an edited Story plays only its chosen part and window", async () => {
  const [playback, css] = await Promise.all([
    read("app/social/story-playback.tsx"),
    read("app/social/story-playback.css"),
  ]);
  assert.match(playback, /media\.currentTime = part\.start/);
  assert.match(
    playback,
    /media\.currentTime >= part\.end[\s\S]*?media\.pause\(\)[\s\S]*?finish\(\)/,
  );
  assert.match(playback, /removeEventListener\("timeupdate", progress\)/);
  assert.match(
    css,
    /\.storyWindow\.tngoPlayer video \{[^}]*left: var\(--story-left\);[^}]*object-fit: fill;/,
  );
});

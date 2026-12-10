import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("the Story viewer plays through TngoPlayer, never a hand-built hls.js player", async () => {
  const [screens, playback] = await Promise.all([
    read("app/social/story-screens.tsx"),
    read("app/social/story-playback.tsx"),
  ]);
  assert.doesNotMatch(screens, /hls\.js|<video/);
  assert.match(screens, /<StoryPlayback[\s\S]*?manifestUrl=\{playing\.url\}/);
  // The viewer passes the Story's saved crop and trim to the player.
  assert.match(screens, /parseStoryEdit\(playing\?\.edit \?\? story\?\.edit\)/);
  assert.match(screens, /edit=\{edit\}/);
  assert.match(
    playback,
    /<TngoPlayer[\s\S]*?mode="film"[\s\S]*?manifestUrl=\{manifestUrl\}[\s\S]*?qualityMonitoring[\s\S]*?startOnMount/,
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

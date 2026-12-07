import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Academy course video plays in TngoPlayer and adds only the study tools its skin lacks", async () => {
  const [video, styles] = await Promise.all([
    read("app/academy/course-video.tsx"),
    read("app/academy/course-video.css"),
  ]);
  assert.doesNotMatch(video, /hls\.js|<video|requestFullscreen|requestPictureInPicture/);
  assert.match(
    video,
    /<TngoPlayer[\s\S]*?mode="film"[\s\S]*?manifestUrl=\{source\}[\s\S]*?onMedia=\{onMedia\}/,
  );
  for (const label of [
    "Back 10 seconds",
    "Forward 10 seconds",
    "Slow-mo 0.25×",
    "Loop A–B",
    "Previous frame",
    "Next frame",
    "Note at ",
    "Chapter · ",
  ])
    assert.ok(video.includes(label), label);
  // Speed, captions, quality, picture-in-picture and fullscreen come from the player's skin.
  assert.doesNotMatch(video, /Auto HD|>CC<|>PiP<|aria-label="Fullscreen"/);
  assert.doesNotMatch(styles, /acFrameControls|acPlayerControls|academyCourseVideo[^{]*video/);
});

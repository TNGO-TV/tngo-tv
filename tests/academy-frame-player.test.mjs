import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/figma-layout-fixture.mjs";

const { CourseVideo } = await load("app/academy/course-video.tsx", {
  useEffect: React.useEffect,
  useRef: React.useRef,
  useState: React.useState,
  createAcademyResume: () => ({}),
});
const render = (props) =>
  renderToStaticMarkup(
    React.createElement(CourseVideo, { title: "Safe handling", endpoint: "/playback", ...props }),
  );

test("the learner frame's player draws its own controls instead of the browser's", () => {
  const html = render({ frame: { notes: [12] }, captionsEndpoint: "/captions" });
  assert.doesNotMatch(html, /<video[^>]* controls/);
  assert.match(html, /data-frame-player="true"/);
  for (const label of [
    'aria-label="Seek"',
    'aria-label="Play"',
    "−10s",
    "+10s",
    "0:00 / 0:00",
    "Speed 1×",
    "Slow-mo 0.25×",
    "Loop A–B",
    'aria-label="Previous frame"',
    'aria-label="Next frame"',
    ">CC<",
    "Auto HD",
    ">PiP<",
    'aria-label="Fullscreen"',
    'aria-label="Note at 0:12"',
  ])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /acPlayerControls/);
});

test("every other player keeps the browser's controls and its own control row", () => {
  const html = render({});
  assert.match(html, /<video[^>]* controls=""/);
  assert.match(html, /acPlayerControls/);
  assert.doesNotMatch(html, /acFrameControls/);
});

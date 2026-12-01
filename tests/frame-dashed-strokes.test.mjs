import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FigmaLayoutView, layout } from "./support/figma-layout-fixture.mjs";

// A dashed stroke in a frame (the Course Studio intro upload box, Figma dash pattern 5 5) is
// drawn with the frame's own pattern along the box and its corner radius, not as a solid line.
test("the frame renderer draws a dashed stroke with the frame's dash pattern", async () => {
  const layouts = await layout("course-studio--studio-outline");
  for (const device of ["phone", "desktop", "tv"]) {
    const frame = layouts[device];
    const upload = frame.nodes.find(
      (node) => node.name === "Upload" && frame.styles[node.style].strokeDashes,
    );
    assert.ok(upload, `${device}: the intro upload box carries its dash pattern`);
    assert.deepEqual(frame.styles[upload.style].strokeDashes, [5, 5]);
  }
  const html = renderToStaticMarkup(
    React.createElement(FigmaLayoutView, { layouts, bindings: {} }),
  );
  const box = layouts.desktop.nodes.find(
    (node) => node.name === "Upload" && layouts.desktop.styles[node.style].strokeDashes,
  );
  const element = html.match(new RegExp(`<div[^>]*data-figma-node="${box.id}"[^>]*>`))?.[0] ?? "";
  const svg = decodeURIComponent(element.match(/data:image\/svg\+xml,([^&"]+)/)?.[1] ?? "");
  assert.match(svg, /stroke-dasharray="5 5"/);
  assert.match(svg, /stroke-width="1.5"/);
  assert.match(svg, /rx="9.25"/);
  assert.match(svg, /x="0.75" y="0.75"/);
  assert.doesNotMatch(element, /box-shadow:inset 0 0 0 1.5px/);
});

test("the layout export keeps a stroke's dash pattern", async () => {
  const source = await import("node:fs/promises").then((fs) =>
    fs.readFile(new URL("../scripts/figma-layouts.mjs", import.meta.url), "utf8"),
  );
  assert.match(source, /node\.strokeDashes \?\? node\.dashPattern/);
  assert.match(source, /"strokeDashes",\n\s*"characters"/);
});

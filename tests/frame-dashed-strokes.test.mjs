import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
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

test("the exporter keeps REST and plugin dash patterns in layouts and checker references", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "figma-dashes-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "scripts"));
  await mkdir(path.join(root, "docs/figma"), { recursive: true });
  const script = path.join(root, "scripts/figma-layouts.mjs");
  await copyFile(new URL("../scripts/figma-layouts.mjs", import.meta.url), script);
  const frames = [390, 1440, 1920].map((width) => ({ width, node: `1:${width}`, file: "fixture" }));
  const route = "/sample";
  await writeFile(
    path.join(root, "docs/figma/page-map.json"),
    JSON.stringify({ pages: { sample: { route, frames } } }),
  );
  for (const { width, node } of frames) {
    const document = {
      id: node,
      type: "FRAME",
      absoluteBoundingBox: { x: 0, y: 0, width, height: 100 },
      children: [
        { id: "2:1", type: "RECTANGLE", dashPattern: [5, 5] },
        { id: "2:2", type: "RECTANGLE", strokeDashes: [6, 4] },
      ],
    };
    await writeFile(path.join(root, `1-${width}.raw.json`), JSON.stringify({ document }));
  }
  execFileSync(process.execPath, [script, root, root, route]);
  const layouts = JSON.parse(
    await readFile(path.join(root, "app/figma-layouts/data/sample.json"), "utf8"),
  );
  for (const [device, width] of [
    ["phone", 390],
    ["desktop", 1440],
    ["tv", 1920],
  ]) {
    const frame = layouts[device];
    const reference = JSON.parse(
      await readFile(path.join(root, `fixture-1-${width}.json`), "utf8"),
    );
    assert.deepEqual(
      frame.nodes.slice(1).map((node) => frame.styles[node.style].strokeDashes),
      [
        [5, 5],
        [6, 4],
      ],
    );
    assert.deepEqual(
      reference.document.children.map((node) => node.strokeDashes),
      [
        [5, 5],
        [6, 4],
      ],
    );
  }
});

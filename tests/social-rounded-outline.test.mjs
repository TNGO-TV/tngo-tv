import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { launchBrowser } from "./support/browser.mjs";
import { FigmaLayoutView, layout } from "./support/figma-layout-fixture.mjs";

// RGB digests of the complete 5 px perimeter band in the approved native exports.
// The band includes both sides of the stroke and excludes the live label.
const references = {
  discover: [
    "101515809e81722570339821325567104770fee30a619ce9e5e8b110e5b956cf",
    "101515809e81722570339821325567104770fee30a619ce9e5e8b110e5b956cf",
    "c393525dbb3a6f05496ff699a1bfc093e8372fb6e08eef6f93740acd95ac43a8",
  ],
  create: [
    "fea0bb101196983b6a518e61f98ce14a7eaef68d2a54e63ef46ec3fc148fd61d",
    "63be7584c3a028f0acd27522a4a21d25c878f55258964573d6b423b6e718b606",
    "63be7584c3a028f0acd27522a4a21d25c878f55258964573d6b423b6e718b606",
  ],
};

function perimeter(png, [x, y, w, h]) {
  const hash = createHash("sha256");
  const radius = h / 2;
  for (let row = 0; row < h + 3; row++) {
    for (let col = 0; col < w + 3; col++) {
      const px = col + 0.5 - x;
      const center = Math.min(w - radius, Math.max(radius, px));
      const distance = Math.hypot(px - center, row + 0.5 - y - radius);
      if (distance <= radius - 3 || distance >= radius + 2) continue;
      const i = 4 * (row * png.width + col);
      hash.update(png.data.subarray(i, i + 3));
    }
  }
  return hash.digest("hex");
}

test("Social inside strokes match the approved native perimeters across all six frames", async () => {
  const browser = await launchBrowser(chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 100 } });
    const css = await readFile(
      new URL("../app/figma-layouts/figma-layout.css", import.meta.url),
      "utf8",
    );
    await page.route("https://frame.test/figma-assets/social-outlines/*.png", async (route) => {
      const file = new URL(route.request().url()).pathname;
      await route.fulfill({
        contentType: "image/png",
        body: await readFile(new URL("../public" + file, import.meta.url)),
      });
    });
    for (const [surface, digests] of Object.entries(references)) {
      const layouts = await layout("social--" + surface);
      const cases = ["phone", "desktop", "tv"].map((device, i) => ({
        device,
        expected: digests[i],
      }));
      // The connected TV frame's middle column falls between two 1/64 px grid points.
      if (surface === "discover")
        cases.push({
          device: "tv",
          sourceX: 1143.3359375,
          expected: "b86472deeddbbbc8ead893768e6c90695495769b90fce3d379294b73e419db5d",
        });
      for (const { device, sourceX, expected } of cases) {
        const frame = layouts[device];
        const control = frame.nodes.find(
          (n) => n.name === (surface === "discover" ? "Report / Profile" : "Button / Save draft"),
        );
        const [x, y, w, h] = control.box;
        const box = [1 + ((sourceX ?? x) % 1), 1 + (y % 1), w, h];
        const root = { ...frame.nodes[0], box: [0, 0, 1440, 100], style: frame.styles.length };
        const sample = {
          ...frame,
          styles: [
            ...frame.styles,
            {
              type: "FRAME",
              fills: [{ type: "SOLID", color: { r: 21 / 255, g: 24 / 255, b: 22 / 255 } }],
              strokes: [],
            },
          ],
          nodes: [root, { ...control, parent: root.id, box }],
        };
        const html = renderToStaticMarkup(
          React.createElement(FigmaLayoutView, { layouts: { ...layouts, desktop: sample } }),
        );
        await page.setContent(
          '<base href="https://frame.test/"><style>body{margin:0;background:#151816}' +
            css +
            "</style>" +
            html,
        );
        const png = PNG.sync.read(await page.screenshot());
        assert.equal(perimeter(png, box), expected, surface + " " + device);
      }
    }
  } finally {
    await browser.close();
  }
});

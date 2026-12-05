import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { brandsBindings, FigmaLayoutView, layout } from "./support/figma-layout-fixture.mjs";

// The frame is zoomed to the viewport (up to 1919 px on a computer), so an image with a srcset is
// sized by its share of the viewport, not by its box width in the 1440 frame.
test("a bound image with a srcset asks for the width it is drawn at in the zoomed frame", async () => {
  const layouts = await layout("brands");
  const { brandsDirectoryBindings } = await brandsBindings();
  const brand = {
    slug: "pof",
    name: "POF",
    href: "/brands/pof",
    logo: "/logo.webp",
    still: "/still.webp",
    stillSet: "/still-640.webp 640w, /still.webp 1920w",
  };
  const html = renderToStaticMarkup(
    React.createElement(FigmaLayoutView, {
      layouts,
      bindings: brandsDirectoryBindings(layouts, [brand]),
    }),
  );
  const image = html.match(/<img[^>]*src="\/still\.webp"[^>]*>/)?.[0];
  assert.ok(image, "the still is drawn");
  const frame = layouts.desktop.nodes[0].box[2];
  const box = Number(image.match(/width="(\d+)"/)[1]);
  const [, share, cap] = image.match(/sizes="min\(([\d.]+)vw, (\d+)px\)"/);
  const atFrame = (Number(share) / 100) * frame;
  assert.ok(atFrame <= box && box - atFrame < 0.01, "at 1440 the share is the box width, never above it");
  assert.ok(Math.abs(Number(cap) - (box * 1919) / frame) <= 1, "the frame stops growing at 1919 px");
});

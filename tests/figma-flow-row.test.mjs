import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FigmaLayoutView } from "./support/figma-layout-fixture.mjs";

const text = {
  type: "TEXT",
  fontSize: 15,
  fontWeight: 700,
  fills: [],
  strokes: [],
  textAutoResize: "WIDTH_AND_HEIGHT",
};
const frame = {
  id: "1:1",
  styles: [
    { type: "FRAME", fills: [], strokes: [] },
    { ...text },
    { type: "FRAME", fills: [], strokes: [], cornerRadius: 999 },
  ],
  nodes: [
    {
      id: "1:1",
      parent: null,
      visible: true,
      box: [0, 0, 400, 100],
      style: 0,
      text: null,
      name: "Root",
    },
    {
      id: "1:2",
      parent: "1:1",
      visible: true,
      box: [20, 20, 300, 39],
      style: 0,
      text: null,
      name: "Actions",
    },
    {
      id: "1:3",
      parent: "1:2",
      visible: true,
      box: [20, 21.5, 81, 36],
      style: 2,
      text: null,
      name: "Button",
    },
    {
      id: "1:4",
      parent: "1:3",
      visible: true,
      box: [36, 30.5, 49, 18],
      style: 1,
      text: "Follow",
      name: "Label",
    },
    {
      id: "1:5",
      parent: "1:2",
      visible: true,
      box: [109, 21.5, 98, 36],
      style: 2,
      text: null,
      name: "Button",
    },
    {
      id: "1:6",
      parent: "1:5",
      visible: true,
      box: [125, 30.5, 66, 18],
      style: 1,
      text: "Message",
      name: "Label",
    },
  ],
};
const render = (bindings) =>
  renderToStaticMarkup(
    React.createElement(FigmaLayoutView, {
      layouts: { route: "/t", mode: null, phone: frame, desktop: frame, tv: frame },
      bindings: { desktop: bindings },
    }),
  );
const styleOf = (html, id) =>
  html.match(new RegExp(`data-figma-node="${id}"[^>]*style="([^"]*)"`))?.[1] ??
  html.match(new RegExp(`style="([^"]*)"[^>]*data-figma-node="${id}"`))?.[1];

test("a flow row sizes each control to its label and moves the next control along", () => {
  const html = render({ "1:2": { flow: true }, "1:4": { text: "Following" } });
  const row = styleOf(html, "1:2");
  assert.match(row, /display:flex/);
  assert.match(row, /gap:8px/);
  const first = styleOf(html, "1:3");
  assert.match(first, /position:relative/);
  assert.match(first, /width:auto/);
  assert.match(first, /min-width:81px/);
  assert.match(first, /padding-left:16px|padding-inline:16px/);
  assert.doesNotMatch(first, /transform/);
  assert.match(html, />Following</);
  assert.doesNotMatch(styleOf(html, "1:5"), /transform/);
});

test("without flow the controls keep their frame positions", () => {
  const html = render({ "1:4": { text: "Following" } });
  assert.match(styleOf(html, "1:5"), /transform:translate\(89px/);
  assert.doesNotMatch(styleOf(html, "1:2"), /display:flex/);
});

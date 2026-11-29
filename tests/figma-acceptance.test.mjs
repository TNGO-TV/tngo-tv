import test from "node:test";
import assert from "node:assert/strict";
import {
  referenceRuns,
  compareText,
  compareRaster,
  mediaInteriors,
  solidSlotBackdrop,
} from "../scripts/figma-acceptance.mjs";

const node = {
  id: "1:2",
  characters: "Join",
  fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }],
  style: {
    fontFamily: "Plus Jakarta Sans",
    fontSize: 16,
    fontWeight: 600,
    lineHeight: { unit: "PERCENT", value: 125 },
  },
};
const runs = referenceRuns(node);
test("text properties and literal control labels survive raster exceptions", () => {
  assert.deepEqual(compareText(node.id, runs, runs, false), []);
  for (const [key, value] of Object.entries({
    size: 17,
    family: "Arial",
    color: "rgb(1, 0, 0)",
    lineHeight: 21,
    weight: 500,
  })) {
    assert.ok(compareText(node.id, runs, [{ ...runs[0], [key]: value }], true).length, key);
  }
  const changed = [{ ...runs[0], characters: "Changed" }];
  assert.ok(compareText(node.id, runs, changed, false).length);
  assert.deepEqual(compareText(node.id, runs, changed, true), []);
  assert.throws(() => referenceRuns({ ...node, style: {} }));
});
test("mixed style spans must start on the correct character", () => {
  const mixed = referenceRuns({
    ...node,
    characterStyleOverrides: [0, 0, 1, 1],
    styleOverrideTable: { 1: { fontWeight: 700 } },
  });
  assert.ok(
    compareText(
      node.id,
      mixed,
      [
        { ...mixed[0], characters: "J" },
        { ...mixed[1], characters: "oin" },
      ],
      false,
    ).length,
  );
});
test("one-channel differences fail outside verified glyph edges", () => {
  const expected = [32, 32, 32, 255],
    actual = [33, 32, 32, 255],
    diff = [];
  assert.equal(compareRaster({ expected, actual, diff }), 1);
  assert.equal(compareRaster({ expected, actual, letterEdges: [1], diff }), 0);
});
test("bound media permits only interior pixels where its paint obscures the reference", () => {
  const mask = mediaInteriors(5, 5, [{ box: { x: 0, y: 0, width: 5, height: 5 }, stroke: 2 }]);
  assert.equal(
    mask.reduce((a, b) => a + b, 0),
    1,
  );
  assert.equal(mask[12], 1);
  const expected = [1, 2, 3, 255],
    actual = [4, 5, 6, 255];
  const input = {
    expected,
    actual,
    aa: [0, 0, 0, 255],
    diff: [],
    noInk: actual,
    mediaInterior: [1],
    mediaBlack: [0, 0, 0, 255],
    mediaWhite: [255, 255, 255, 255],
  };
  assert.equal(compareRaster(input), 0);
  assert.equal(compareRaster({ ...input, mediaInterior: [0] }), 1);
  assert.equal(compareRaster({ ...input, mediaWhite: [10, 10, 10, 255] }), 1);
});

test("auto line height requires the font's normal leading", () => {
  const reference = referenceRuns({
    ...node,
    style: { ...node.style, lineHeight: { unit: "AUTO" } },
  });
  assert.equal(reference[0].lineHeight, "normal");
  assert.ok(compareText(node.id, reference, runs, false).length);
});

test("a control occluded by media still contributes all of its pixels", () => {
  const mask = mediaInteriors(9, 9, [
    {
      box: { x: 0, y: 0, width: 9, height: 9 },
      stroke: 1,
      protectedBoxes: [{ x: 3.5, y: 3, width: 2, height: 2 }],
    },
  ]);
  assert.equal(mask[4 * 9 + 4], 0);
  assert.equal(mask[4 * 9 + 2], 1);
});

test("CMS replay preserves overflow outside the approved box", async () => {
  const { replayInsideSlots } = await import("../scripts/figma-acceptance.mjs");
  const original = { width: 4, height: 1, data: Buffer.alloc(16, 8) };
  const replay = { ...original, data: Buffer.alloc(16, 16) };
  const result = replayInsideSlots(original, replay, [{ x: 1, y: 0, width: 1, height: 1 }]);
  assert.deepEqual([...result.data], [8, 8, 8, 8, 16, 16, 16, 16, 8, 8, 8, 8, 8, 8, 8, 8]);
});

test("only a fractional blend with the verified glyph paint is an edge", async () => {
  const { letterEdgeMask } = await import("../scripts/figma-acceptance.mjs");
  const data = (...values) => Buffer.from(values.flatMap((value) => [value, value, value, 255]));
  const letter = [{ box: { x: 0, y: 0, width: 3, height: 1 }, color: "rgb(0, 0, 0)" }];
  const actual = data(0, 128, 255),
    background = data(255, 255, 255);
  const edges = letterEdgeMask(3, 1, data(255, 140, 250), actual, background, letter);
  assert.deepEqual([...edges], [0, 1, 1]);
  const changedColor = data(0, 140, 255);
  changedColor[5] = 70;
  assert.equal(letterEdgeMask(3, 1, changedColor, actual, background, letter)[1], 0);
  assert.equal(letterEdgeMask(3, 1, data(1, 140, 250), background, background, letter)[2], 0);
});

test("an independently bound logo inside a banner keeps its own outline", () => {
  const logo = { x: 3, y: 3, width: 5, height: 5 },
    banner = { x: 0, y: 0, width: 11, height: 11 };
  const mask = mediaInteriors(11, 11, [
    { box: banner, stroke: 1, protectedBoxes: [logo] },
    { box: logo, stroke: 1 },
  ]);
  assert.equal(mask[5 * 11 + 3], 0);
  assert.equal(mask[5 * 11 + 5], 1);
});

test("reports identify text mismatches without storing the displayed copy", () => {
  const diff = compareText(
    node.id,
    runs,
    [{ ...runs[0], characters: "temporary pairing code" }],
    false,
  );
  assert.equal(diff[0].reason, "text differs");
  assert.equal(diff[0].actualLength, 22);
  assert.doesNotMatch(JSON.stringify(diff), /temporary pairing code/);
});

test("native letter-edge sampling permits channel-specific coverage only where the glyph paints", async () => {
  const { letterEdgeMask } = await import("../scripts/figma-acceptance.mjs");
  const design = [81, 90, 20, 255],
    actual = [92, 102, 20, 255],
    background = [11, 13, 12, 255];
  const letters = [{ box: { x: 0, y: 0, width: 1, height: 1 }, color: "rgb(197, 218, 32)" }];
  const probes = { black: [5, 6, 6, 255], white: [120, 120, 119, 255] };
  assert.equal(letterEdgeMask(1, 1, design, actual, background, letters, probes)[0], 1);
  assert.equal(letterEdgeMask(1, 1, [81, 90, 120, 255], actual, background, letters, probes)[0], 0);
  assert.equal(letterEdgeMask(1, 1, design, background, background, letters, probes)[0], 0);
});

test("an antialiased Figma-only tip must adjoin the corresponding browser glyph", async () => {
  const { letterEdgeMask } = await import("../scripts/figma-acceptance.mjs");
  const bg = [11, 13, 12, 255],
    fg = [244, 245, 239, 255],
    tip = [25, 28, 26, 255];
  const input = [...bg, ...tip, ...fg],
    rendered = [...bg, ...bg, ...fg],
    empty = [...bg, ...bg, ...bg];
  const letters = [{ box: { x: 0, y: 0, width: 3, height: 1 }, color: "rgb(244, 245, 239)" }];
  const probes = { black: [...bg, ...bg, 0, 0, 0, 255], white: [...bg, ...bg, 255, 255, 255, 255] };
  assert.equal(letterEdgeMask(3, 1, input, rendered, empty, letters, probes)[1], 1);
  assert.equal(letterEdgeMask(3, 1, input, empty, empty, letters, probes)[1], 0);
});

test("ink just below a verified line box needs direct glyph coverage", async () => {
  const { letterEdgeMask } = await import("../scripts/figma-acceptance.mjs");
  const bg = [10, 10, 10, 255],
    edge = [90, 90, 90, 255],
    other = [95, 95, 95, 255];
  const letters = [{ box: { x: 0, y: 0, width: 1, height: 1 }, color: "rgb(200, 200, 200)" }];
  const mask = (below) =>
    letterEdgeMask(
      1,
      3,
      [...edge, ...edge, ...edge],
      [...other, ...other, ...other],
      [...bg, ...bg, ...bg],
      letters,
      { black: [...bg, ...bg, ...bg], white: [...other, ...below, ...other] },
    );
  assert.deepEqual([...mask(other)], [1, 1, 0]);
  assert.deepEqual([...mask(bg)], [1, 0, 0]);
});

test("a live button supplies its own visible copy and typography to the checker", async () => {
  const { chromium } = await import("playwright");
  const { launchBrowser } = await import("./support/browser.mjs");
  const { inspectText } = await import("../scripts/figma-browser-acceptance.mjs");
  const browser = await launchBrowser(chromium);
  try {
    const page = await browser.newPage();
    await page.setContent(`<div data-figma-node="button">
      <span data-figma-node="label" style="visibility:hidden">Join</span>
      <div data-figma-control-label="label"><button style="font:400 12px/14px Arial;color:red">Retry</button></div>
      </div>`);
    const [label] = await page
      .locator("[data-figma-node]")
      .evaluateAll(inspectText, { label: runs });
    assert.equal(label.runs[0].characters, "Retry");
    assert.equal(label.runs[0].color, "rgb(255, 0, 0)");
    assert.deepEqual(
      compareText("label", runs, label.runs, false).map((d) => d.reason),
      ["text differs", "text style differs"],
    );
    assert.equal(
      await page.locator("[data-figma-control-label][data-check-letter-ink]").count(),
      1,
    );
  } finally {
    await browser.close();
  }
});

test("uniform antialiasing along a thin letter stroke still needs an adjacent clear pixel", async () => {
  const { letterEdgeMask } = await import("../scripts/figma-acceptance.mjs");
  const bg = [20, 23, 22, 255],
    edge = [215, 218, 212, 255],
    ink = [244, 245, 239, 255];
  const repeat = (p, n) => Array.from({ length: n }, () => p).flat();
  const original = [...repeat(ink, 3), ...repeat(bg, 3)],
    expected = [...repeat(edge, 3), ...repeat(bg, 3)];
  const letters = [{ box: { x: 0, y: 0, width: 3, height: 2 }, color: "rgb(244, 245, 239)" }];
  const mask = (actual, black, white) =>
    letterEdgeMask(3, 2, expected, actual, repeat(bg, 6), letters, { black, white });
  assert.equal(
    mask(
      original,
      [...repeat([0, 0, 0, 255], 3), ...repeat(bg, 3)],
      [...repeat([255, 255, 255, 255], 3), ...repeat(bg, 3)],
    )[1],
    1,
  );
  assert.equal(
    mask(repeat(ink, 6), repeat([0, 0, 0, 255], 6), repeat([255, 255, 255, 255], 6))[1],
    0,
  );
});

test("transparent layout spacing may show bound media but its painted controls stay protected", async () => {
  const { protectedMediaChildren } = await import("../scripts/figma-acceptance.mjs");
  const base = {
    type: "FRAME",
    layoutMode: "HORIZONTAL",
    absoluteBoundingBox: { x: 0, y: 0, width: 50, height: 12 },
    fills: [],
    strokes: [],
    effects: [],
  };
  const button = { ...base, id: "play", name: "Button" };
  const wrapper = { ...base, id: "row", name: "Identity", children: [button] };
  const protectedIds = (node) => protectedMediaChildren({ children: [node] });
  assert.deepEqual(protectedIds(wrapper), ["play"]);
  for (const change of [
    { fills: [{ type: "SOLID" }] },
    { effects: undefined },
    { strokes: [{}] },
    { isMask: true },
    { opacity: 0.5 },
    { layoutMode: "NONE" },
  ])
    assert.deepEqual(protectedIds({ ...wrapper, ...change }), ["row"]);
});

test("a native-only descender outside the line must join measured ink inside the line", async () => {
  const { letterEdgeMask } = await import("../scripts/figma-acceptance.mjs");
  const bg = [5, 6, 5, 255],
    fg = [244, 245, 239, 255],
    tip = [20, 21, 20, 255];
  const design = [...fg, ...tip, ...bg],
    actual = [...fg, ...bg, ...bg],
    empty = [...bg, ...bg, ...bg];
  const probes = { black: [0, 0, 0, 255, ...bg, ...bg], white: [255, 255, 255, 255, ...bg, ...bg] };
  const box = { x: 0, y: 0, width: 1, height: 1 };
  assert.equal(
    letterEdgeMask(1, 3, design, actual, empty, [{ box, color: "rgb(244, 245, 239)" }], probes)[1],
    1,
  );
  assert.equal(
    letterEdgeMask(
      1,
      3,
      design,
      actual,
      empty,
      [{ box: { ...box, y: 2 }, color: "rgb(244, 245, 239)" }],
      probes,
    )[1],
    0,
  );
});

test("only the proven backdrop behind bound copy can expose media through its text box", () => {
  const fill = { type: "SOLID", color: { r: 0, g: 1, b: 0 } };
  const source = { fills: [fill], blendMode: "NORMAL", effects: [] };
  const backdrop = solidSlotBackdrop(source);
  assert.deepEqual(backdrop, [0, 255, 0]);
  for (const change of [
    { effects: [{}] },
    { opacity: 0.5 },
    { blendMode: "SCREEN" },
    { fills: [fill, fill] },
    { fills: [{ ...fill, visible: false }] },
  ])
    assert.equal(solidSlotBackdrop({ ...source, ...change }), null);
  const box = { x: 0, y: 0, width: 6, height: 3 };
  const protectedBoxes = [
    { x: 1, y: 1, width: 3, height: 1, boundText: true },
    { x: 3, y: 1, width: 2, height: 1 },
  ];
  const pixels = Buffer.from(Array.from({ length: 18 }, () => [...backdrop, 255]).flat());
  pixels[(6 + 2) * 4] = 1;
  const mask = mediaInteriors(6, 3, [{ box, stroke: 1, protectedBoxes, backdrop }], pixels);
  assert.deepEqual([...mask.slice(6, 12)], [0, 1, 0, 0, 0, 0]);
  assert.equal(mediaInteriors(6, 3, [{ box, stroke: 1, protectedBoxes }], pixels)[7], 0);
});

test("CMS reference replay follows styled runs across inline text nodes", async () => {
  const { chromium } = await import("playwright");
  const { launchBrowser } = await import("./support/browser.mjs");
  const { inspectText } = await import("../scripts/figma-browser-acceptance.mjs");
  const browser = await launchBrowser(chromium);
  try {
    const page = await browser.newPage();
    await page.setContent(
      '<div style="font:400 16px/20px Arial;color:black" data-figma-node="copy" data-figma-bound-content="cms-text">Two <span>parts</span><b>bold</b></div>',
    );
    const slot = page.locator("[data-figma-node]");
    const regular = {
      family: "Arial",
      size: 16,
      weight: 400,
      lineHeight: 20,
      color: "rgb(0, 0, 0)",
      characters: "Design ",
    };
    const bold = { ...regular, weight: 700, characters: "title" };
    const [observed] = await slot.evaluateAll(inspectText, { copy: [regular, bold] });
    assert.deepEqual(compareText("copy", [regular, bold], observed.runs, true), []);
    assert.equal(await slot.textContent(), "Design title");
    assert.equal(await slot.locator("b").textContent(), "title");
    await slot.evaluateAll(inspectText, {
      copy: [{ ...regular, weight: 100, characters: "Wrong style" }],
    });
    assert.equal(await slot.textContent(), "Design title");
  } finally {
    await browser.close();
  }
});

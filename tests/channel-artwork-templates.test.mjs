import { withFixtureLogger } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

const read = (relative) => readFile(new URL(`../${relative}`, import.meta.url), "utf8");
const domainSource = await read("lib/domain/channel-studio.ts");
const { CHANNEL_ARTWORK_SPECS, channelArtworkTemplatePath } = await import(
  "data:text/javascript;base64," +
    Buffer.from(withFixtureLogger(stripTypeScriptTypes(domainSource))).toString("base64")
);

function attributes(tag) {
  return Object.fromEntries(
    [...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]),
  );
}

function rectangles(svg) {
  return [...svg.matchAll(/<rect\b[^>]*>/g)].map(([tag]) => attributes(tag));
}

function close(actual, expected, message) {
  assert.ok(
    Math.abs(Number(actual) - expected) < 0.00001,
    `${message}: ${actual} should equal ${expected}`,
  );
}

test("every linked artwork download preserves the enforced upload canvas and centred composition guide", async () => {
  for (const spec of CHANNEL_ARTWORK_SPECS) {
    const svg = await read(`public${channelArtworkTemplatePath(spec.slot)}`);
    const canvas = attributes(svg.match(/<svg\b[^>]*>/)[0]);
    assert.equal(Number(canvas.width), spec.width, spec.slot);
    assert.equal(Number(canvas.height), spec.height, spec.slot);
    assert.equal(canvas.viewBox, `0 0 ${spec.width} ${spec.height}`, spec.slot);
    const guides = rectangles(svg).filter(
      (rect) =>
        rect["stroke-dasharray"] &&
        Number(rect.width) === spec.safeWidth &&
        Number(rect.height) === spec.safeHeight,
    );
    assert.equal(guides.length, 1, `${spec.slot} must retain one unambiguous composition guide`);
    close(guides[0].x, (spec.width - spec.safeWidth) / 2, `${spec.slot} guide x`);
    close(guides[0].y, (spec.height - spec.safeHeight) / 2, `${spec.slot} guide y`);
  }
});

test("downloaded banner crop outlines show the centred cover geometry used by the shared page frames", async () => {
  const css = await read("app/manufacturers/brand-channel-standard.css");
  const ratios = [...css.matchAll(/aspect-ratio:\s*(\d+)\s*\/\s*(\d+)/g)].map(
    ([, width, height]) => `${width}/${height}`,
  );
  assert.equal(ratios.length, 3, "the shared page defines desktop, tablet and mobile frames");
  const cases = [
    ["channel_hero", "display-crop-desktop", ratios[0]],
    ["channel_hero", "display-crop-tablet", ratios[1]],
    ["channel_hero", "display-crop-mobile-fallback", ratios[2]],
    ["channel_hero_mobile", "display-crop-mobile", ratios[2]],
  ];
  for (const [slot, id, ratio] of cases) {
    const spec = CHANNEL_ARTWORK_SPECS.find((candidate) => candidate.slot === slot);
    const svg = await read(`public${channelArtworkTemplatePath(slot)}`);
    const crop = rectangles(svg).find((rect) => rect.id === id);
    assert.ok(crop, `${slot} includes ${id}`);
    assert.equal(crop["data-ratio"], ratio, `${id} must match the shared public frame`);
    const [frameWidth, frameHeight] = ratio.split("/").map(Number);
    const frameRatio = frameWidth / frameHeight;
    const width = Math.min(spec.width, spec.height * frameRatio);
    const height = Math.min(spec.height, spec.width / frameRatio);
    close(crop.width, width, `${id} width`);
    close(crop.height, height, `${id} height`);
    close(crop.x, (spec.width - width) / 2, `${id} x`);
    close(crop.y, (spec.height - height) / 2, `${id} y`);
  }
});

test("banner downloads distinguish composition guides from visible crops and keep channel copy outside the image", async () => {
  for (const slot of ["channel_hero", "channel_hero_mobile"]) {
    const spec = CHANNEL_ARTWORK_SPECS.find((candidate) => candidate.slot === slot);
    const svg = await read(`public${channelArtworkTemplatePath(slot)}`);
    assert.match(svg, /composition guide is not a guarantee of visible content/i);
    assert.match(svg, /Channel identity appears below the photograph/);
    assert.match(svg, /Remove this entire template layer before export/i);
    assert.ok(svg.includes(`${spec.width} × ${spec.height}`));
    assert.ok(svg.includes(`Up to ${spec.maxBytes / (1024 * 1024)} MiB`));
    assert.doesNotMatch(svg, /SAFE ZONE|Keep this side calm|Keep lower area calm/);
  }
});

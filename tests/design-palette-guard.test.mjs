import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const app = path.resolve(import.meta.dirname, "../app");
const bannedTints = new Set(["f8f7f3", "f1efe9", "f4f3ee", "f2f4f2", "f5f9e6"]);

// Include short and alpha hex, comma RGB and modern space-separated RGB.
// In the yellow-green sector blue is lowest. Exclude low-chroma neutrals.
function forbidden(r, g, b) {
  if (r === 198 && g === 217 && b === 44) return false;
  const chroma = Math.max(r, g) - b;
  if (chroma <= 0 || chroma < Math.max(r, g) * 0.16) return false;
  const hue = 60 + (60 * (g - r)) / chroma;
  return hue >= 48 && hue <= 90;
}

function violations(source) {
  const hits = [];
  for (const match of source.matchAll(/#([\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b/gi)) {
    let hex = match[1].toLowerCase();
    if (hex.length <= 4) hex = hex.replace(/./g, "$&$&");
    hex = hex.slice(0, 6);
    if (bannedTints.has(hex) || forbidden(...Buffer.from(hex, "hex"))) hits.push(match[0]);
  }
  for (const [color, r, g, b] of source.matchAll(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)\b/gi))
    if (forbidden(+r, +g, +b)) hits.push(color);

  // Only blurred shadows are glows. Keep hard inset selection strokes and focus outlines.
  const lime =
    /#c6d92c|198[,\s]+217[,\s]+44|\b(?:lime|yellowgreen|greenyellow)\b|var\(\s*--[\w-]*(?:lime|accent)/i;
  for (const [effect] of source.matchAll(
    /(?:radial-gradient\(|box-?shadow["']?\s*[:=])[^;{}]*/gi,
  )) {
    if (!lime.test(effect)) continue;
    const lengths = effect.match(/-?(?:\d*\.)?\d+(?:px|rem|em)?(?=\s|["'`]|$)/gi);
    if (/^radial/i.test(effect) || (lengths?.length >= 3 && parseFloat(lengths[2]) > 0))
      hits.push(effect);
  }
  const ui = source.replace(
    /(?:body :is\(code, pre\)|(?:code|pre)(?:,\s*(?:code|pre))?)\s*\{\s*font-family: monospace;\s*\}/g,
    "",
  );
  for (const [font] of ui.matchAll(
    /(?:font(?:-?family)?["']?\s*[:=]|--[\w-]+:)\s*[^;{}]*?(?:\bmonospace\b|SFMono-Regular|Menlo|Monaco|Consolas|Segoe UI|Roboto|Plus Jakarta Sans|Barlow Condensed|system-ui)/gi,
  ))
    hits.push(font);
  if (/(?:font(?:-?family)?["']?\s*[:=]\s*["']?|\d\s+)Arial\b/i.test(ui))
    hits.push("Arial before Barlow");
  if (/font-family\s*:[^;{}]*!important/i.test(ui)) hits.push("forced font-family");
  return hits;
}

// The founder owns these two pre-existing declarations. Remove each allowance
// with its homepage edit. No other selector or extra occurrence is exempt.
function existingHomeRules(css) {
  return css
    .replace(
      /(\.homeBandLight\s+:is\(\s*\.homeBandEyebrow,\s*\.homeNewsLeadDate,\s*\.homeNewsRowDate,\s*\.homeFlaresEyebrow,\s*\.homeFlaresActionMeaning\s*\)\s*\{\s*color: )#4b5700;/,
      "$1",
    )
    .replace(/(\.homeAcademyCta\s*\{[^{}]*?color: )#4b5700;/, "$1");
}

test("app styles and inline UI respect the locked TNGO palette and typography", async () => {
  const failures = [];
  for (const name of await readdir(app, { recursive: true })) {
    const file = name.split(path.sep).join("/");
    // Remove the shop exclusion when the parallel Store rebuild merges.
    if (file.startsWith("shop/") || !/\.(css|tsx)$/.test(file)) continue;
    const source = await readFile(path.join(app, name), "utf8");
    const hits = violations(
      file === "homepage/home-redesign.css" ? existingHomeRules(source) : source,
    );
    if (hits.length) failures.push(`app/${file}: ${[...new Set(hits)].join(", ")}`);
  }
  assert.deepEqual(failures, []);
});

test("palette guard detects variants, inline styles and token-based glows", () => {
  for (const sample of [
    "#3b4600",
    "#4B5700",
    "#4e6100",
    "#4a5b0c",
    "#556b00",
    "#5c6810",
    "#607200",
    "#808000",
    "#680",
    "#c8e60099",
    "#f8f7f3",
    "#f1efe9",
    "#f4f3ee",
    "rgba(200, 230, 0, .2)",
    "rgb(200 230 0 / 50%)",
    "box-shadow: 0 0 10px #C6D92C",
    'boxShadow: "0 0 4px var(--accent)"',
    "radial-gradient(ellipse,\n var(--color-tv-lime), transparent)",
    "radial-gradient(rgb(198 217 44 / 50%), transparent)",
    'fontFamily="Segoe UI"',
    "font: 14px ui-monospace",
    "font: 15px/1.4 Arial, sans-serif;",
    "font-family: var(--body) !important",
  ])
    assert.ok(violations(sample).length, sample);
  assert.deepEqual(violations("box-shadow: inset 0 0 0 1px var(--accent);"), []);
  assert.deepEqual(
    violations(
      "background:#C6D92C; color:#111315; border: 1px solid #333; font-family:var(--body);",
    ),
    [],
  );
});

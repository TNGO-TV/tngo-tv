import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const read = (file) => readFile(new URL(file, root), "utf8");

test("broadcast typefaces are locally licensed WOFF2s at every required weight", async () => {
  const css = await read("app/globals.css");
  assert.match(css, /--display:\s*var\(--body\)/);
  assert.match(css, /--body:\s*"Barlow"/);
  assert.doesNotMatch(css, /Plus Jakarta|ui-monospace|fonts\.googleapis|fonts\.gstatic/);
  assert.match(css, /--accent:\s*#C6D92C/i);
  assert.match(css, /--page:\s*#111315/i);
  assert.match(css, /--text:\s*#FFFFFF/i);
  for (const [family, weights] of [
    ["Barlow", [400, 500, 600, 700]],
    ["BarlowCondensed", [600, 700, 800]],
  ]) {
    for (const weight of weights) {
      for (const subset of ["latin", "latin-ext", "vietnamese"]) {
        const file = `public/fonts/${family}-${weight}-${subset}.woff2`;
        const bytes = await readFile(new URL(file, root));
        assert.equal(bytes.toString("ascii", 0, 4), "wOF2", file);
        assert.ok(bytes.length > 1000 && bytes.length < 50000, file);
        if (family === "Barlow") assert.ok(css.includes(file.replace("public", "")), file);
      }
    }
  }
  for (const license of ["barlow", "barlowcondensed"])
    assert.match(await read(`public/fonts/${license}-OFL.txt`), /SIL OPEN FONT LICENSE/);
});

test("critical font preloads are same-origin, with no legacy font or remote CDN", async () => {
  const layout = await read("app/layout.tsx");
  assert.match(layout, /href="\/fonts\/Barlow-400-latin\.woff2"/);
  assert.match(layout, /href="\/fonts\/Barlow-700-latin\.woff2"/);
  assert.doesNotMatch(layout, /PlusJakarta|fonts\.googleapis|fonts\.gstatic/);
});

test("owned UI styles have a readable font floor and use body type for labels", async () => {
  const { readdir } = await import("node:fs/promises");
  const files = [
    "app/globals.css",
    "app/site-header.css",
    "app/channels/channel-link-icons.css",
    "app/calendar/calendar-showcase.css",
  ];
  for (const dir of ["app/homepage", "app/home-sections", "app/shooting-sports", "app/contact"]) {
    for (const name of await readdir(new URL(dir, root)))
      if (name.endsWith(".css")) files.push(`${dir}/${name}`);
  }
  for (const file of files) {
    const css = await read(file);
    for (const [, size] of css.matchAll(/font-size:\s*([\d.]+)px/g))
      assert.ok(Number(size) >= 14, `${file}: ${size}px`);
    assert.doesNotMatch(css, /ui-monospace|Plus Jakarta/);
  }
});

import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const shop = path.resolve(import.meta.dirname, "../app/shop");

test("store sources exclude retired colors, glow effects, monospace and CMS instructions", async () => {
  const forbidden = [
    /#(?:c8e600|4b5700|4e6100)/i,
    /200\s*,\s*230\s*,\s*0\b/,
    /bj-lime-glow|radial-?gradient/i,
    /monospace|SFMono-Regular|Menlo|(?:font|tv)-mono\b/i,
    /upload\s+your\s+campaign\s+hero/i,
  ];
  const allowed = new Set([
    "#ffffff",
    "#f6f7f8",
    "#e5e7eb",
    "#333333",
    "#111315",
    "#0e1012",
    "#4a4f55",
    "#c6d92c",
  ]);
  const files = await readdir(shop, { recursive: true, withFileTypes: true });
  for (const file of files.filter((entry) => entry.isFile())) {
    const filename = path.join(file.parentPath, file.name);
    const source = await readFile(filename, "utf8");
    for (const pattern of forbidden) assert.doesNotMatch(source, pattern, filename);
    for (const [color] of source.matchAll(/#[0-9a-f]{3,8}\b/gi)) {
      assert.ok(allowed.has(color.toLowerCase()), `${filename} contains ${color}`);
    }
  }
});

test("store copy uses present tense and the installed Barlow weights, without glow effects", async () => {
  const sources = (await readdir(shop, { recursive: true }))
    .filter((name) => /\.(css|tsx)$/.test(name))
    .map((name) => path.join(shop, name));
  sources.push("lib/domain/shop-cms.ts", "lib/domain/shop-state-journey.ts");
  for (const file of sources) {
    const code = (await readFile(file, "utf8")).replace(/\s+/g, " ");
    assert.doesNotMatch(
      code,
      /not taking orders|not (?:yet )?(?:open|live|operating)|we plan to make|store will sell|nothing is on sale|store opens|not on sale|has not opened|goes on sale/i,
      file,
    );
    assert.doesNotMatch(
      code,
      /font(?:-weight)?: [89]00|font-(?:black|extrabold)|text-shadow: (?!none)|drop-shadow\(|shadow-(?:sm|md|lg|xl|2xl)\b/,
      file,
    );
  }
});

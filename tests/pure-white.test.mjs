import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const app = path.resolve(import.meta.dirname, "../app");
// Staff tools, and the Rifle Builder while it is hidden.
const internal = /^(studio|brand-studio|course-studio|shop\/cms|shop\/configurator)\//;

function isOffWhite(hex) {
  const channels = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  return (
    Math.min(...channels) >= 0xee &&
    Math.max(...channels) - Math.min(...channels) < 0x0a &&
    hex.toLowerCase() !== "#ffffff"
  );
}

test("light surfaces on the public site are pure white", async () => {
  const names = (await readdir(app, { recursive: true }))
    .map((name) => name.split(path.sep).join("/"))
    .filter((name) => /\.(css|tsx)$/.test(name) && !internal.test(name));
  assert.ok(names.length > 100);
  for (const name of names) {
    const source = await readFile(path.join(app, name), "utf8");
    // Zin.Zan's own player keeps its brand's light grey.
    if (name === "watch/zinzan-overlay.css") continue;
    for (const [hex] of source.matchAll(/#[0-9a-f]{6}\b/gi)) {
      assert.ok(!isOffWhite(hex), `${name} uses the off-white ${hex}`);
    }
  }
});

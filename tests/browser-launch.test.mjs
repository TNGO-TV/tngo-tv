import { resolveChromiumPath } from "./support/browser.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("all Chromium launches in tests use the shared executable lookup", async () => {
  const root = fileURLToPath(new URL(".", import.meta.url));
  const offenders = [];
  for (const file of await readdir(root, { recursive: true })) {
    if (file === "support/browser.mjs" || !/\.[cm]?[jt]sx?$/.test(file)) continue;
    if (/\bchromium\s*\.\s*launch\s*\(/.test(await readFile(join(root, file), "utf8")))
      offenders.push(file);
  }
  assert.deepEqual(offenders, []);
});

test("Chromium lookup honors the override, bundled browser and Linux fallback order", () => {
  const chromium = { executablePath: () => "/bundled/chrome" };
  const paths = [
    "/bundled/chrome",
    "/usr/bin/chromium",
    "/opt/google/chrome/chrome",
    "/usr/bin/google-chrome",
  ];
  assert.equal(
    resolveChromiumPath(chromium, "/custom/chrome", () => assert.fail("unexpected probe")),
    "/custom/chrome",
  );
  for (const [index, expected] of paths.entries()) {
    const probes = [];
    assert.equal(
      resolveChromiumPath(chromium, undefined, (candidate) => {
        probes.push(candidate);
        return candidate === expected;
      }),
      expected,
    );
    assert.deepEqual(probes, paths.slice(0, index + 1));
  }
});

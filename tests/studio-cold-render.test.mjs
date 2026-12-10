import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Run the preloading step from the emitted production renderer. A cold
// registry enumerates unrelated pages if preload() is called without IDs.
test("a cold Studio document resolves only its Flight references", async () => {
  const source = await readFile(new URL("../dist/server/ssr/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function handleSsr(");
  assert.ok(start >= 0);
  const setup = source
    .slice(start)
    .match(
      /runWithNavigationContext\(async \(\) => \{([\s\S]*?)if \(navContext\) setNavigationContext/,
    );
  assert.ok(setup, "find the emitted renderer's cold-start step");
  const run = new Function(
    "navContext",
    "clientReferencePreloader",
    `return (async () => { ${setup[1]} })()`,
  );
  for (const pathname of [
    "/studio",
    "/studio/channel-access",
    "/studio/channel-access",
    "/studio-other",
    "/watch",
  ]) {
    let calls = 0;
    await run(
      { pathname },
      {
        preload() {
          calls++;
        },
      },
    );
    assert.equal(calls, ["/studio-other", "/watch"].includes(pathname) ? 1 : 0, pathname);
  }
});

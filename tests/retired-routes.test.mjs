import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  appRouter,
  invalidateAppRouteCache,
} from "../node_modules/vinext/dist/routing/app-router.js";

const retired = [
  "/creators/example",
  "/manufacturers",
  "/manufacturers/[slug]",
  "/manufacturers/[slug]/library",
  "/manufacturers/hardy-rifles",
  "/studio/hardy",
  "/studio/academy-layout",
  "/studio/migration",
  "/studio/schema/direct-stream",
];
const root = new URL("../", import.meta.url);

test("retired routes have no filesystem handlers, aliases, or page-map entries", async () => {
  invalidateAppRouteCache();
  const routes = await appRouter(fileURLToPath(new URL("app", root)));
  const map = JSON.parse(await readFile(new URL("docs/figma/page-map.json", root), "utf8"));
  for (const route of retired) {
    assert.ok(!map.pages[route], route);
    assert.ok(!routes.some((r) => r.pattern === route.replace(/\[([^\]]+)\]/g, ":$1")), route);
    await assert.rejects(readFile(new URL(`app${route}/page.tsx`, root)), { code: "ENOENT" });
  }
  assert.ok(routes.some((r) => r.pattern === "/brands/:slug"));
  assert.ok(routes.some((r) => r.pattern === "/brands/:slug/library"));
});

test("remaining route map has exactly one existing source and one frame per required width", async () => {
  const map = JSON.parse(await readFile(new URL("docs/figma/page-map.json", root), "utf8"));
  for (const [route, page] of Object.entries(map.pages)) {
    await readFile(new URL(page.source, root));
    assert.equal(page.route, route);
    assert.deepEqual(
      page.frames.map((f) => f.width).sort((a, b) => a - b),
      [390, 1440, 1920],
      route,
    );
    for (const frame of page.frames) {
      assert.ok(frame.file, route);
      assert.match(frame.node, /^\d+:\d+$/, route);
    }
  }
});

test("navigation and redirect destinations do not reach retired routes", async () => {
  async function scan(url) {
    for (const entry of await readdir(url, { withFileTypes: true })) {
      const file = new URL(entry.name + (entry.isDirectory() ? "/" : ""), url);
      if (entry.isDirectory()) await scan(file);
      else if (/\.(tsx?|jsx?)$/.test(entry.name)) {
        const source = await readFile(file, "utf8");
        for (const route of retired) {
          const literal = route.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          assert.doesNotMatch(
            source,
            new RegExp(
              `(?:href|location|redirect|new URL)[^\\n]{0,30}["'\x60](?:https://tngo\\.tv)?${literal}(?:[?/#"'\x60])`,
            ),
            file.pathname,
          );
        }
      }
    }
  }
  await scan(new URL("app/", root));
  const creator = await readFile(new URL("app/creators/[slug]/page.tsx", root), "utf8");
  assert.match(creator, /if \(slug === "example"\) notFound\(\)/);
});

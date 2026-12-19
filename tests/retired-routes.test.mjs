import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  appRouter,
  invalidateAppRouteCache,
} from "../node_modules/vinext/dist/routing/app-router.js";

const retired = [
  "/brand-access",
  "/studio/brand-access",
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

test("retired routes have no filesystem handlers, aliases, or route-map entries", async () => {
  invalidateAppRouteCache();
  const routes = await appRouter(fileURLToPath(new URL("app", root)));
  const map = JSON.parse(await readFile(new URL("tests/fixtures/pages/routes.json", root), "utf8"));
  for (const route of retired) {
    assert.ok(!map.pages[route], route);
    assert.ok(!routes.some((r) => r.pattern === route.replace(/\[([^\]]+)\]/g, ":$1")), route);
    await assert.rejects(readFile(new URL(`app${route}/page.tsx`, root)), { code: "ENOENT" });
  }
  assert.ok(routes.some((r) => r.pattern === "/brands/:slug"));
  assert.ok(routes.some((r) => r.pattern === "/brands/:slug/library"));
});

test("remaining route map has exactly one existing source per route", async () => {
  const map = JSON.parse(await readFile(new URL("tests/fixtures/pages/routes.json", root), "utf8"));
  for (const [route, page] of Object.entries(map.pages)) {
    await readFile(new URL(page.source, root));
    assert.equal(page.route, route);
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

test("every page in app/ is in the rendered-page check (tests/fixtures/pages/routes.json)", async () => {
  const map = JSON.parse(await readFile(new URL("tests/fixtures/pages/routes.json", root), "utf8"));
  // An entry may name the page's main component instead of page.tsx; the folder identifies it.
  const sources = new Set(
    Object.values(map.pages).map((page) => page.source.replace(/[^/]+$/, "")),
  );
  const pages = (await readdir(new URL("app/", root), { recursive: true }))
    .filter((file) => file.endsWith("/page.tsx") || file === "page.tsx")
    .map((file) => "app/" + file);
  assert.deepEqual(
    pages.filter((page) => !sources.has(page.replace(/page\.tsx$/, ""))),
    [],
    "Add each new page to routes.json (with checkPath, identity and fixture where it needs them) so the browser check opens it",
  );
});

// The owner restored only an authenticated compatibility entry, never a second workspace.
test("Brand Studio compatibility entry delegates to the sole protected Channel Studio", async () => {
  const source = await readFile(new URL("app/brand-studio/page.tsx", root), "utf8");
  assert.match(source, /requireCustomerUser\("\/channel-studio"\)/);
  assert.match(source, /brandStudioAccessForEmail\(user.email, user.accountUserId\)/);
  assert.match(source, /redirect\("\/channel-studio"/);
  assert.doesNotMatch(source, /StudioApp|<Studio|fetch\(/);
});

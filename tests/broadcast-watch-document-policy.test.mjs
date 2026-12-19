import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { studioSsr } from "../build/studio-ssr.ts";

const entry = "node_modules/vinext/dist/server/app-ssr-entry.js";
const source = await readFile(entry, "utf8");
const plugin = studioSsr();

test("Watch HTML keeps completed boundaries inline without changing other routes' chunk budgets", () => {
  const output = plugin.transform(source, `/workspace/${entry}`);
  const expression = /progressiveChunkSize: (.*),/.exec(output)?.[1];
  assert.ok(expression, "The pinned document renderer receives the chunk option");
  const budget = new Function("navContext", `return ${expression}`);
  for (const pathname of ["/watch", "/watch/films/film-id"])
    assert.equal(budget({ pathname }), Number.MAX_SAFE_INTEGER, pathname);
  for (const pathname of [
    "/",
    "/watchlist",
    "/brands",
    "/academy",
    "/news",
    "/shop",
    "/studio",
    "/studio/homepage",
    "/contact",
    "/social",
    "/api/watch",
  ])
    assert.equal(budget({ pathname }), undefined, pathname);
  assert.equal(budget(undefined), undefined);
  assert.equal(
    plugin.transform(source, "node_modules/vinext/dist/server/app-page-render.js"),
    null,
  );
  assert.match(
    output,
    /if \(navContext\?\.pathname !== "\/studio" && !navContext\?\.pathname\?\.startsWith\("\/studio\/"\)\) await clientReferencePreloader\.preload\(\);/,
  );
});

test("the Watch document fix refuses a changed or ambiguous upstream render-options marker", () => {
  const marker = "const htmlStream = await renderToReadableStream(ssrRoot, {";
  for (const changed of [source.replace(marker, "changed("), source + marker])
    assert.throws(() => plugin.transform(changed, `/workspace/${entry}`), /Review Studio SSR/);
});

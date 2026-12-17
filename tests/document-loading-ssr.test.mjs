import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { studioSsr } from "../build/studio-ssr.ts";

const entry = "node_modules/vinext/dist/server/app-ssr-entry.js";
const source = await readFile(entry, "utf8");
const plugin = studioSsr();

test("document loading policy targets only the pinned HTML renderer and refuses upstream drift", () => {
  assert.equal(plugin.transform(source, "app/watch/page.tsx"), null);
  assert.equal(
    plugin.transform(source, "node_modules/vinext/dist/server/app-page-render.js"),
    null,
  );
  const output = plugin.transform(source, "/workspace/" + entry);
  assert.match(output, /options\?\.waitForAllReady === true \|\|/);
  assert.match(output, /await htmlStream\.allReady;/);
  assert.match(output, /navContext\?\.pathname !== "\/studio"/);
  assert.throws(
    () => plugin.transform(source.replace("await htmlStream.allReady;", ""), "/workspace/" + entry),
    /Review Studio SSR/,
  );
  assert.throws(
    () =>
      plugin.transform(
        source.replace("await clientReferencePreloader.preload();", ""),
        "/workspace/" + entry,
      ),
    /Review Studio SSR/,
  );
});

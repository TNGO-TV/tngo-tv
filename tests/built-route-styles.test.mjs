import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { inlineFlightText } from "../build/inline-flight-text.mjs";
import { publicWorker } from "./helpers/public-worker.mjs";

// From the built integration Worker at 34466e37, prior to upgrading vinext.
const shared = [
  "account-panel",
  "brand-recovery",
  "brands-layout",
  "figma-layout-view",
  "index",
  "policy-footer",
  "site-layout",
];
const stylesByPage = new Map([
  ["/sign-in", shared],
  ["/news", shared],
  ["/academy", shared],
  ["/shop", ["account-panel", "figma-layout-view", "policy-footer", "site-layout"]],
  ["/", ["account-panel", "homepage-view", "policy-footer", "site-layout"]],
]);

async function render(worker, path) {
  const response = await worker.dispatchFetch(new URL(path, "https://tngo.tv").href, {
    headers: { accept: "text/html" },
  });
  assert.equal(response.status, 200, path);
  return response.text();
}

test("the built Worker preserves each page’s stylesheet set and the Brands inline RSC budget", async (t) => {
  const worker = await publicWorker(t, {
    TNGO_CLERK_ENABLED: "true",
    CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("clerk.example.invalid$").toString("base64"),
    CLERK_SECRET_KEY: "sk_test_fixture",
  });
  for (const [path, expected] of stylesByPage) {
    const html = await render(worker, path);
    assert.doesNotMatch(html, /\/assets\/channel-media-[\w-]+\.css/, path);
    const styles = new Set();
    for (const [link] of html.matchAll(/<link\b[^>]*>/gi)) {
      if (!/\brel="stylesheet"/i.test(link)) continue;
      const href = /\shref="([^"]+)"/i.exec(link)?.[1];
      const asset = /^\/assets\/(.+)-[\w-]{8}\.css$/.exec(href);
      assert.ok(asset, path + " emitted an unexpected stylesheet link: " + href);
      styles.add(asset[1]);
    }
    assert.deepEqual([...styles].sort(), expected, path);
  }

  const channel = await render(worker, "/brands/hardy-rifles");
  assert.match(channel, /(?:data-brand-href|href)="\/assets\/channel-media-[\w-]+\.css"/);

  const html = await render(worker, "/brands");
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(([, content]) => content)
    .filter(
      (content) =>
        content.includes('Symbol.for("vinext.navigationRuntime")') ||
        content.startsWith("self.__VINEXT_RSC_"),
    );
  assert.ok(
    scripts.some(
      (script) => script.includes(".rsc") || script.startsWith("self.__VINEXT_RSC_CHUNKS__"),
    ),
  );
  const bytes = scripts.reduce((sum, script) => sum + Buffer.byteLength(script), 0);
  const baselineBytes = 23666;
  assert.ok(
    bytes <= baselineBytes * 1.05,
    `/brands inline RSC grew from ${baselineBytes} to ${bytes} bytes`,
  );
});

test("inline Flight text retains every character and the framework’s HTML-safe escapes", () => {
  for (const value of [
    "",
    "a 'quoted' value",
    String.raw`a backslash before a quote: \" or \' or \\"`,
    JSON.stringify({ caption: 'A "quoted" title', text: "café 🌍\nnew line" }),
    Array.from({ length: 128 }, (_, code) => String.fromCharCode(code)).join(""),
    "<tag>\u2028line\u2029",
  ]) {
    const safeLiteral = JSON.stringify(value)
      .replaceAll("<", "\\u003c")
      .replaceAll("\u2028", "\\u2028")
      .replaceAll("\u2029", "\\u2029");
    const literal = inlineFlightText(safeLiteral);
    assert.doesNotMatch(literal, /[<\u2028\u2029]/);
    assert.equal(runInNewContext(literal), value);
  }
});

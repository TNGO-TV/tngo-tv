import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const browsing = await load("lib/domain/public-browsing.ts");
const delivery = await load("worker/public-document.ts", browsing);
const { applySecurityHeaders } = await load("worker/security-headers.ts", delivery);

test("public HTML disallows proxy injection and retains its cache and privacy directives", () => {
  for (const policy of [
    "public, max-age=0, must-revalidate",
    "private, no-store",
    "public, No-Transform",
    null,
  ]) {
    const headers = new Headers({ "content-type": "text/html; charset=utf-8" });
    if (policy) headers.set("cache-control", policy);
    const request = new Request("https://tngo.tv/news/published");
    applySecurityHeaders(headers, request);
    applySecurityHeaders(headers, request);
    const expected = policy?.toLowerCase().includes("no-transform")
      ? policy
      : [policy, "no-transform"].filter(Boolean).join(", ");
    assert.equal(headers.get("cache-control"), expected);
  }
});

test("media, RSC and private account responses retain their own delivery policies", () => {
  for (const [path, type] of [
    ["/brands/channel", "text/x-component"],
    ["/news/article", "image/webp"],
    ["/account", "text/html"],
    ["/instructors/book", "text/html"],
  ]) {
    const headers = new Headers({ "content-type": type, "cache-control": "private, no-store" });
    applySecurityHeaders(headers, new Request("https://tngo.tv" + path));
    assert.equal(headers.get("cache-control"), "private, no-store");
  }
});

test("public business and instructor profile documents use the same first-party delivery policy", () => {
  for (const path of ["/businesses/public-profile", "/instructors/public-profile"]) {
    const headers = new Headers({ "content-type": "text/html" });
    applySecurityHeaders(headers, new Request("https://tngo.tv" + path));
    assert.equal(headers.get("cache-control"), "no-transform");
  }
});

test("public HTML selects a supported encoding for the visitor and preserves existing encodings", () => {
  for (const [accept, expected] of [
    ["gzip, br", "br"],
    ["gzip;q=1, br;q=0.4", "gzip"],
    ["br;q=0, *;q=1", "gzip"],
    ["gzip;q=0", null],
    ["identity, gzip;q=0.5", null],
    ["zstd", null],
    ["", null],
  ]) {
    const headers = new Headers({
      "content-type": "text/html",
      "content-length": "5000",
      vary: "RSC",
    });
    const request = new Request("https://tngo.tv/brands", {
      headers: { "accept-encoding": accept },
    });
    applySecurityHeaders(headers, request);
    applySecurityHeaders(headers, request);
    assert.equal(headers.get("content-encoding"), expected);
    assert.equal(headers.get("content-length"), expected ? null : "5000");
    assert.equal(headers.get("vary"), "RSC, Accept-Encoding");
  }
  const request = new Request("https://tngo.tv/brands", {
    headers: { "accept-encoding": "br, gzip" },
  });
  Object.defineProperty(request, "cf", { value: { clientAcceptEncoding: "identity" } });
  const headers = new Headers({ "content-type": "text/html", vary: "*" });
  applySecurityHeaders(headers, request);
  assert.equal(headers.get("content-encoding"), null);
  assert.equal(headers.get("vary"), "*");
  headers.set("content-encoding", "gzip");
  headers.set("content-length", "50");
  applySecurityHeaders(headers, request);
  assert.equal(headers.get("content-encoding"), "gzip");
  assert.equal(headers.get("content-length"), "50");
});

test("the Workers HTTP response sends decodable compressed HTML with no-transform", async (t) => {
  const { build } = await import("esbuild");
  const { createWorker, scriptManifest } = await import("./support/miniflare.mjs");
  const { get } = await import("node:http");
  const { gunzipSync, brotliDecompressSync } = await import("node:zlib");
  const html = "<main>" + "Public film listing. ".repeat(750) + "</main>";
  const bundle = await build({
    stdin: {
      contents: `
      import { applySecurityHeaders } from "./worker/security-headers";
      export default { fetch(request) {
        const headers = new Headers({ "content-type": "text/html" });
        applySecurityHeaders(headers, request);
        return new Response(${JSON.stringify(html)}, { headers });
      } };
    `,
      resolveDir: new URL("..", import.meta.url).pathname,
    },
    bundle: true,
    format: "esm",
    write: false,
  });
  const runtime = createWorker(
    { manifest: scriptManifest(bundle.outputFiles[0].text), compatibilityDate: "2026-05-22" },
    { cf: false, dev: { unsafeDirectSockets: [{ host: "127.0.0.1", port: 0 }] } },
  );
  t.after(() => runtime.dispose());
  const url = new URL("/brands", await runtime.unsafeGetDirectURL());
  for (const [encoding, decode] of [
    ["gzip", gunzipSync],
    ["br", brotliDecompressSync],
    ["identity", (bytes) => bytes],
  ]) {
    const { headers, bytes } = await new Promise((resolve, reject) => {
      get(url, { headers: { "accept-encoding": encoding } }, (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () => resolve({ headers: res.headers, bytes: Buffer.concat(chunks) }));
      }).on("error", reject);
    });
    assert.equal(headers["cache-control"], "no-transform");
    assert.equal(headers["content-encoding"], encoding === "identity" ? undefined : encoding);
    assert.equal(decode(bytes).toString(), html);
    if (encoding !== "identity") assert.ok(bytes.length < Buffer.byteLength(html));
  }
});

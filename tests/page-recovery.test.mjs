import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const output = await build({
  entryPoints: ["worker/page-recovery.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { withPageRecovery } = await import(
  "data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64")
);
const request = (path = "/", headers = { accept: "text/html" }, method = "GET") =>
  new Request("https://tngo.tv" + path, { headers, method });
test("document errors have safe uncached keyboard links without exception or URL reflection", async () => {
  for (const load of [
    async () => {
      throw Error("SECRET_MARKER");
    },
    async () =>
      new Response("SECRET_MARKER", { status: 500, headers: { "content-type": "text/html" } }),
  ]) {
    const r = await withPageRecovery(request("/?secret=SECRET_MARKER"), load);
    const html = await r.text();
    assert.ok(r.status >= 500);
    assert.match(html, /Return to TNGO home/);
    assert.match(html, /href="">Try again/);
    assert.doesNotMatch(html, /SECRET_MARKER/);
    assert.match(r.headers.get("cache-control"), /no-store/);
    assert.match(r.headers.get("content-security-policy"), /default-src 'none'/);
  }
});
test("success, redirects, auth denials and API/RSC errors preserve original responses", async () => {
  for (const status of [200, 302, 401, 403, 404]) {
    const r = new Response("original", { status });
    assert.equal(await withPageRecovery(request(), async () => r), r);
  }
  for (const req of [
    request("/api/private"),
    request("/?_rsc=1"),
    request("/page.rsc"),
    request("/", { accept: "text/html", rsc: "1" }),
    request("/", { accept: "application/json" }),
    request("/", { accept: "text/html" }, "POST"),
  ]) {
    const r = new Response("original", { status: 500, headers: { "content-type": "text/html" } });
    assert.equal(await withPageRecovery(req, async () => r), r);
    await assert.rejects(
      () =>
        withPageRecovery(req, async () => {
          throw Error("original");
        }),
      /original/,
    );
  }
});

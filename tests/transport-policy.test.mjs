import assert from "node:assert/strict";
import test from "node:test";
import { publicWorker } from "./helpers/public-worker.mjs";

test("the built Worker sends the transport and content security policies on public HTML, cached HTML and API responses", async (t) => {
  const runtime = await publicWorker(t);
  for (const [path, edge, status] of [
    ["/legal", "miss", 200],
    ["/legal", "hit", 200],
    ["/api/studio/overview", null, 401],
  ]) {
    const response = await runtime.dispatchFetch("https://tngo.tv" + path, {
      headers: { accept: "text/html" },
    });
    await response.arrayBuffer();
    assert.equal(response.status, status, path);
    assert.equal(response.headers.get("x-tngo-edge"), edge, path);
    assert.equal(
      response.headers.get("strict-transport-security"),
      "max-age=31536000; includeSubDomains",
    );
    const csp = response.headers.get("content-security-policy");
    assert.ok(csp.includes("https://clerk.tngo.tv"));
    assert.ok(!csp.includes("clerk.accounts.dev"));
  }
});

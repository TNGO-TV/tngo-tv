import assert from "node:assert/strict";
import test from "node:test";
import { triggerWorker } from "./helpers/trigger-worker.mjs";

test("built Worker: a visitor at /account is sent to join/sign in and back to /account", async (t) => {
  const runtime = (await triggerWorker(t)).runtime;
  for (const path of ["/account", "/account?billing_return_to=%2Faccount%2Finvoices&tag=a"]) {
    const response = await runtime.dispatchFetch("https://tngo.tv" + path, {
      headers: { accept: "text/html" },
      redirect: "manual",
    });
    assert.equal(response.status, 307, path);
    const location = new URL(response.headers.get("location"), "https://tngo.tv");
    assert.equal(location.pathname, "/sign-up", path);
    assert.equal(location.searchParams.get("return_to"), path, path);
  }
});

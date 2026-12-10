import assert from "node:assert/strict";
import test from "node:test";
import { publicWorker } from "./helpers/public-worker.mjs";

test("built Worker: a visitor at /account is sent to join/sign in and back to /account", async (t) => {
  const runtime = await publicWorker(t, {
    TNGO_CLERK_ENABLED: "true",
    CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("clerk.tngo.tv$").toString("base64"),
    CLERK_SECRET_KEY: "sk_test_fixture",
  });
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

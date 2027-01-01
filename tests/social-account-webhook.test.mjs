import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

test("retired webhook refuses every legacy signed, tampered and malformed deletion without erasure", async () => {
  const domain = await loadD1Module("lib/domain/social.ts");
  const http = await loadD1Module("lib/server/social-http.ts", domain);
  const secret = "fixture-only";
  const verify = await loadD1Module("lib/server/social-account-deletion.ts", {
    ...domain,
    env: { CLERK_WEBHOOK_SECRET: "whsec_" + Buffer.from(secret).toString("base64") },
  });
  const erased = [];
  const route = await loadD1Module("app/api/webhooks/social-account/route.ts", {
    ...http,
    ...domain,
    ...verify,
    eraseSocialAccount: async (id) => erased.push(id),
  });
  const send = (body, sign = true) => {
    const timestamp = String(Math.floor(Date.now() / 1000)),
      id = "fixture_message";
    const signature = createHmac("sha256", secret)
      .update(id + "." + timestamp + "." + body)
      .digest("base64");
    return route.POST(
      new Request("https://tngo.tv/api/webhooks/social-account", {
        method: "POST",
        headers: sign
          ? { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": "v1," + signature }
          : {},
        body,
      }),
    );
  };
  const deleted = JSON.stringify({ type: "user.deleted", data: { id: "user_123" } });
  // No authenticated Trigger lifecycle contract is configured. Even a correctly
  // signed historical provider message must never become deletion authority.
  for (const [body, signed] of [
    [deleted, false],
    ["{", true],
    [deleted, true],
    [JSON.stringify({ type: "user.deleted", data: { id: "foreign" } }), true],
    [JSON.stringify({ type: "user.updated", data: { id: "user_123" } }), true],
  ]) {
    const response = await send(body, signed);
    assert.equal(response.status, 410);
    assert.equal(await response.text(), "");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(erased, []);
  }
});

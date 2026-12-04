import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

test("account deletion webhook verifies signed bytes before erasing only the Clerk subject", async () => {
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
  assert.equal((await send(deleted, false)).status, 401);
  assert.equal((await send("{")).status, 400);
  assert.equal(
    (await send(JSON.stringify({ type: "user.deleted", data: { id: "foreign" } }))).status,
    400,
  );
  assert.equal(
    (await send(JSON.stringify({ type: "user.updated", data: { id: "user_123" } }))).status,
    200,
  );
  assert.deepEqual(erased, []);
  const response = await send(deleted);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { received: true });
  assert.deepEqual(erased, ["clerk:user_123"]);
});

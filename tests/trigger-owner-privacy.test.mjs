import test from "node:test";
import assert from "node:assert/strict";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const route = "app/api/studio/owners/route.ts";
const env = {
  TRIGGER_CUSTOMER_ISSUER: "https://customer-auth.tervory.com",
  TRIGGER_CUSTOMER_CLIENT_ID: "web",
  TRIGGER_OWNER_SUBJECTS: "opaque-owner,email@fixture.invalid",
};
test("Studio owner directory returns only opaque identity and configuration status, never contact fields", async () => {
  const { GET } = await loadD1Module(route, {
    env,
    requireStudioOwner: async () => ({ response: null }),
    actorUserId: () => "trigger:opaque-owner",
    getD1: () => ({
      prepare: () => ({
        bind: (id) => {
          assert.equal(id, "trigger:opaque-owner");
          return { all: async () => ({ results: [{ accountUserId: id, status: "active" }] }) };
        },
      }),
    }),
  });
  const response = await GET(new Request("https://tngo.tv/api/studio/owners"));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const body = await response.json();
  assert.deepEqual(body.owners, [
    { accountUserId: "trigger:opaque-owner", status: "active", configured: true },
  ]);
  assert.deepEqual(Object.keys(body.owners[0]).sort(), ["accountUserId", "configured", "status"]);
  assert.doesNotMatch(JSON.stringify(body), /email@fixture\.invalid|"email"|"phoneNumber"|"phone"/);
});
test("unauthorized owner-directory requests return the authorization denial before reading configuration", async () => {
  const { GET } = await loadD1Module(route, {
    env: new Proxy(
      {},
      {
        get() {
          assert.fail("Configuration read before owner authorization");
        },
      },
    ),
    requireStudioOwner: async () => ({ response: new Response(null, { status: 403 }) }),
  });
  assert.equal((await GET(new Request("https://tngo.tv/api/studio/owners"))).status, 403);
});
test("owner mutations cannot auto-link an email or bypass explicit opaque membership binding", async () => {
  const { POST, DELETE } = await loadD1Module(route, {
    env,
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
    readBoundedJson: (request) => request.json(),
    requireStudioOwner: async () => ({ response: null }),
  });
  for (const fn of [POST, DELETE]) {
    const response = await fn(
      new Request("https://tngo.tv/api/studio/owners", {
        method: fn === POST ? "POST" : "DELETE",
        headers: { origin: "https://tngo.tv", "content-type": "application/json" },
        body: JSON.stringify({ email: "other@fixture.invalid" }),
      }),
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "INVALID_ACCOUNT");
  }
});

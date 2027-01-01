// Historical filename retained so the gate continues exercising the request boundary after SDK removal.
import assert from "node:assert/strict";
import test from "node:test";
import { loadD1Module as load } from "./support/academy-d1-fixture.mjs";
const context = await load("lib/server/customer-context.ts");
const paths = await load("lib/auth/customer.ts");
const access = await load("lib/domain/access.ts");
const env = {
  TRIGGER_CUSTOMER_ISSUER: "https://customer-auth.tervory.com",
  TRIGGER_CUSTOMER_CLIENT_ID: "web-client",
  TRIGGER_CUSTOMER_ORG_ID: "org",
  TRIGGER_OWNER_SUBJECTS: "owner",
};
async function fixture({ session = null, bearer = null, failure = false, db } = {}) {
  const calls = [];
  const { handleCustomerAuthentication } = await load("lib/server/customer-authentication.ts", {
    ...context,
    ...access,
    readTriggerWebSession: async (request) => {
      calls.push("cookie");
      if (failure) throw Error("private dependency details");
      return typeof session === "function" ? session(request) : session;
    },
    verifyTriggerJwt: async (token) => {
      calls.push(token);
      return bearer;
    },
    logError: () => {},
  });
  const request = (path = "/account", headers = {}, origin = "https://tngo.tv") =>
    new Request(origin + path, { headers });
  const run = (request, settings = env) =>
    handleCustomerAuthentication(request, { ...settings, DB: db }, async () =>
      Response.json(context.getCustomerContext()),
    );
  return { request, run, calls };
}
test("web configuration requires issuer, org, client, private state binding and session key", async () => {
  const { triggerWebEnabled } = await load("lib/server/trigger-web-auth.ts");
  assert.equal(triggerWebEnabled(env), false);
  const complete = {
    ...env,
    TRIGGER_AUTH_STATE: { getByName: () => ({}) },
    TRIGGER_SESSION_SECRET: "fixture-secret-only-".repeat(3),
  };
  assert.equal(triggerWebEnabled(complete), true);
  for (const name of [
    "TRIGGER_CUSTOMER_ISSUER",
    "TRIGGER_CUSTOMER_ORG_ID",
    "TRIGGER_CUSTOMER_CLIENT_ID",
    "TRIGGER_AUTH_STATE",
    "TRIGGER_SESSION_SECRET",
  ])
    assert.equal(triggerWebEnabled({ ...complete, [name]: undefined }), false, name);
});
test("verified request context is opaque, contains no contact claims and does not trust hosted headers", async () => {
  const f = await fixture({ session: { sub: "trigger:member" } });
  const response = await f.run(
    f.request("/account", { "oai-authenticated-user-email": "owner@fixture.invalid" }),
  );
  const body = await response.json();
  assert.equal(body.user.accountUserId, "trigger:member");
  assert.equal(body.user.email, "");
  assert.equal(body.user.fullName, null);
  assert.equal(body.canUseOwnerMembership, false);
  assert.match(response.headers.get("cache-control"), /no-store/);
});
test("verified requests bind the same Worker database, and tombstones block the session", async () => {
  let bound = [];
  let deleted = false;
  const db = {
    prepare(sql) {
      assert.match(sql, /account_deletions/);
      return {
        bind(...args) {
          bound = args;
          return this;
        },
        async first() {
          return deleted ? { found: 1 } : null;
        },
      };
    },
  };
  const f = await fixture({ session: { sub: "trigger:member" }, db });
  assert.equal((await (await f.run(f.request())).json()).user.accountUserId, "trigger:member");
  assert.equal(bound[0], "trigger:member");
  assert.match(bound[1], /^deleted_/);
  deleted = true;
  assert.equal((await (await f.run(f.request())).json()).user, null);
});
test("legacy cookies and unverified hosted headers cannot become a Trigger session", async () => {
  const f = await fixture();
  for (const headers of [
    { cookie: "__session=old-token" },
    {
      "oai-authenticated-user-id": "trigger:owner",
      "oai-authenticated-user-email": "owner@fixture.invalid",
    },
    { authorization: "Bearer invalid" },
  ])
    assert.equal((await (await f.run(f.request("/account", headers))).json()).user, null);
});
test("invalid bearer never falls back to a valid browser session", async () => {
  const f = await fixture({ session: { sub: "trigger:owner" } });
  const result = await f.run(
    f.request("/api/account/preferences", { authorization: "Bearer invalid" }),
  );
  assert.equal((await result.json()).user, null);
  assert.deepEqual(f.calls, ["invalid"]);
});
test("verified bearer uses opaque identity and configured owner subjects only", async () => {
  const f = await fixture({ bearer: { user: { accountUserId: "trigger:owner" } } });
  const body = await (
    await f.run(f.request("/api/account/preferences", { authorization: "Bearer fixture" }))
  ).json();
  assert.equal(body.user.accountUserId, "trigger:owner");
  assert.equal(body.canUseOwnerMembership, true);
});
test("machine, provider and auth endpoints retain their own authentication", async () => {
  const f = await fixture({ session: { sub: "trigger:owner" } });
  for (const path of [
    "/api/auth/login",
    "/api/webhooks/stripe",
    "/api/internal/owner-backup",
    "/api/media-recovery/capture",
  ]) {
    const body = await (await f.run(f.request(path, { authorization: "Bearer machine" }))).json();
    assert.equal(body.user, null, path);
  }
  assert.deepEqual(f.calls, []);
});
test("TV device and source bearer credentials are not sent to the customer verifier", async () => {
  const f = await fixture();
  for (const path of [
    "/api/v1/catalog/home",
    "/api/v1/playback-sessions",
    "/api/v1/progress",
    "/api/social/story-source/example",
    "/api/v1/official-channel-media/example/source",
  ])
    await f.run(f.request(path, { authorization: "Bearer device-token" }));
  assert.equal(f.calls.includes("device-token"), false);
});
test("concurrent request contexts never exchange customers", async () => {
  const f = await fixture({
    session: (req) => ({ sub: `trigger:${new URL(req.url).searchParams.get("subject")}` }),
  });
  const results = await Promise.all(
    ["first", "second"].map(
      async (sub) =>
        (await (await f.run(f.request(`/account?subject=${sub}`))).json()).user.accountUserId,
    ),
  );
  assert.deepEqual(results, ["trigger:first", "trigger:second"]);
});
test("session-store failure is 503 without leaking dependency details or guessing identity", async () => {
  const f = await fixture({ failure: true });
  const response = await f.run(f.request());
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /private dependency details/);
});
test("both canonical hosts accept account and Flight requests; lookalikes and workers.dev do not", async () => {
  const f = await fixture({ session: { sub: "trigger:member" } });
  for (const origin of ["https://tngo.tv", "https://shop.tngo.tv"])
    for (const path of [
      "/account",
      "/account.rsc",
      "/brand-studio",
      "/brand-studio.rsc",
      "/social/messages",
    ])
      assert.equal(
        (await (await f.run(f.request(path, {}, origin))).json()).user.accountUserId,
        "trigger:member",
      );
  for (const origin of [
    "https://tngo.tv.attacker.invalid",
    "https://tngo.workers.dev",
    "http://tngo.tv",
    "https://studio.tngo.tv",
  ])
    assert.equal((await (await f.run(f.request("/account", {}, origin))).json()).user, null);
});
test("missing configuration stays anonymous and never activates legacy headers", async () => {
  const f = await fixture({ session: { sub: "trigger:owner" } });
  assert.equal(
    (
      await (
        await f.run(f.request("/account", { "oai-authenticated-user-id": "owner" }), {})
      ).json()
    ).user,
    null,
  );
  assert.equal(f.calls.length, 0);
});
test("customer route matching is exact rather than accepting similar prefixes", async () => {
  const { isCustomerPath } = await load("lib/server/customer-authentication.ts");
  for (const path of [
    "/accountant",
    "/brand-studio-other",
    "/studioevil",
    "/api/accounting",
    "/api/authentic",
  ])
    assert.equal(isCustomerPath(path), false, path);
});
test("redirect destinations retain real customer pages and refuse arbitrary origins", () => {
  for (const path of [
    "/account",
    "/account/orders",
    "/invite/accept",
    "/welcome",
    "/social/messages",
    "/watch/film",
    "/brands/verified-channel",
    "/creators/verified-creator",
    "/businesses/verified-business",
    "/studio",
    "/academy/library",
  ])
    assert.equal(paths.safeAccountReturnTo(path), path);
  for (const path of [
    "//other.invalid",
    "https://other.invalid",
    "/\\other.invalid",
    "/studioevil",
    "/removed-booking",
  ])
    assert.equal(paths.safeAccountReturnTo(path), "/account");
});

test("public brand pages retain verified context without making signed-out reads private", async () => {
  const signedIn = await fixture({ session: { sub: "trigger:member" } });
  for (const path of [
    "/brands/local-other-brand",
    "/brands/local-other-brand.rsc",
    "/creators/verified-creator",
    "/businesses/verified-business",
  ]) {
    const response = await signedIn.run(signedIn.request(path));
    assert.equal((await response.json()).user.accountUserId, "trigger:member");
    assert.match(response.headers.get("cache-control"), /private, no-store/);
  }
  const anonymous = await fixture();
  assert.equal(
    (await (await anonymous.run(anonymous.request("/brands/local-other-brand"))).json()).user,
    null,
  );
  const { isCustomerPath } = await load("lib/server/customer-authentication.ts");
  assert.equal(isCustomerPath("/brands-secret"), false);
});

test("registered public pages and private viewer 404 routes preserve authenticated context", async () => {
  const f = await fixture({ session: { sub: "trigger:member" } });
  for (const path of [
    "/",
    "/viewers/someone",
    "/viewers/someone.rsc",
    "/watch",
    "/news",
    "/calendar",
  ]) {
    const response = await f.run(f.request(path));
    assert.equal((await response.json()).user.accountUserId, "trigger:member", path);
    assert.match(response.headers.get("cache-control"), /private, no-store/);
  }
  for (const path of [
    "/_next/static/application.js",
    "/fonts/Barlow.woff2",
    "/api/internal/owner-backup",
    "/unregistered-customer-page",
  ]) {
    assert.equal((await (await f.run(f.request(path))).json()).user, null, path);
  }
});

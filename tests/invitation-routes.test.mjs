import test from "node:test";
import { isolatedTriggerBoundary } from "./support/trigger-identity-fixture.mjs";
import assert from "node:assert/strict";
import { load } from "./helpers/studios-fixture.mjs";
const apiError = (error, message, status) => Response.json({ error, message }, { status });
const forbidden = () => apiError("FORBIDDEN", "Denied", 403);
const getD1 = () => {
  throw Error("Database must not be touched without authentication");
};
for (const [file, methods] of [
  ["app/api/studio/invitations/route.ts", ["GET", "POST"]],
  ["app/api/studio/invitations/import/route.ts", ["POST"]],
  ["app/api/studio/invitations/dispatch/route.ts", ["GET", "POST"]],
  ["app/api/studio/funnel/route.ts", ["GET", "POST"]],
  ["app/api/studio/invitations/purge/route.ts", ["POST"]],
])
  test(file + " denies non-owner before D1/R2 access", async () => {
    const route = await load(file, {
      requireStudioOwner: async (request, options) => {
        if (request.method !== "GET") assert.equal(options?.sameOrigin, true);
        return { response: forbidden() };
      },
      getD1,
      env: {},
    });
    for (const method of methods) {
      const response = await route[method](
        new Request("https://tngo.tv/api/studio/invitations", { method }),
        { params: Promise.resolve({ id: "any" }) },
      );
      assert.equal(response.status, 403);
    }
  });
for (const [file, methods] of [
  ["app/api/funnel/route.ts", ["POST"]],
  ["app/api/invitations/accept/route.ts", ["POST"]],
  ["app/api/account/preferences/route.ts", ["GET", "PATCH"]],
  ["app/api/account/export/route.ts", ["GET"]],
  ["app/api/account/delete/route.ts", ["POST"]],
  ["app/api/account/profile/route.ts", ["POST"]],
])
  test(file + " denies signed-out and cross-origin writes before data access", async () => {
    let sameOrigin = true;
    const route = await load(file, {
      getCustomerContext: () => ({ user: null }),
      apiError,
      requireSameOrigin: () => (sameOrigin ? null : forbidden()),
      getD1,
    });
    for (const method of methods) {
      assert.equal(
        (await route[method](new Request("https://tngo.tv/api/endpoint", { method }))).status,
        401,
      );
      if (method !== "GET") {
        sameOrigin = false;
        assert.equal(
          (await route[method](new Request("https://tngo.tv/api/endpoint", { method }))).status,
          403,
        );
        sameOrigin = true;
      }
    }
  });
test("invitation/account settings returns survive sign-in safely; off-site and token routes stay rejected", async () => {
  const { safeAccountReturnTo } = await load("lib/auth/customer.ts", { PAYWALL_ENFORCED: false });
  assert.equal(safeAccountReturnTo("/invite/accept"), "/invite/accept");
  assert.equal(safeAccountReturnTo("/account/settings"), "/account/settings");
  for (const path of ["//attacker.invalid", "/invite#invite=secret", "/account/settings/unknown"])
    assert.equal(safeAccountReturnTo(path), "/account");
  const clerk = await load("lib/server/customer-authentication.ts");
  for (const path of ["/api/invitations/accept", "/api/funnel"])
    assert.equal(clerk.isCustomerPath(path), true);
});
test("deleted Trigger account is denied before downstream", async () => {
  const f = await isolatedTriggerBoundary({
    subjects: ["user_one"],
    db: { prepare: () => ({ bind: () => ({ first: async () => ({ deleted: 1 }) }) }) },
  });
  const session = await f.session("user_one");
  let downstream = false;
  const response = await f.boundary.handleCustomerAuthentication(
    new Request("https://tngo.tv/api/funnel", { headers: { cookie: session.cookie } }),
    f.env,
    async () => {
      downstream = true;
      return new Response("unexpected");
    },
  );
  assert.equal(response.status, 403);
  assert.equal(downstream, false);
});
test("invitation owner boundary rejects legacy spoofed identity headers without a verified Trigger session", async () => {
  let user = null,
    calls = 0;
  const service = await load("lib/server/invitations-auth.ts", {
    getCustomerContext: () => ({ user }),
    apiError,
    requireStudioOwner: async () => {
      calls++;
      return { response: forbidden() };
    },
  });
  const request = new Request("https://tngo.tv/api/studio/invitations", {
    headers: { "oai-authenticated-user-email": "owner@fixture.invalid" },
  });
  assert.equal((await service.requireInvitationOwner(request)).response.status, 401);
  assert.equal(calls, 0);
  user = { accountUserId: "trigger:user_one", provider: "trigger" };
  assert.equal((await service.requireInvitationOwner(request)).response.status, 403);
  assert.equal(calls, 1);
});
test("late account preference, profile and deletion requests cannot mutate a switched account", async () => {
  const domain = await load("lib/domain/account-scope.ts"),
    scope = await load("lib/server/account-scope.ts", domain);
  const oldScope = await domain.accountSubjectScope("trigger:user_old");
  for (const [file, method] of [
    ["app/api/account/preferences/route.ts", "PATCH"],
    ["app/api/account/profile/route.ts", "POST"],
    ["app/api/account/delete/route.ts", "POST"],
  ]) {
    const route = await load(file, {
      ...scope,
      getCustomerContext: () => ({ user: { accountUserId: "trigger:user_new" } }),
      apiError,
      requireSameOrigin: () => null,
      getD1,
    });
    const response = await route[method](
      new Request("https://tngo.tv/api/account/endpoint", {
        method,
        headers: { "x-tngo-account-scope": oldScope },
        body: "{}",
      }),
    );
    assert.equal(response.status, 409, file);
  }
});
test("account profile edits delegate only name and bio to the existing profile service", async () => {
  const domain = await load("lib/domain/account-scope.ts"),
    scope = await load("lib/server/account-scope.ts", domain),
    subject = "trigger:user_one";
  let passed;
  const route = await load("app/api/account/profile/route.ts", {
    ...scope,
    getCustomerContext: () => ({ user: { accountUserId: subject } }),
    apiError,
    requireSameOrigin: () => null,
    readBoundedJson: (request) => request.json(),
    saveSocialProfile: async (_request, input) => {
      passed = input;
      return { name: input.name, bio: input.bio };
    },
  });
  const response = await route.POST(
    new Request("https://tngo.tv/api/account/profile", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-tngo-account-scope": await domain.accountSubjectScope(subject),
      },
      body: JSON.stringify({
        name: "Member",
        bio: "My profile",
        role: "owner",
        channelId: "someone-elses-brand",
      }),
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(passed, { name: "Member", bio: "My profile" });
});
test("a locally revoked Trigger session can return to public access without a stale-session provider error", async () => {
  const f = await isolatedTriggerBoundary({ subjects: ["user_deleted"] });
  const session = await f.session("user_deleted");
  const logout = await f.dispatch(
    new Request("https://tngo.tv/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://tngo.tv", cookie: session.cookie },
    }),
  );
  assert.equal(logout.status, 200);
  let context;
  const response = await f.boundary.handleCustomerAuthentication(
    new Request("https://tngo.tv/sign-in", { headers: { cookie: session.cookie } }),
    f.env,
    async () => {
      context = f.context.getCustomerContext();
      return new Response("Request access");
    },
  );
  assert.equal(response.status, 200);
  assert.equal(context.user, null);
  assert.equal(Boolean(context.canUseOwnerMembership), false);
});

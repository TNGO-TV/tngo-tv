import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { load } from "./helpers/studios-fixture.mjs";

const scope = (account) =>
  createHash("sha256")
    .update(JSON.stringify(["tngo-private-community-profile-v1", account]))
    .digest("hex");
async function fixture() {
  const user = { accountUserId: "trigger:user_Owner", email: "owner@example.test" };
  let context = { user, canUseOwnerMembership: true };
  let membership = true;
  let failure;
  let invited = true;
  let listed = { requests: [], counts: { pending: 0, all: 0 }, total: 0, offset: 0, pageSize: 25 };
  const calls = [];
  const result = {
    status: "pending",
    version: 1,
    requestedAt: "2026-10-02T00:00:00.000Z",
    reviewedAt: null,
    expiresAt: null,
    verified: false,
  };
  const domain = await load("lib/domain/community-verification.ts");
  const getCustomerContext = () => context;
  const requests = await load("lib/server/request.ts", { getCustomerContext });
  const identity = await load("lib/server/customer-context.ts", {
    AsyncLocalStorage: (await import("node:async_hooks")).AsyncLocalStorage,
  });
  const studio = await load("lib/server/studio.ts", {
    ...requests,
    ownerIdentityAllowed: (email, accountUserId) =>
      identity.withCustomerContext(context, () =>
        identity.ownerIdentityAllowed(email, accountUserId),
      ),
    getD1: () => ({
      prepare: () => ({
        bind: (accountUserId) => ({
          first: async () =>
            membership && accountUserId === user.accountUserId
              ? { organizationId: "org_tngo" }
              : null,
        }),
      }),
    }),
  });
  const bounded = await load("lib/server/brand-studio.ts");
  const service =
    (name) =>
    async (...args) => {
      calls.push({ name, args });
      if (failure) throw failure;
      return name === "list" ? listed : result;
    };
  const deps = {
    ...requests,
    ...domain,
    ...bounded,
    getCustomerContext,
    communityProfileScope: async (account) => scope(account),
    requireStudioOwner: async (...args) => {
      calls.push({ name: "owner", args });
      return studio.requireStudioOwner(...args);
    },
    getD1: () => ({}),
    invitationRequired: async () =>
      invited
        ? null
        : Response.json(
            { code: "INVITATION_REQUIRED", message: "TNGO membership is by invitation only." },
            { status: 403 },
          ),
    getCommunityVerification: service("get"),
    requestCommunityVerification: service("request"),
    verificationQueue: service("list"),
    reviewCommunityVerification: service("review"),
  };
  const member = await load("app/api/account/community-verification/route.ts", deps);
  const owner = await load("app/api/studio/community-verification/route.ts", deps);
  const request = (method, body, extra = {}) =>
    new Request(
      "https://tngo.tv/api/" +
        (method === "POST" ? "account" : "studio") +
        "/community-verification",
      {
        method,
        headers: {
          origin: "https://tngo.tv",
          "content-type": "application/json",
          "x-tngo-profile-scope": scope(user.accountUserId),
          ...extra,
        },
        ...(method === "GET"
          ? {}
          : { body: typeof body === "string" ? body : JSON.stringify(body) }),
      },
    );
  return {
    member,
    owner,
    request,
    calls,
    result,
    user,
    domain,
    listed(value) {
      listed = value;
    },
    context(value) {
      context = value;
    },
    membership(value) {
      membership = value;
    },
    failure(value) {
      failure = value;
    },
    invited(value) {
      invited = value;
    },
  };
}

test("verification API rejects absent identity and forged legacy headers before services or owner authorization", async () => {
  const f = await fixture();
  for (const context of [undefined, null, { user: null, clerkSessionPresent: true }]) {
    f.context(context);
    const forged = {
      "oai-authenticated-user-email": f.user.email,
      "oai-authenticated-user-id": f.user.accountUserId,
    };
    assert.equal((await f.member.GET()).status, 401);
    assert.equal((await f.member.POST(f.request("POST", { version: 0 }, forged))).status, 401);
    assert.equal((await f.owner.GET(f.request("GET", undefined, forged))).status, 401);
    assert.equal(
      (await f.owner.PATCH(f.request("PATCH", { accountUserId: "trigger:user_A" }, forged))).status,
      401,
    );
  }
  assert.deepEqual(f.calls, []);
});

test("member API takes identity only from session, keeps participation closed and responses private", async () => {
  const f = await fixture();
  for (const response of [
    await f.member.GET(),
    await f.member.POST(f.request("POST", { version: 0 })),
  ]) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), {
      verification: f.result,
      participationOpen: false,
      profileScope: scope(f.user.accountUserId),
    });
  }
  assert.deepEqual(f.calls, [
    { name: "get", args: [f.user.accountUserId] },
    { name: "request", args: [f.user.accountUserId, { version: 0 }] },
  ]);
  f.failure(
    new f.domain.CommunityVerificationError("VERIFICATION_INVALID", "Invalid request.", 400),
  );
  const malicious = { version: 0, accountUserId: "trigger:user_Victim", verified: true };
  assert.equal((await f.member.POST(f.request("POST", malicious))).status, 400);
  // Input validation belongs to the service: the route forwards the body but never uses its target as the actor.
  assert.deepEqual(f.calls.at(-1).args, [f.user.accountUserId, malicious]);
});

test("member writes enforce real origin and bounded JSON checks before calling service", async () => {
  const f = await fixture();
  for (const headers of [
    { origin: "https://attacker.test" },
    { origin: "" },
    { origin: "", "sec-fetch-site": "cross-site" },
  ]) {
    assert.equal((await f.member.POST(f.request("POST", { version: 0 }, headers))).status, 403);
  }
  assert.equal((await f.member.POST(f.request("POST", "{"))).status, 400);
  assert.equal((await f.member.POST(f.request("POST", "x".repeat(1025)))).status, 413);
  assert.deepEqual(f.calls, []);
});

test("owner routes require subject-bound owner permission and active organization membership", async () => {
  const f = await fixture();
  f.context({
    user: { ...f.user, accountUserId: "trigger:user_Imposter" },
    canUseOwnerMembership: false,
  });
  assert.equal((await f.owner.GET(f.request("GET"))).status, 403);
  assert.equal((await f.owner.PATCH(f.request("PATCH", {}))).status, 403);
  f.context({ user: f.user, canUseOwnerMembership: true });
  f.membership(false);
  assert.equal((await f.owner.GET(f.request("GET"))).status, 403);
  assert.equal((await f.owner.PATCH(f.request("PATCH", {}))).status, 403);
  assert.equal(f.calls.length, 4);
  assert.ok(f.calls.every((call) => call.name === "owner"));
});

test("owner review enforces CSRF, account ID shape and body limits before review service", async () => {
  const f = await fixture();
  assert.equal(
    (await f.owner.PATCH(f.request("PATCH", {}, { origin: "https://attacker.test" }))).status,
    403,
  );
  assert.equal((await f.owner.PATCH(f.request("PATCH", {}, { origin: "" }))).status, 403);
  for (const body of [
    null,
    [],
    {},
    { accountUserId: "owner@example.test" },
    { accountUserId: "clerk:user_" },
    { accountUserId: "clerk:user_" + "a".repeat(200) },
  ]) {
    assert.equal((await f.owner.PATCH(f.request("PATCH", body))).status, 400);
  }
  assert.equal((await f.owner.PATCH(f.request("PATCH", "{"))).status, 400);
  assert.equal((await f.owner.PATCH(f.request("PATCH", "x".repeat(4097)))).status, 413);
  assert.ok(f.calls.every((call) => call.name === "owner" && call.args[1]?.sameOrigin === true));
});

test("owner review forwards authenticated reviewer and decision separately, with private no-store responses", async () => {
  const f = await fixture();
  const get = await f.owner.GET(f.request("GET"));
  assert.equal(get.status, 200);
  assert.equal(get.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await get.json(), {
    requests: [],
    counts: { pending: 0, all: 0 },
    total: 0,
    offset: 0,
    pageSize: 25,
  });
  const decision = { version: 1, decision: "rejected" };
  const patch = await f.owner.PATCH(
    f.request("PATCH", { accountUserId: "trigger:user_Member", ...decision }),
  );
  assert.equal(patch.status, 200);
  assert.equal(patch.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await patch.json(), { verification: f.result, participationOpen: false });
  assert.deepEqual(f.calls.at(-1), {
    name: "review",
    args: ["trigger:user_Member", f.user.accountUserId, decision],
  });
});

test("API preserves expected domain errors and hides unexpected service details", async () => {
  const f = await fixture();
  f.failure(
    new f.domain.CommunityVerificationError("VERIFICATION_CONFLICT", "Reload the request.", 409),
  );
  for (const response of [
    await f.member.POST(f.request("POST", {})),
    await f.owner.PATCH(f.request("PATCH", { accountUserId: "trigger:user_A" })),
  ]) {
    assert.equal(response.status, 409);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).error, "VERIFICATION_CONFLICT");
  }
  f.failure(new Error("private evidence and database internals"));
  for (const response of [await f.member.GET(), await f.owner.GET(f.request("GET"))]) {
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.text()).includes("private evidence"), false);
  }
});

test("owner pagination forwards numeric offsets, rejects malformed offsets, and returns the same page shape with or without an explicit status", async () => {
  const f = await fixture();
  const page = (offset) =>
    new Request(
      "https://tngo.tv/api/studio/community-verification?offset=" + encodeURIComponent(offset),
    );
  assert.equal((await f.owner.GET(page("100"))).status, 200);
  assert.deepEqual(f.calls.at(-1), { name: "list", args: ["pending", 100] });
  const listCalls = () => f.calls.filter((call) => call.name === "list").length;
  const before = listCalls();
  for (const offset of ["", "-1", "1.5", "1e2", "NaN", " 100"]) {
    assert.equal((await f.owner.GET(page(offset))).status, 400);
  }
  assert.equal(listCalls(), before);
  const approved = {
    requests: [f.result],
    counts: { approved: 101, all: 101 },
    total: 101,
    offset: 100,
    pageSize: 25,
  };
  f.listed(approved);
  const response = await f.owner.GET(new Request(page(100).url + "&status=approved"));
  assert.deepEqual(await response.json(), approved);
  assert.deepEqual(f.calls.at(-1), { name: "list", args: ["approved", 100] });
  // Numeric range validation remains the real service's responsibility.
  f.failure(
    new f.domain.CommunityVerificationError("VERIFICATION_INVALID", "Choose a valid review page."),
  );
  assert.equal((await f.owner.GET(page("1000001"))).status, 400);
  assert.deepEqual(f.calls.at(-1), { name: "list", args: ["pending", 1000001] });
});

test("a verification request needs an accepted invitation while membership is invitation only", async () => {
  const f = await fixture();
  f.invited(false);
  const refused = await f.member.POST(f.request("POST", { version: 0 }));
  assert.equal(refused.status, 403);
  assert.equal((await refused.json()).code, "INVITATION_REQUIRED");
  assert.deepEqual(f.calls, []);
});

test("Trigger assisted review accepts opaque subjects only and preserves the verified owner boundary", async () => {
  const f = await fixture();
  f.user.accountUserId = "trigger:owner.subject-1";
  f.user.email = "";
  const decision = { version: 1, decision: "rejected" };
  const target = "trigger:member.subject-2";
  const result = await f.owner.PATCH(f.request("PATCH", { accountUserId: target, ...decision }));
  assert.equal(result.status, 200);
  assert.deepEqual(f.calls.at(-1), {
    name: "review",
    args: [target, f.user.accountUserId, decision],
  });
  for (const accountUserId of [
    "trigger:",
    "trigger:member@example.test",
    "trigger:member/other",
    "trigger:" + "a".repeat(181),
  ]) {
    assert.equal(
      (await f.owner.PATCH(f.request("PATCH", { accountUserId, ...decision }))).status,
      400,
    );
  }
  const reviews = f.calls.filter((call) => call.name === "review").length;
  f.membership(false);
  assert.equal(
    (await f.owner.PATCH(f.request("PATCH", { accountUserId: target, ...decision }))).status,
    403,
  );
  f.membership(true);
  f.context({
    user: { accountUserId: "trigger:employee", email: "" },
    canUseOwnerMembership: false,
  });
  assert.equal(
    (await f.owner.PATCH(f.request("PATCH", { accountUserId: target, ...decision }))).status,
    403,
  );
  f.context(null);
  assert.equal(
    (await f.owner.PATCH(f.request("PATCH", { accountUserId: target, ...decision }))).status,
    401,
  );
  assert.equal(f.calls.filter((call) => call.name === "review").length, reviews);
});

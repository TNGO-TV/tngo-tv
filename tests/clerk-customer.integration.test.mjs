// Historical filename retained. All authentication now executes real isolated Trigger OIDC;
// legacy identity, owner membership, channel scope, CSRF and revocation assertions remain.
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { loadD1Module as load } from "./support/academy-d1-fixture.mjs";
import {
  isolatedTriggerIssuer,
  isolatedTriggerState,
  triggerFixtureLogin,
} from "./support/trigger-identity-fixture.mjs";
const paths = await load("lib/auth/customer.ts");
const request = (path = "/account", headers = {}, method = "GET") =>
  new Request("https://tngo.tv" + path, { headers, method });
async function fixture(t, { db } = {}) {
  const issuer = isolatedTriggerIssuer(["fixture_member", "fixture_owner", "fixture_second"]);
  const context = await load("lib/server/customer-context.ts");
  const env = {
    ...issuer.bindings,
    TRIGGER_OWNER_SUBJECTS: "fixture_owner",
    ...(db ? { DB: db } : {}),
  };
  const auth = await load("lib/server/trigger-web-auth.ts", {
    ...context,
    fetch: issuer.fetch,
    logError: () => {},
  });
  env.TRIGGER_AUTH_STATE = isolatedTriggerState(auth.TriggerAuthState, env);
  const boundary = await load("lib/server/customer-authentication.ts", {
    ...context,
    fetch: issuer.fetch,
    readTriggerWebSession: auth.readTriggerWebSession,
    logError: () => {},
  });
  const dispatch = (req) => auth.handleTriggerAuth(req, env, issuer.fetch);
  const login = (sub = "fixture_member") => triggerFixtureLogin(dispatch, issuer, sub);
  const run = async (
    req,
    settings = env,
    fn = async () => Response.json(context.getCustomerContext()),
  ) => {
    let failure;
    const response = await boundary.handleCustomerAuthentication(req, settings, async () => {
      try {
        return (await fn()) ?? new Response();
      } catch (error) {
        failure = error;
        throw error;
      }
    });
    if (failure) throw failure;
    return response;
  };
  return { issuer, context, env, auth, boundary, dispatch, login, run };
}

test("configuration requires issuer, client, organization, secret and private state binding", async (t) => {
  const f = await fixture(t),
    configuration = await load("lib/server/customer-configuration.ts");
  assert.equal(configuration.customerConfiguration(f.env).enabled, true);
  for (const name of [
    "TRIGGER_CUSTOMER_ISSUER",
    "TRIGGER_CUSTOMER_CLIENT_ID",
    "TRIGGER_CUSTOMER_ORG_ID",
    "TRIGGER_SESSION_SECRET",
    "TRIGGER_AUTH_STATE",
  ])
    assert.equal(
      configuration.customerConfiguration({ ...f.env, [name]: undefined }).enabled,
      false,
      name,
    );
  assert.equal(configuration.customerConfiguration({}).enabled, false);
});
test("verified Trigger identity is opaque and never copied into owner headers or contact fields", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  const req = request("/academy/library", {
    cookie: session.cookie,
    "oai-authenticated-user-email": "owner@example.com",
  });
  const res = await f.run(req),
    body = await res.json();
  assert.equal(body.user.accountUserId, "trigger:fixture_member");
  assert.equal(body.user.email, "");
  assert.equal(req.headers.get("oai-authenticated-user-email"), "owner@example.com");
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(f.context.getCustomerContext(), undefined);
});
test("verified requests bind their actual Worker database and deleted-subject tombstones deny access", async (t) => {
  let deleted = false;
  const db = {
    prepare: (sql) => {
      assert.match(sql, /account_deletions/);
      return {
        bind: (...args) => {
          assert.equal(args[0], "trigger:fixture_member");
          return { first: async () => (deleted ? { found: 1 } : null) };
        },
      };
    },
  };
  const f = await fixture(t, { db }),
    session = await f.login();
  assert.equal(
    (
      await f.run(request("/account", { cookie: session.cookie }), f.env, async () => {
        assert.equal(f.context.getCustomerContext().db, db);
        return new Response(null, { status: 204 });
      })
    ).status,
    204,
  );
  deleted = true;
  assert.equal(
    (await (await f.run(request("/account", { cookie: session.cookie }))).json()).user,
    null,
  );
});
test("issuer refuses inactive identities and callback rejects mismatched access/identity subjects", async (t) => {
  const f = await fixture(t);
  f.issuer.users.get("fixture_member").enabled = false;
  await assert.rejects(() => f.login(), /AUTH_EXCHANGE_FAILED/);
  f.issuer.users.get("fixture_member").enabled = true;
  const badFetch = async (input, init) => {
    const res = await f.issuer.fetch(input, init);
    if (new URL(input instanceof Request ? input.url : input).pathname !== "/token") return res;
    return Response.json({ ...(await res.json()), access_token: f.issuer.token("fixture_second") });
  };
  await assert.rejects(
    () =>
      triggerFixtureLogin(
        (req) => f.auth.handleTriggerAuth(req, f.env, badFetch),
        f.issuer,
        "fixture_member",
      ),
    /AUTH_TOKEN_INVALID/,
  );
});
test("pending, tampered and revoked sessions never fall back to legacy account headers", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  for (const cookie of ["__session=old", "__Host-tngo-auth-flow=pending", session.cookie + "x"])
    assert.equal(
      (
        await (
          await f.run(request("/account", { cookie, "oai-authenticated-user-id": "owner" }))
        ).json()
      ).user,
      null,
    );
  await f.dispatch(
    request("/api/auth/logout", { cookie: session.cookie, origin: "https://tngo.tv" }, "POST"),
  );
  assert.equal(
    (await (await f.run(request("/account", { cookie: session.cookie }))).json()).user,
    null,
  );
});
test("machine and provider webhook endpoints retain their own authentication", async (t) => {
  const f = await fixture(t);
  for (const path of [
    "/api/internal/media-recovery",
    "/api/webhooks/stripe-academy",
    "/api/webhooks/mux",
  ]) {
    assert.equal(f.boundary.isCustomerPath(path), false);
    const before = f.issuer.calls.length;
    assert.equal(
      (
        await f.run(
          request(path, { authorization: "Bearer machine" }),
          f.env,
          async () => new Response("existing auth"),
        )
      ).status,
      200,
    );
    assert.equal(f.issuer.calls.length, before);
  }
});
test("newsletter receives only verified opaque context and rejects unsigned headers", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  let principal = null;
  const route = await load("app/api/v1/newsletter-preferences/route.ts", {
    ...f.context,
    getNewsletterPreference: async (p) => {
      principal = p;
      return { subscribed: false, updatedAt: null, preferenceScope: "a".repeat(64) };
    },
  });
  const res = await f.run(
    request("/api/v1/newsletter-preferences", { cookie: session.cookie }),
    f.env,
    () => route.GET(),
  );
  assert.equal(res.status, 200);
  assert.equal(principal.accountUserId, "trigger:fixture_member");
  assert.equal(principal.email, "");
  assert.doesNotMatch(await res.text(), /@|phoneNumber/);
  principal = null;
  assert.equal(
    (
      await f.run(
        request("/api/v1/newsletter-preferences", {
          "oai-authenticated-user-email": "owner@example.com",
        }),
        f.env,
        () => route.GET(),
      )
    ).status,
    401,
  );
  assert.equal(principal, null);
});
test("expired or invalid sessions cannot redirect mutations into an issuer handshake", async (t) => {
  const f = await fixture(t);
  const res = await f.run(
    request("/api/account/preferences", { cookie: "__session=stale" }, "POST"),
  );
  assert.equal(res.headers.get("location"), null);
  assert.equal((await res.json()).user, null);
  assert.equal((await f.dispatch(request("/api/auth/login"))).status, 405);
});
test("concurrent real signed sessions isolate their request contexts", async (t) => {
  const f = await fixture(t),
    sessions = await Promise.all(["fixture_member", "fixture_second"].map((sub) => f.login(sub)));
  const values = await Promise.all(
    sessions.map(
      async (s) =>
        (await (await f.run(request("/account", { cookie: s.cookie }))).json()).user.accountUserId,
    ),
  );
  assert.deepEqual(values, ["trigger:fixture_member", "trigger:fixture_second"]);
  assert.equal(f.context.getCustomerContext(), undefined);
});
test("redirect destinations remain on customer pages", () => {
  for (const path of [
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/api/account/delete",
    "/signin-with-chatgpt",
    "/academy/../../api/test",
    "/account\n",
    "/activate/unknown",
  ])
    assert.equal(paths.safeAccountReturnTo(path), "/account");
  assert.equal(
    paths.safeAccountReturnTo("/academy/courses/safety?lesson=1"),
    "/academy/courses/safety?lesson=1",
  );
  assert.equal(
    paths.customerSignInPath("/activate?code=ABCD1234"),
    "/sign-in?return_to=%2Factivate%3Fcode%3DABCD1234",
  );
});
test("actual Trigger verifier rejects invalid signatures, expiry, issuer, audience, authorized party and org", async (t) => {
  const f = await fixture(t),
    now = Math.floor(Date.now() / 1000);
  for (const claims of [
    { exp: now - 61 },
    { azp: "wrong" },
    { iss: "https://wrong.invalid" },
    { aud: "wrong" },
    { client_id: "wrong" },
    { client_id: undefined },
    { "urn:zitadel:iam:user:resourceowner:id": "wrong" },
    { scope: "openid offline_access" },
    { nbf: now + 120 },
    { sub: "email@example.com" },
  ]) {
    const token = f.issuer.token("fixture_member", claims);
    assert.equal(
      (await (await f.run(request("/account", { authorization: `Bearer ${token}` }))).json()).user,
      null,
    );
  }
  for (const token of [
    f.issuer.token("fixture_member"),
    f.issuer.token("fixture_member").slice(0, -20) + "bad",
  ]) {
    const body = await (
      await f.run(request("/account", { authorization: `Bearer ${token}` }))
    ).json();
    assert.equal(
      body.user?.accountUserId ?? null,
      token.endsWith("bad") ? null : "trigger:fixture_member",
    );
  }
});
test("a signed-in member is recognised on every route that needs one, from the website and the app", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  const jwt = f.issuer.token("fixture_member");
  for (const [method, path] of [
    ["GET", "/api/search"],
    ["GET", "/api/v1/watch/progress"],
    ["PUT", "/api/v1/watch/film/actions"],
    ["GET", "/api/v1/catalog/home"],
    ["POST", "/api/v1/creator-onboarding"],
    ["GET", "/api/v1/short-form-videos"],
    ["GET", "/api/v1/homepage/slots/lead/playback"],
    ["POST", "/api/v1/partners/message/click"],
    ["PUT", "/api/v1/channels/channel/flares/flare/reactions"],
    ["GET", "/api/v1/official-channel-media/item/playback"],
    ["GET", "/api/v1/official-channel-media/item/shopping"],
    ["GET", "/api/v1/creator-films/item/playback"],
    ["GET", "/api/v1/business-films/item/playback"],
    ["GET", "/api/mobile/v1/films/film/playback"],
    ["GET", "/api/social/feed"],
  ])
    for (const headers of [{ cookie: session.cookie }, { authorization: `Bearer ${jwt}` }])
      assert.equal(
        (await (await f.run(request(path, headers, method))).json()).user?.accountUserId,
        "trigger:fixture_member",
        `${method} ${path} ${Object.keys(headers)}`,
      );
  // Pages of public artwork stay cacheable: reading them needs no account.
  assert.equal(f.boundary.isCustomerPath("/api/v1/brand-artwork/brand/logo"), false);
  assert.equal(f.boundary.isCustomerPath("/api/mobile/v1/catalogue"), false);
});
test("learner identity uses opaque context and retains legacy-header and CSRF refusals", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  const learner = await load("lib/server/academy-learner.ts", {
    ...f.context,
    getD1: () => {
      throw Error("unexpected database access");
    },
  });
  const req = request(
    "/api/academy/courses/course1/enroll",
    { cookie: session.cookie, origin: "https://tngo.tv" },
    "POST",
  );
  await f.run(req, f.env, async () => {
    const result = await learner.requireAcademyLearner(req, { sameOrigin: true });
    assert.equal(result.principal.accountUserId, "trigger:fixture_member");
    assert.equal(result.principal.actor, "");
    return new Response();
  });
  await f.run(request("/account"), f.env, async () => {
    assert.equal((await learner.requireAcademyLearner(req)).response.status, 401);
    return new Response();
  });
  await f.run(req, f.env, async () => {
    assert.equal(
      (
        await learner.requireAcademyLearner(
          request("/api/academy/courses/x/enroll", { origin: "https://evil.invalid" }, "POST"),
          { sameOrigin: true },
        )
      ).response.status,
      403,
    );
    return new Response();
  });
});
test("private session-store failure fails closed without exposing dependency errors", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  const broken = {
    ...f.env,
    TRIGGER_AUTH_STATE: {
      getByName: () => ({
        fetch: async () => {
          throw Error("sensitive fixture detail");
        },
      }),
    },
  };
  const res = await f.run(request("/account", { cookie: session.cookie }), broken);
  assert.equal(res.status, 503);
  assert.doesNotMatch(await res.text(), /sensitive fixture/);
});
test("callback preserves separate session and flow cookie headers under Workers Headers", async (t) => {
  const f = await fixture(t),
    session = await f.login(),
    cookies = session.response.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.ok(cookies.some((v) => v.startsWith("__Host-tngo-session=")));
  assert.ok(
    cookies.some((v) => v.startsWith("__Host-tngo-auth-flow=;") && v.includes("Max-Age=0")),
  );
});
test("signed-out requests cannot reuse hosted identity headers", async (t) => {
  const f = await fixture(t),
    helpers = await load("lib/server/request.ts", { ...f.context, getD1: () => null });
  await f.run(
    request("/api/studio/overview", {
      "oai-authenticated-user-email": "owner@example.com",
      "oai-authenticated-user-id": "old_owner",
    }),
    f.env,
    async () => {
      assert.equal(helpers.actorEmail(), "");
      assert.equal(helpers.actorUserId(), "");
      assert.equal(helpers.requireActor().response.status, 401);
      return new Response();
    },
  );
});
test("only explicitly configured verified Trigger subjects can request owner membership", async (t) => {
  const f = await fixture(t),
    session = await f.login("fixture_owner");
  for (const [sub, expected] of [
    [undefined, false],
    ["fixture_other", false],
    ["fixture_owner", true],
  ]) {
    const body = await (
      await f.run(request("/studio", { cookie: session.cookie }), {
        ...f.env,
        TRIGGER_OWNER_SUBJECTS: sub,
      })
    ).json();
    assert.equal(body.canUseOwnerMembership, expected);
  }
  assert.equal(f.context.ownerIdentityAllowed("owner@example.com", "trigger:fixture_owner"), false);
});
test("each configured owner requires their own active opaque owner membership", async (t) => {
  const { studiosFixture, insert } = await import("./helpers/studios-fixture.mjs");
  const dbf = await studiosFixture();
  t.after(dbf.close);
  assert.ok(
    dbf.raw
      .prepare("PRAGMA table_info(organization_memberships)")
      .all()
      .some((c) => c.name === "account_user_id"),
    "D1 integration must add explicit opaque owner membership; never email auto-link",
  );
  const f = await fixture(t, { db: dbf.db });
  f.env.TRIGGER_OWNER_SUBJECTS = "fixture_owner,fixture_second";
  const helpers = await load("lib/server/request.ts", { ...f.context, getD1: () => dbf.db });
  const studio = await load("lib/server/studio.ts", {
    ...f.context,
    ...helpers,
    getD1: () => dbf.db,
  });
  for (const sub of ["fixture_owner", "fixture_second"]) {
    const session = await f.login(sub),
      req = request("/api/studio/overview", { cookie: session.cookie });
    const status = () =>
      f.run(
        req,
        f.env,
        async () => (await studio.requireStudioOwner(req)).response ?? new Response(),
      );
    assert.equal((await status()).status, 403);
    insert(dbf.raw, "organization_memberships", {
      id: sub,
      organization_id: "org_tngo",
      account_user_id: "trigger:" + sub,
      user_email: "",
      role: "owner",
      status: "active",
    });
    assert.equal((await status()).status, 200);
    dbf.raw.prepare("UPDATE organization_memberships SET status='revoked' WHERE id=?").run(sub);
    assert.equal((await status()).status, 403);
  }
});
test("workspace roles enforce exact identities, channel scope and revocation using actual SQL", async (t) => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readdir } = await import("node:fs/promises");
  const raw = new DatabaseSync(":memory:");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((name) => /^\d.*\.sql$/.test(name))
    .sort())
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  function insert(table, values) {
    const data = { ...values };
    for (const col of raw.prepare(`PRAGMA table_info(${table})`).all())
      if (col.notnull && col.dflt_value === null && !(col.name in data))
        data[col.name] = col.type.toUpperCase() === "INTEGER" ? 0 : "";
    raw
      .prepare(
        `INSERT INTO ${table} (${Object.keys(data).join(",")}) VALUES (${Object.keys(data)
          .map(() => "?")
          .join(",")})`,
      )
      .run(...Object.values(data));
  }
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
  }
  const db = { prepare: (sql) => new Statement(sql) };
  insert("organizations", { id: "org_tngo", slug: "tngo", name: "TNGO", kind: "platform" });
  insert("organization_memberships", {
    id: "owner_membership",
    account_user_id: "trigger:user_owner",
    organization_id: "org_tngo",
    user_email: "owner@example.com",
    role: "owner",
    status: "active",
  });
  insert("organizations", {
    id: "org_fixture_other",
    slug: "fixture-other",
    name: "Other fixture",
    kind: "platform",
  });
  insert("organization_memberships", {
    id: "other_membership",
    account_user_id: "trigger:user_other",
    organization_id: "org_fixture_other",
    user_email: "other@example.com",
    role: "owner",
    status: "active",
  });
  for (const [id, expiry, status] of [
    ["active", "2099-01-01T00:00:00Z", "active"],
    ["expired", "2000-01-01T00:00:00Z", "active"],
    ["revoked", "2099-01-01T00:00:00Z", "revoked"],
  ]) {
    insert("devices", {
      id,
      user_email: "viewer@example.com",
      account_user_id: "trigger:user_customer1",
      device_identifier: id,
      token_hash: id,
      token_expires_at: expiry,
      status,
    });
  }
  for (const [id, type] of [
    ["brand_a", "manufacturer"],
    ["brand_b", "manufacturer"],
    ["instructor_a", "instructor"],
  ]) {
    insert("channels", {
      id,
      slug: id,
      name: id,
      organization_id: "org_tngo",
      channel_type: type,
      verification_status: "verified",
      publishing_status: "active",
    });
    insert("channel_studio_workspaces", {
      organization_id: "org_tngo",
      channel_id: id,
      status: "active",
    });
  }
  for (const [id, channel, subject, email, role, hash] of [
    ["member_brand", "brand_a", "user_brand", "brand@example.com", "brand_viewer", "a"],
    [
      "member_instructor",
      "instructor_a",
      "user_instructor",
      "instructor@example.com",
      "brand_editor",
      "b",
    ],
  ]) {
    insert("channel_invitations", {
      id: `invite_${id}`,
      organization_id: "org_tngo",
      channel_id: channel,
      invited_email: email,
      role,
      status: "accepted",
      token_sha256: hash.repeat(64),
      accepted_by: email,
      accepted_at: "2026-09-09T00:00:00Z",
    });
    insert("channel_memberships", {
      id,
      invitation_id: `invite_${id}`,
      organization_id: "org_tngo",
      channel_id: channel,
      account_user_id: `trigger:${subject}`,
      user_email: email,
      role,
      status: "active",
      activated_by: email,
      activated_at: "2026-09-09T00:00:00Z",
    });
  }
  const f = await fixture(t, { db });
  const context = f.context;
  const helpers = await load("lib/server/request.ts", {
    ...context,
    getD1: () => db,
    sha256Hex: () => "fixture",
  });
  const brand = await load("lib/server/brand-studio.ts", {
    ...context,
    ...helpers,
    getD1: () => db,
    sha256Hex: () => "fixture",
  });
  const academy = await load("lib/server/academy-studio.ts", {
    ...context,
    ...helpers,
    ...brand,
    getD1: () => db,
  });
  const studio = await load("lib/server/studio.ts", { ...context, ...helpers, getD1: () => db });
  const access = await load("app/api/account/access/route.ts", {
    ...context,
    ...helpers,
    ...brand,
    ...academy,
    ...studio,
  });
  const inventory = await load("app/api/studio/account-inventory/route.ts", {
    ...helpers,
    ...studio,
    getD1: () => db,
  });
  async function checkAccess(accountType, workspaces) {
    const response = await access.GET(request("/api/account/access"));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const body = await response.json();
    assert.equal(body.accountType, accountType);
    assert.deepEqual(
      body.workspaces.map((workspace) => workspace.href),
      workspaces,
    );
    return body;
  }
  const asUser = async (id, _legacyEmail, owner, fn) => {
    f.issuer.users.set(id, { enabled: true });
    f.env.TRIGGER_OWNER_SUBJECTS = owner ? id : "";
    const signedIn = await f.login(id);
    return f.run(request("/account", { cookie: signedIn.cookie }), f.env, fn);
  };
  try {
    await asUser("user_rogue", "owner@example.com", false, async () => {
      assert.equal((await inventory.GET(request("/api/studio/account-inventory"))).status, 403);
      await checkAccess("Viewer", []);
      assert.equal(await brand.brandStudioAccessForEmail("", "trigger:user_rogue"), null);
      assert.equal(await academy.academyStudioAccessForIdentity("", "trigger:user_rogue"), null);
      assert.equal(
        (await studio.requireStudioOwner(request("/api/studio/overview"))).response.status,
        403,
      );
    });
    await asUser("user_owner", "owner@example.com", true, async () => {
      const response = await inventory.GET(request("/api/studio/account-inventory"));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      const result = await response.json();
      assert.deepEqual(result.counts, {
        organizationAccess: 1,
        owners: 1,
        channelAccess: 2,
        pendingInvitations: 0,
        activeDevices: 1,
        openDeviceApprovals: 0,
        viewingHistory: 0,
        progressReceipts: 0,
        enrollments: 0,
        checkoutOrders: 0,
      });
      assert.doesNotMatch(JSON.stringify(result), /@|token_hash|user_email/);
      await checkAccess("Platform owner", ["/studio", "/channel-studio", "/course-studio"]);
      assert.equal(
        (await studio.requireStudioOwner(request("/api/studio/overview"))).response,
        null,
      );
      assert.equal((await brand.brandStudioAccessForEmail("", "trigger:user_owner")).isOwner, true);
      assert.equal(
        (await academy.academyStudioAccessForIdentity("", "trigger:user_owner")).isOwner,
        true,
      );
    });
    await asUser("user_brand", "brand@example.com", false, async () => {
      assert.deepEqual(
        (await checkAccess("Brand/channel team member", ["/channel-studio"])).channels,
        [{ name: "brand_a", role: "brand_viewer" }],
      );
      const principal = await brand.brandStudioAccessForEmail("", "trigger:user_brand");
      assert.equal(principal.channels.length, 1);
      assert.ok(brand.brandChannelAccessById(principal, "brand_a", "brand_viewer"));
      assert.equal(brand.brandChannelAccessById(principal, "brand_a", "brand_editor"), null);
      assert.equal(brand.brandChannelAccessById(principal, "brand_b"), null);
      assert.equal(await academy.academyStudioAccessForIdentity("", "trigger:user_brand"), null);
      assert.equal(
        (await studio.requireStudioOwner(request("/api/studio/overview"))).response.status,
        403,
      );
    });
    await asUser("user_other", "brand@example.com", false, async () =>
      assert.equal(await brand.brandStudioAccessForEmail("", "trigger:user_other"), null),
    );
    await asUser("user_instructor", "instructor@example.com", false, async () => {
      await checkAccess("Instructor team member", ["/channel-studio", "/course-studio"]);
      const principal = await academy.academyStudioAccessForIdentity("", "trigger:user_instructor");
      assert.ok(academy.academyChannelAccessById(principal, "instructor_a", "brand_editor"));
      assert.equal(
        academy.academyChannelAccessById(principal, "instructor_a", "brand_admin"),
        null,
      );
    });
    raw
      .prepare(
        "UPDATE channel_memberships SET status='revoked', revoked_by='owner@example.com', revoked_at='2026-09-09T01:00:00Z', revocation_reason='Test revocation' WHERE id='member_brand'",
      )
      .run();
    await asUser("user_brand", "brand@example.com", false, async () => {
      assert.equal(await brand.brandStudioAccessForEmail("", "trigger:user_brand"), null);
      await checkAccess("Viewer", []);
    });
    await context.withCustomerContext({ user: null, clerkSessionPresent: false }, async () => {
      assert.equal((await access.GET(request("/api/account/access"))).status, 401);
      assert.equal((await inventory.GET(request("/api/studio/account-inventory"))).status, 401);
    });
  } finally {
    raw.close();
  }
});

test("TV browser APIs require the real session and retain cross-origin mutation refusal", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  const helpers = await load("lib/server/request.ts", {
    ...f.context,
    getD1: () => {
      throw Error("browser must not query devices");
    },
  });
  const req = request(
    "/api/v1/playback-sessions",
    { cookie: session.cookie, origin: "https://tngo.tv" },
    "POST",
  );
  await f.run(req, f.env, async () => {
    const result = await helpers.requireViewer(req);
    assert.equal(result.response, null);
    assert.equal(result.principal.authType, "browser");
  });
  await f.run(request("/api/v1/playback-sessions", { cookie: session.cookie }), f.env, async () => {
    assert.equal(
      (
        await helpers.requireViewer(
          request("/api/v1/playback-sessions", { origin: "https://evil.invalid" }, "POST"),
        )
      ).response.status,
      403,
    );
  });
  assert.equal(
    (
      await f.run(
        request("/api/v1/playback-sessions", {
          "oai-authenticated-user-email": "viewer@example.com",
        }),
        f.env,
        async () => (await helpers.requireViewer(request("/api/v1/playback-sessions"))).response,
      )
    ).status,
    401,
  );
});
test("TV device credentials keep actual database verification and never reach issuer discovery", async (t) => {
  const f = await fixture(t),
    token = "d".repeat(43);
  let active = true,
    reads = 0;
  const hash = (await load("lib/server/crypto.ts")).sha256Hex;
  const expected = await hash(token);
  const db = {
    prepare: (sql) => ({
      bind: (...args) => ({
        first: async () => {
          assert.match(sql, /token_hash = \? AND status = 'active' AND token_expires_at > \?/);
          reads++;
          return active && args[0] === expected
            ? {
                id: "device_fixture",
                userEmail: "viewer@example.com",
                accountUserId: "trigger:fixture_member",
              }
            : null;
        },
        run: async () => ({ meta: { changes: 1 } }),
      }),
    }),
  };
  const helpers = await load("lib/server/request.ts", { ...f.context, getD1: () => db });
  const req = request("/api/v1/playback-sessions", { authorization: `Bearer ${token}` }, "POST"),
    before = f.issuer.calls.length;
  const res = await f.run(req, f.env, async () => {
    const auth = await helpers.requireViewer(req);
    return auth.response ?? Response.json(auth.principal);
  });
  assert.equal((await res.json()).authType, "device");
  assert.equal(reads, 1);
  assert.equal(f.issuer.calls.length, before);
  active = false;
  assert.equal(
    (await f.run(req, f.env, async () => (await helpers.requireViewer(req)).response)).status,
    401,
  );
});
test("broken issuer configuration cannot activate legacy identity access", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  for (const settings of [
    {},
    { ...f.env, TRIGGER_CUSTOMER_ISSUER: "http://bad.invalid" },
    { ...f.env, TRIGGER_CUSTOMER_CLIENT_ID: undefined },
  ]) {
    const body = await (
      await f.run(
        request("/studio", {
          cookie: session.cookie,
          "oai-authenticated-user-email": "owner@example.com",
        }),
        settings,
      )
    ).json();
    assert.equal(body.user, null);
  }
});
test("canonical customer hosts retain sessions and lookalike origins cannot authenticate", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  for (const host of ["https://tngo.tv", "https://shop.tngo.tv"]) {
    const body = await (
      await f.run(new Request(host + "/account", { headers: { cookie: session.cookie } }))
    ).json();
    assert.equal(body.user.accountUserId, "trigger:fixture_member");
  }
  for (const host of [
    "https://tngo.tv.evil.invalid",
    "https://evil.tngo.tv",
    "http://tngo.tv",
    "https://tngo.tv:444",
  ])
    assert.equal(
      (
        await (
          await f.run(new Request(host + "/account", { headers: { cookie: session.cookie } }))
        ).json()
      ).user,
      null,
    );
});
test("Flight requests receive the same verified subject and exact owner allowlist", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  for (const root of [
    "sign-in",
    "sign-up",
    "welcome",
    "account",
    "academy",
    "studio",
    "channel-studio",
    "course-studio",
    "channel-access",
  ])
    for (const suffix of [".rsc", "/section.rsc"])
      for (const [owner, expected] of [
        [undefined, false],
        ["fixture_other", false],
        ["fixture_member", true],
      ]) {
        const path = "/" + root + suffix;
        assert.equal(f.boundary.isCustomerPath(path), true);
        const res = await f.run(request(path, { cookie: session.cookie }), {
            ...f.env,
            TRIGGER_OWNER_SUBJECTS: owner,
          }),
          body = await res.json();
        assert.equal(body.user.accountUserId, "trigger:fixture_member");
        assert.equal(body.user.email, "");
        assert.equal(body.canUseOwnerMembership, expected);
        assert.equal(res.headers.get("cache-control"), "private, no-store");
        assert.equal(f.context.getCustomerContext(), undefined);
      }
});
test("page guards preserve real sessions and reject invalid sessions without hosted-header fallback", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  class Redirect extends Error {}
  const page = await load("app/customer-auth.ts", {
    ...f.context,
    redirect: (url) => {
      throw new Redirect(url);
    },
  });
  for (const path of [
    "/account",
    "/academy/library",
    "/studio",
    "/channel-studio",
    "/course-studio",
    "/channel-access",
  ]) {
    await f.run(request(path + ".rsc", { cookie: session.cookie }), f.env, async () => {
      assert.equal((await page.requireCustomerUser(path)).accountUserId, "trigger:fixture_member");
    });
    for (const cookie of ["", "__session=old", session.cookie + "x"])
      await f.run(
        request(path + ".rsc", { cookie, "oai-authenticated-user-email": "owner@example.com" }),
        f.env,
        async () => {
          await assert.rejects(
            () => page.requireCustomerUser(path),
            (error) => error instanceof Redirect && error.message.startsWith("/sign-in?return_to="),
          );
        },
      );
  }
});
test("Flight matching does not admit prefix lookalikes or machine endpoints", async (t) => {
  const f = await fixture(t);
  for (const path of [
    "/course-studio.rsc.json",
    "/course-studio.rsc/extra",
    "/course-studio-other.rsc",
    "/api/internal/owner-backup.rsc",
    "/api/webhooks/stripe-academy.rsc",
    "/api/v1/catalog/home.rsc",
  ])
    assert.equal(f.boundary.isCustomerPath(path), false, path);
});
test("workers.dev never acquires an account through a copied valid session", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  for (const host of [
    "https://tngo-tv.zenas-capetown.workers.dev",
    "https://tngo-tv.evil.workers.dev",
  ])
    assert.equal(
      (
        await (
          await f.run(
            new Request(host + "/account/billing", { headers: { cookie: session.cookie } }),
          )
        ).json()
      ).user,
      null,
    );
});
test("removed shop and booking returns fall back to account", () => {
  for (const path of [
    "/account/bookings",
    "/shop",
    "/shop/books",
    "/shop/cart",
    "/shop/orders",
    "/shop/orders/order_fixture",
    "/shop/creator/reviewed-creator",
    "/shop//evil.test",
    "/shop/../../api/private",
  ])
    assert.equal(paths.safeAccountReturnTo(path), "/account");
});
test("Watch and Social return paths retain destinations and reject lookalikes", () => {
  for (const path of ["/watch", "/watch/film", "/social", "/social/profile?tab=flares"])
    assert.equal(paths.safeAccountReturnTo(path), path);
  for (const path of [
    "/watch-evil",
    "/social-evil",
    "//evil.test/social",
    "https://evil.test/watch",
    "/social/../../api/private",
  ])
    assert.equal(paths.safeAccountReturnTo(path), "/account");
});
test("each request reads revocation state and account/session boundaries cannot reuse cached profiles", async (t) => {
  const f = await fixture(t),
    a = await f.login(),
    b = await f.login(),
    other = await f.login("fixture_second");
  assert.notEqual(a.cookie, b.cookie);
  const read = async (cookie) => (await (await f.run(request("/account", { cookie }))).json()).user;
  assert.equal((await read(a.cookie)).accountUserId, "trigger:fixture_member");
  await f.dispatch(
    request("/api/auth/logout", { origin: "https://tngo.tv", cookie: a.cookie }, "POST"),
  );
  assert.equal(await read(a.cookie), null);
  assert.equal((await read(b.cookie)).accountUserId, "trigger:fixture_member");
  assert.equal((await read(other.cookie)).accountUserId, "trigger:fixture_second");
});
test("recovery routes preserve their machine bearer without sending it to Trigger", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  for (const suffix of ["", "/", "/jobs/123/complete"])
    for (const cookie of ["", session.cookie]) {
      const before = f.issuer.calls.length,
        req = request("/api/internal/media-recovery" + suffix, {
          authorization: "Bearer machine",
          cookie,
        });
      const res = await f.run(req, f.env, async () => {
        assert.equal(req.headers.get("authorization"), "Bearer machine");
        assert.equal(f.context.getCustomerContext().user, null);
        return new Response(null, { status: 204 });
      });
      assert.equal(res.status, 204);
      assert.equal(f.issuer.calls.length, before);
    }
});
test("retired section hosts cannot obtain account identity", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  for (const sub of ["academy", "creators", "brands", "studio"])
    assert.equal(
      (
        await (
          await f.run(
            new Request(`https://${sub}.tngo.tv/api/account`, {
              headers: { cookie: session.cookie },
            }),
          )
        ).json()
      ).user,
      null,
    );
});
test("Studio does not resurrect retired handshake cookies and session status reflects revocation", async (t) => {
  const f = await fixture(t),
    session = await f.login();
  for (const cookie of ["__client_uat=12345", "__client_uat_example=12345", "__session=stale"]) {
    const res = await f.run(request("/studio/channel-access", { cookie }));
    assert.equal(res.headers.get("location"), null);
    assert.equal((await res.json()).user, null);
  }
  assert.equal(
    (await (await f.dispatch(request("/api/auth/session", { cookie: session.cookie }))).json())
      .signedIn,
    true,
  );
  await f.dispatch(
    request("/api/auth/logout", { cookie: session.cookie, origin: "https://tngo.tv" }, "POST"),
  );
  assert.equal(
    (await (await f.dispatch(request("/api/auth/session", { cookie: session.cookie }))).json())
      .signedIn,
    false,
  );
});
test("Brand Studio root initialization remains exact, including Flight", async (t) => {
  const f = await fixture(t);
  for (const path of ["/brand-studio", "/brand-studio/", "/brand-studio.rsc"])
    assert.equal(f.boundary.isCustomerPath(path), true);
  for (const path of ["/brand-studio/private", "/brand-studio-extra"])
    assert.equal(f.boundary.isCustomerPath(path), false);
});

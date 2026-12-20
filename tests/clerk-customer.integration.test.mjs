import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { createClerkClient } from "@clerk/backend";

async function load(relative, dependencies = {}) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const file = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true);
  let body = "";
  for (const node of file.statements)
    if (!ts.isImportDeclaration(node) && !(ts.isExportDeclaration(node) && node.moduleSpecifier))
      body += node.getFullText(file);
  const key = `__clerk_test_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = transpileFixture(
    `const { ${Object.keys(dependencies).join(",")} } = globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const context = await load("lib/server/customer-context.ts", { AsyncLocalStorage });
const configuration = await load("lib/server/clerk-configuration.ts");
const paths = await load("lib/auth/customer.ts", { PAYWALL_ENFORCED: false });
const env = {
  CLERK_PUBLISHABLE_KEY: `pk_live_${Buffer.from("clerk.tngo.tv$").toString("base64")}`,
  CLERK_SECRET_KEY: "sk_live_testfixtureonly",
  TNGO_CLERK_ENABLED: "true",
};
const profile = {
  id: "user_customer1",
  banned: false,
  locked: false,
  primaryEmailAddressId: "email_1",
  emailAddresses: [
    { id: "email_1", emailAddress: "Viewer@example.com", verification: { status: "verified" } },
  ],
  firstName: "Test",
  lastName: "Viewer",
};
async function mockHandler(state = {}, user = profile) {
  return load("lib/server/clerk-customer.ts", {
    ...configuration,
    ...(await load("lib/server/crypto.ts")),
    ...context,
    createClerkClient: () => ({
      authenticateRequest: async (_request, options) => {
        assert.equal(options.acceptsToken, "session_token");
        assert.deepEqual(options.authorizedParties, ["https://tngo.tv"]);
        return {
          status: "signed-in",
          isAuthenticated: true,
          headers: new Headers(),
          toAuth: () => ({
            userId: profile.id,
            sessionStatus: "active",
            sessionClaims: { iss: "https://clerk.tngo.tv", azp: "https://tngo.tv" },
          }),
          ...state,
        };
      },
      users: { getUser: async () => user },
    }),
  });
}
const request = (path = "/academy/library", headers = {}) =>
  new Request(`https://tngo.tv${path}`, { headers });
const showContext = async () => Response.json(context.getCustomerContext() ?? null);

test("configuration requires explicit activation and matching key modes", () => {
  assert.equal(configuration.clerkConfiguration({}).enabled, false);
  assert.equal(
    configuration.clerkConfiguration({ ...env, TNGO_CLERK_ENABLED: "false" }).enabled,
    false,
  );
  assert.equal(
    configuration.clerkConfiguration({ ...env, CLERK_SECRET_KEY: "sk_test_fixture" }).enabled,
    false,
  );
  assert.equal(configuration.clerkConfiguration(env).enabled, true);
});

test("verified Clerk identity is namespaced and never copied into owner headers", async () => {
  const handler = await mockHandler();
  const req = request("/academy/library", {
    cookie: "__session=test",
    "oai-authenticated-user-email": "owner@example.com",
  });
  const response = await handler.handleCustomerAuthentication(req, env, showContext);
  const result = await response.json();
  assert.equal(result.user.accountUserId, "clerk:user_customer1");
  assert.equal(result.user.email, "viewer@example.com");
  assert.equal(req.headers.get("oai-authenticated-user-email"), "owner@example.com");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(context.getCustomerContext(), undefined);
});

test("verified requests bind their Worker database for access reads", async () => {
  const handler = await mockHandler();
  const db = { prepare: () => ({ bind: () => ({ first: async () => null }) }) };
  const response = await handler.handleCustomerAuthentication(
    request("/watch", { cookie: "__session=test" }),
    { ...env, DB: db },
    async () => {
      assert.equal(context.getCustomerContext().db, db);
      return new Response(null, { status: 204 });
    },
  );
  assert.equal(response.status, 204);
  assert.equal(context.getCustomerContext(), undefined);
});

test("unverified, banned, locked, and mismatched users cannot obtain customer access", async () => {
  for (const user of [
    { ...profile, banned: true },
    { ...profile, locked: true },
    { ...profile, id: "user_other" },
    { ...profile, primaryEmailAddressId: "email_other" },
    {
      ...profile,
      emailAddresses: [{ ...profile.emailAddresses[0], verification: { status: "unverified" } }],
    },
  ]) {
    const handler = await mockHandler({}, user);
    const response = await handler.handleCustomerAuthentication(
      request("/account", { cookie: "__session=test" }),
      env,
      showContext,
    );
    assert.equal((await response.json()).user, null);
  }
});

test("pending sessions and invalid sessions cannot fall back to a legacy account", async () => {
  for (const state of [
    { toAuth: () => ({ userId: profile.id, sessionStatus: "pending" }) },
    { isAuthenticated: false, status: "signed-out", toAuth: () => ({ userId: null }) },
  ]) {
    const handler = await mockHandler(state);
    const result = await (
      await handler.handleCustomerAuthentication(
        request("/account", { cookie: "__session=invalid" }),
        env,
        showContext,
      )
    ).json();
    assert.equal(result.user, null);
    assert.equal(result.clerkSessionPresent, true);
  }
});

test("machine and provider webhook endpoints retain their own authentication", async () => {
  const handler = await load("lib/server/clerk-customer.ts", {
    ...configuration,
    ...context,
    createClerkClient: () => {
      throw new Error("must not be called");
    },
  });
  for (const path of [
    "/api/internal/media-recovery",
    "/api/webhooks/stripe-academy",
    "/api/webhooks/mux",
  ]) {
    assert.equal(handler.isCustomerPath(path), false);
    assert.equal(
      (
        await handler.handleCustomerAuthentication(
          request(path),
          env,
          async () => new Response("existing auth"),
        )
      ).status,
      200,
    );
  }
});

test("newsletter preferences receive only verified customer context at the Worker boundary", async () => {
  let readPrincipal = null;
  const route = await load("app/api/v1/newsletter-preferences/route.ts", {
    ...context,
    getNewsletterPreference: async (principal) => {
      readPrincipal = principal;
      return {
        email: principal.email,
        subscribed: false,
        updatedAt: null,
        preferenceScope: "a".repeat(64),
      };
    },
    apiError: (code, message, status) => Response.json({ error: { code, message } }, { status }),
    NewsletterPreferenceError: class extends Error {},
  });
  const handler = await mockHandler();
  assert.equal(handler.isCustomerPath("/api/v1/newsletter-preferences"), true);
  const req = request("/api/v1/newsletter-preferences", {
    cookie: "__session=test",
    "oai-authenticated-user-email": "other@example.com",
  });
  const response = await handler.handleCustomerAuthentication(req, env, () => route.GET());
  assert.equal(response.status, 200);
  assert.equal(readPrincipal.accountUserId, "clerk:user_customer1");
  assert.equal((await response.json()).email, "viewer@example.com");
  readPrincipal = null;
  const unverified = await mockHandler(
    {},
    {
      ...profile,
      emailAddresses: [{ ...profile.emailAddresses[0], verification: { status: "unverified" } }],
    },
  );
  assert.equal(
    (await unverified.handleCustomerAuthentication(req, env, () => route.GET())).status,
    401,
  );
  const legacy = request("/api/v1/newsletter-preferences", {
    "oai-authenticated-user-email": "owner@example.com",
  });
  const signedOut = await mockHandler({
    status: "signed-out",
    isAuthenticated: false,
    toAuth: () => ({ userId: null }),
  });
  assert.equal(
    (await signedOut.handleCustomerAuthentication(legacy, env, () => route.GET())).status,
    401,
  );
  assert.equal(readPrincipal, null);
});

test("session handshake refreshes navigation but never redirects a mutation", async () => {
  const handler = await mockHandler({
    status: "handshake",
    headers: new Headers({ location: "https://clerk.tngo.tv/v1/client/handshake" }),
  });
  assert.equal(
    (
      await handler.handleCustomerAuthentication(
        request("/academy/library", { cookie: "__session=test" }),
        env,
        showContext,
      )
    ).status,
    307,
  );
  const post = new Request("https://tngo.tv/api/academy/courses/course1/enroll", {
    method: "POST",
    headers: { cookie: "__session=test" },
  });
  const response = await handler.handleCustomerAuthentication(post, env, showContext);
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("location"), null);
});

test("request context isolates concurrent customers", async () => {
  const first = { user: { ...profile, accountUserId: "clerk:first" }, clerkSessionPresent: true };
  const second = { user: { ...profile, accountUserId: "clerk:second" }, clerkSessionPresent: true };
  const results = await Promise.all(
    [first, second].map((value) =>
      context.withCustomerContext(value, async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return context.getCustomerContext().user.accountUserId;
      }),
    ),
  );
  assert.deepEqual(results, ["clerk:first", "clerk:second"]);
  assert.equal(context.getCustomerContext(), undefined);
});

test("redirect destinations remain on customer pages", () => {
  for (const value of [
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/api/account/delete",
    "/signin-with-chatgpt",
    "/academy/../../api/test",
    "/account\n",
  ]) {
    assert.equal(paths.safeAccountReturnTo(value), "/account");
  }
  assert.equal(
    paths.safeAccountReturnTo("/academy/courses/safety?lesson=1"),
    "/academy/courses/safety?lesson=1",
  );
  assert.equal(
    paths.customerSignInPath("/activate?code=ABCD1234"),
    "/sign-in?return_to=%2Factivate%3Fcode%3DABCD1234",
  );
  assert.equal(paths.safeAccountReturnTo("/activate/unknown"), "/account");
});

test("actual Clerk SDK verifies JWT signatures, expiry, issuer and authorised party", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwtKey = publicKey.export({ type: "spki", format: "pem" });
  let profileReads = 0;
  const handler = await load("lib/server/clerk-customer.ts", {
    ...configuration,
    ...context,
    createClerkClient: (options) => {
      const client = createClerkClient({ ...options, jwtKey });
      client.users.getUser = async () => {
        profileReads++;
        return profile;
      };
      return client;
    },
  });
  const now = Math.floor(Date.now() / 1000);
  function token(overrides = {}) {
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const data = `${encode({ alg: "RS256", typ: "JWT", kid: "fixture" })}.${encode({ iss: "https://clerk.tngo.tv", sub: profile.id, sid: "sess_fixture", azp: "https://tngo.tv", iat: now, nbf: now - 1, exp: now + 60, v: 2, sts: "active", ...overrides })}`;
    return `${data}.${sign("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url")}`;
  }
  for (const [bearer, valid] of [
    [token(), true],
    [token({ exp: now - 60 }), false],
    [token({ azp: "https://evil.example" }), false],
    [token({ iss: "https://wrong.clerk.accounts.dev" }), false],
    [token().slice(0, -20) + "bad", false],
  ]) {
    const before = profileReads;
    const response = await handler.handleCustomerAuthentication(
      request("/account", { authorization: `Bearer ${bearer}` }),
      env,
      showContext,
    );
    const result = await response.json();
    if (valid) {
      assert.equal(response.status, 200);
      assert.equal(result.user.accountUserId, "clerk:user_customer1");
      assert.equal(profileReads, before + 1);
    } else {
      assert.equal(result.user ?? null, null);
      assert.equal(profileReads, before);
    }
  }
});

test("learner access uses verified customer context, rejects legacy headers, and retains CSRF checks", async () => {
  const requestHelpers = await load("lib/server/request.ts", {
    ...context,
    getD1: () => {
      throw new Error("unexpected database access");
    },
    sha256Hex: () => {
      throw new Error("unexpected device auth");
    },
  });
  const learner = await load("lib/server/academy-learner.ts", {
    ...requestHelpers,
    ...context,
    BrandStudioInputError: class extends Error {},
    readBoundedJson: async () => ({}),
  });
  const req = request("/api/academy/courses/course1/enroll", {
    origin: "https://tngo.tv",
    "oai-authenticated-user-email": "legacy@example.com",
    "oai-authenticated-user-id": "legacy1",
  });
  const legacy = await learner.requireAcademyLearner(req, { sameOrigin: true });
  assert.equal(legacy.principal, null);
  assert.equal(legacy.response.status, 401);
  const customer = (await mockHandler()).customerFromClerkUser(profile);
  const signedIn = await context.withCustomerContext(
    { user: customer, clerkSessionPresent: true },
    () => learner.requireAcademyLearner(req, { sameOrigin: true }),
  );
  assert.equal(signedIn.principal.accountUserId, "clerk:user_customer1");
  assert.equal(signedIn.principal.actor, "viewer@example.com");
  const invalid = await context.withCustomerContext({ user: null, clerkSessionPresent: true }, () =>
    learner.requireAcademyLearner(req),
  );
  assert.equal(invalid.response.status, 401);
  const crossOrigin = request("/api/academy/courses/course1/enroll", {
    origin: "https://evil.example",
  });
  const forbidden = await context.withCustomerContext(
    { user: customer, clerkSessionPresent: true },
    () => learner.requireAcademyLearner(crossOrigin, { sameOrigin: true }),
  );
  assert.equal(forbidden.response.status, 403);
});

test("provider failure fails closed and does not leak SDK errors", async () => {
  const handler = await load("lib/server/clerk-customer.ts", {
    ...configuration,
    ...context,
    createClerkClient: () => {
      throw new Error("sensitive fixture detail");
    },
  });
  const response = await handler.handleCustomerAuthentication(
    request("/academy/library", { cookie: "__session=test" }),
    env,
    async () => {
      throw new Error("must not run");
    },
  );
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /sensitive fixture/);
});

test("session cookies preserve multiple values under the Workers Headers API", async () => {
  const handler = await mockHandler();
  const cookies = [
    "__session=one; Expires=Wed, 09 Sep 2026 12:00:00 GMT; HttpOnly",
    "__client_uat=two; Secure",
  ];
  const workerHeaders = {
    getAll: (name) => {
      assert.equal(name, "Set-Cookie");
      return cookies;
    },
  };
  assert.deepEqual(handler.clerkResponseCookies(workerHeaders), cookies);
  assert.deepEqual(handler.clerkResponseCookies(new Headers()), []);
});

test("Clerk-enabled signed-out requests cannot reuse old hosted identity headers", async () => {
  const helpers = await load("lib/server/request.ts", {
    ...context,
    getD1: () => null,
    sha256Hex: () => "",
  });
  const req = request("/api/studio/overview", {
    "oai-authenticated-user-email": "owner@example.com",
    "oai-authenticated-user-id": "old_owner",
  });
  await context.withCustomerContext({ user: null, clerkSessionPresent: false }, async () => {
    assert.equal(await helpers.resolveViewer(req), null);
    assert.equal(helpers.actorEmail(), "");
    assert.equal(helpers.actorUserId(), "");
    assert.equal(helpers.requireActor().response.status, 401);
  });
});

test("only an explicitly configured verified Clerk subject can use owner memberships", async () => {
  const handler = await mockHandler();
  for (const [ownerId, expected] of [
    [undefined, false],
    ["user_someoneelse", false],
    [profile.id, true],
  ]) {
    const result = await (
      await handler.handleCustomerAuthentication(
        request("/studio", { cookie: "__session=test" }),
        { ...env, TNGO_CLERK_OWNER_USER_ID: ownerId },
        showContext,
      )
    ).json();
    assert.equal(result.canUseOwnerMembership, expected);
  }
  assert.equal(
    context.ownerIdentityAllowed(profile.emailAddresses[0].emailAddress, "clerk:user_customer1"),
    false,
  );
});

test("each configured owner needs their own active owner membership", async (t) => {
  const { studiosFixture, insert } = await import("./helpers/studios-fixture.mjs");
  const fixture = await studiosFixture();
  t.after(() => fixture.close());
  const helpers = await load("lib/server/request.ts", { ...context, getD1: () => fixture.db });
  const studio = await load("lib/server/studio.ts", {
    ...context,
    ...helpers,
    getD1: () => fixture.db,
  });
  fixture.raw
    .prepare("UPDATE organization_memberships SET account_user_id=? WHERE id=?")
    .run("clerk:user_first", "studio-fixture-owner");
  const settings = { ...env, TNGO_CLERK_OWNER_USER_ID: "user_first, user_second,,user_first" };
  for (const [id, email] of [
    ["user_first", fixture.auth.actor],
    ["user_second", "second@example.test"],
    ["user_firstExtra", fixture.auth.actor],
  ]) {
    const handler = await mockHandler(
      {
        toAuth: () => ({
          userId: id,
          sessionStatus: "active",
          sessionClaims: { iss: "https://clerk.tngo.tv", azp: "https://tngo.tv" },
        }),
      },
      { ...profile, id, emailAddresses: [{ ...profile.emailAddresses[0], emailAddress: email }] },
    );
    const req = request("/api/studio/overview", { cookie: "__session=fixture" });
    const status = async () =>
      (
        await handler.handleCustomerAuthentication(
          req,
          settings,
          async () => (await studio.requireStudioOwner(req)).response ?? new Response(null),
        )
      ).status;
    if (id === "user_second") {
      assert.equal(await status(), 403);
      insert(fixture.raw, "organization_memberships", {
        id: "second-owner",
        account_user_id: "clerk:user_second",
        organization_id: fixture.auth.organizationId,
        user_email: email,
        role: "platform_owner",
        status: "active",
      });
      assert.equal(await status(), 200);
      fixture.raw
        .prepare("UPDATE organization_memberships SET status=? WHERE id=?")
        .run("revoked", "second-owner");
    }
    assert.equal(await status(), id === "user_first" ? 200 : 403);
  }
});

test("workspace roles enforce exact identities, channel scope and revocation using actual SQL", async () => {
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
    account_user_id: "clerk:user_owner",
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
    account_user_id: "clerk:user_other",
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
      account_user_id: "clerk:user_customer1",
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
      account_user_id: `clerk:${subject}`,
      user_email: email,
      role,
      status: "active",
      activated_by: email,
      activated_at: "2026-09-09T00:00:00Z",
    });
  }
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
  const asUser = (id, email, owner, fn) =>
    context.withCustomerContext(
      {
        user: {
          accountUserId: `clerk:${id}`,
          email,
          provider: "clerk",
          displayName: email,
          fullName: null,
        },
        clerkSessionPresent: true,
        canUseOwnerMembership: owner,
      },
      fn,
    );
  try {
    await asUser("user_rogue", "owner@example.com", false, async () => {
      assert.equal((await inventory.GET(request("/api/studio/account-inventory"))).status, 403);
      await checkAccess("Viewer", []);
      assert.equal(
        await brand.brandStudioAccessForEmail("owner@example.com", "clerk:user_rogue"),
        null,
      );
      assert.equal(
        await academy.academyStudioAccessForIdentity("owner@example.com", "clerk:user_rogue"),
        null,
      );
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
      assert.equal(
        (await brand.brandStudioAccessForEmail("owner@example.com", "clerk:user_owner")).isOwner,
        true,
      );
      assert.equal(
        (await academy.academyStudioAccessForIdentity("owner@example.com", "clerk:user_owner"))
          .isOwner,
        true,
      );
    });
    await asUser("user_brand", "brand@example.com", false, async () => {
      assert.deepEqual(
        (await checkAccess("Brand/channel team member", ["/channel-studio"])).channels,
        [{ name: "brand_a", role: "brand_viewer" }],
      );
      const principal = await brand.brandStudioAccessForEmail(
        "brand@example.com",
        "clerk:user_brand",
      );
      assert.equal(principal.channels.length, 1);
      assert.ok(brand.brandChannelAccessById(principal, "brand_a", "brand_viewer"));
      assert.equal(brand.brandChannelAccessById(principal, "brand_a", "brand_editor"), null);
      assert.equal(brand.brandChannelAccessById(principal, "brand_b"), null);
      assert.equal(
        await academy.academyStudioAccessForIdentity("brand@example.com", "clerk:user_brand"),
        null,
      );
      assert.equal(
        (await studio.requireStudioOwner(request("/api/studio/overview"))).response.status,
        403,
      );
    });
    await asUser("user_other", "brand@example.com", false, async () =>
      assert.equal(
        await brand.brandStudioAccessForEmail("brand@example.com", "clerk:user_other"),
        null,
      ),
    );
    await asUser("user_instructor", "instructor@example.com", false, async () => {
      await checkAccess("Instructor team member", ["/channel-studio", "/course-studio"]);
      const principal = await academy.academyStudioAccessForIdentity(
        "instructor@example.com",
        "clerk:user_instructor",
      );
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
      assert.equal(
        await brand.brandStudioAccessForEmail("brand@example.com", "clerk:user_brand"),
        null,
      );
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

test("TV browser APIs use Clerk cookies and reject legacy identity and cross-origin writes", async () => {
  const helpers = await load("lib/server/request.ts", {
    ...context,
    getD1: () => {
      throw new Error("browser must not query devices");
    },
    sha256Hex: () => "",
  });
  const handler = await mockHandler();
  for (const path of ["/api/v1/catalog/home", "/api/v1/playback-sessions", "/api/v1/progress"]) {
    assert.equal(handler.isCustomerPath(path), true);
    const req = request(path, {
      cookie: "__session=test",
      "oai-authenticated-user-email": "old@example.com",
    });
    const response = await handler.handleCustomerAuthentication(req, env, async () =>
      Response.json(await helpers.requireViewer(req)),
    );
    const result = await response.json();
    assert.equal(result.principal.accountUserId, "clerk:user_customer1");
    assert.equal(result.principal.authType, "browser");
    const legacy = request(path, { "oai-authenticated-user-email": "owner@example.com" });
    assert.equal(
      (
        await handler.handleCustomerAuthentication(
          legacy,
          env,
          async () => (await helpers.requireViewer(legacy)).response,
        )
      ).status,
      401,
    );
  }
  for (const origin of [undefined, "https://evil.example", "https://tngo.tv"]) {
    const req = new Request("https://tngo.tv/api/v1/progress", {
      method: "PUT",
      headers: { cookie: "__session=test", ...(origin ? { origin } : {}) },
    });
    const response = await handler.handleCustomerAuthentication(req, env, async () => {
      const auth = await helpers.requireViewer(req);
      return auth.response ?? new Response(null, { status: 204 });
    });
    assert.equal(response.status, origin === "https://tngo.tv" ? 204 : 403);
  }
});

test("TV device tokens retain database verification without being sent to Clerk", async () => {
  const { createHash } = await import("node:crypto");
  const sha256Hex = async (value) => createHash("sha256").update(value).digest("hex");
  const token = "device_fixture_".padEnd(48, "x");
  const hash = await sha256Hex(token);
  let deviceActive = true;
  let deviceReads = 0;
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              deviceReads++;
              assert.match(sql, /status = 'active' AND token_expires_at > \?/);
              return deviceActive && args[0] === hash
                ? { id: "device_fixture", accountUserId: "clerk:user_customer1" }
                : null;
            },
            async run() {
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
  const helpers = await load("lib/server/request.ts", { ...context, getD1: () => db, sha256Hex });
  const handler = await load("lib/server/clerk-customer.ts", {
    ...configuration,
    ...context,
    createClerkClient: () => {
      throw new Error("device-only request must not call Clerk");
    },
  });
  async function resolve(req, activeHandler = handler) {
    return activeHandler.handleCustomerAuthentication(req, env, async () => {
      const auth = await helpers.requireViewer(req);
      return auth.response ?? Response.json(auth.principal);
    });
  }
  const req = new Request("https://tngo.tv/api/v1/playback-sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "oai-authenticated-user-email": "old@example.com",
    },
  });
  assert.equal((await (await resolve(req)).json()).authType, "device");
  assert.equal(deviceReads, 1);
  deviceActive = false;
  assert.equal((await resolve(req)).status, 401);
  deviceActive = true;
  const mixed = request("/api/v1/catalog/home", {
    authorization: `Bearer ${token}`,
    cookie: "__session=test",
  });
  const cookieHandler = await load("lib/server/clerk-customer.ts", {
    ...configuration,
    ...context,
    createClerkClient: () => ({
      authenticateRequest: async (clerkRequest) => {
        assert.equal(clerkRequest.headers.has("authorization"), false);
        assert.equal(clerkRequest.headers.get("cookie"), "__session=test");
        return {
          isAuthenticated: true,
          status: "signed-in",
          headers: new Headers(),
          toAuth: () => ({
            userId: profile.id,
            sessionClaims: { iss: "https://clerk.tngo.tv", azp: "https://tngo.tv" },
          }),
        };
      },
      users: { getUser: async () => profile },
    }),
  });
  assert.equal((await resolve(mixed, cookieHandler)).status, 200);
  assert.equal(mixed.headers.get("authorization"), `Bearer ${token}`);
});

test("enabled Clerk with broken configuration cannot fall back to legacy access", async () => {
  const pages = await load("worker/public-page-cache.ts");
  const handler = await load("lib/server/clerk-customer.ts", {
    ...pages,
    ...configuration,
    ...context,
    createClerkClient: () => {
      throw new Error("invalid configuration must not call Clerk");
    },
  });
  for (const settings of [
    { TNGO_CLERK_ENABLED: "true" },
    { ...env, CLERK_SECRET_KEY: undefined },
    { ...env, CLERK_SECRET_KEY: "sk_test_fixture" },
    { ...env, CLERK_PUBLISHABLE_KEY: "pk_live_invalid" },
  ]) {
    for (const path of [
      "/studio",
      "/api/brand-studio/session",
      "/api/account/access",
      "/api/v1/catalog/home",
    ]) {
      const req = request(path, {
        "oai-authenticated-user-email": "owner@example.com",
        "oai-authenticated-user-id": "old_owner",
      });
      const response = await handler.handleCustomerAuthentication(req, settings, () => {
        throw new Error("must not use legacy identity");
      });
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.doesNotMatch(await response.text(), /sk_|pk_|owner@example/);
    }
    assert.equal(
      (await handler.handleCustomerAuthentication(request("/"), settings, showContext)).status,
      200,
    );
    for (const path of ["/api/internal/media-recovery", "/api/webhooks/stripe-academy"]) {
      assert.equal(
        (
          await handler.handleCustomerAuthentication(
            request(path),
            settings,
            async () => new Response("independent"),
          )
        ).status,
        503,
      );
    }
  }
  for (const settings of [{}, { ...env, TNGO_CLERK_ENABLED: "false" }]) {
    assert.equal(
      (
        await handler.handleCustomerAuthentication(request("/studio"), settings, async () =>
          assert.fail("private handler ran"),
        )
      ).status,
      503,
    );
  }
});

test("new primary domain accepts customer pages directly and rejects lookalike origins", async () => {
  const handler = await mockHandler({
    isAuthenticated: false,
    status: "signed-out",
    toAuth: () => ({ userId: null }),
  });
  for (const path of ["/academy", "/account", "/sign-in", "/studio", "/academy/library"]) {
    const response = await handler.handleCustomerAuthentication(
      new Request(`https://tngo.tv${path}`),
      env,
      showContext,
    );
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("location"), null, path);
    assert.equal((await response.json()).user, null);
  }
  for (const origin of [
    "https://tngo.tv.evil.example",
    "https://evil.tngo.tv",
    "http://tngo.tv",
    "https://tngo.tv:444",
  ]) {
    const response = await handler.handleCustomerAuthentication(
      new Request(`${origin}/academy`),
      env,
      showContext,
    );
    assert.equal(response.status, 403, origin);
  }
  const authenticated = await mockHandler({
    toAuth: () => ({
      userId: profile.id,
      sessionStatus: "active",
      sessionClaims: { iss: "https://clerk.tngo.tv", azp: "https://tngo.tv" },
    }),
  });
  const response = await authenticated.handleCustomerAuthentication(
    new Request("https://tngo.tv/account", { headers: { cookie: "__session=fixture" } }),
    env,
    showContext,
  );
  assert.equal((await response.json()).user.accountUserId, "clerk:user_customer1");
});

test("RSC customer page requests receive the same verified identity and owner boundary", async () => {
  const handler = await mockHandler();
  for (const retired of ["/brand-access.rsc"]) {
    assert.equal(handler.isCustomerPath(retired), false, retired);
  }
  for (const root of [
    "sign-in",
    "sign-up",
    "account",
    "academy",
    "studio",
    "channel-studio",
    "course-studio",
    "channel-access",
  ]) {
    for (const suffix of [".rsc", "/section.rsc"]) {
      const path = "/" + root + suffix;
      assert.equal(handler.isCustomerPath(path), true, path);
      for (const [ownerId, expectedOwner] of [
        [undefined, false],
        ["user_other", false],
        [profile.id, true],
      ]) {
        const req = new Request("https://tngo.tv" + path + "?_rsc=fixture", {
          headers: {
            cookie: "__session=test",
            "oai-authenticated-user-email": "owner@example.com",
          },
        });
        const response = await handler.handleCustomerAuthentication(
          req,
          { ...env, TNGO_CLERK_OWNER_USER_ID: ownerId },
          showContext,
        );
        const result = await response.json();
        assert.equal(result.user.accountUserId, "clerk:user_customer1", path);
        assert.equal(result.user.email, "viewer@example.com", path);
        assert.equal(result.canUseOwnerMembership, expectedOwner, path);
        assert.equal(response.headers.get("cache-control"), "private, no-store", path);
        assert.equal(context.getCustomerContext(), undefined);
      }
    }
  }
});

test("RSC page guards retain verified users and redirect anonymous or invalid sessions without legacy fallback", async () => {
  let legacyReads = 0;
  class PageRedirect extends Error {}
  const page = await load("app/customer-auth.ts", {
    ...context,
    ...paths,
    getChatGPTUser: async () => {
      legacyReads++;
      return { accountUserId: "legacy_owner", email: "owner@example.com" };
    },
    redirect: (location) => {
      throw new PageRedirect(location);
    },
  });
  const authenticated = await mockHandler();
  const signedOut = await mockHandler({
    status: "signed-out",
    isAuthenticated: false,
    toAuth: () => ({ userId: null }),
  });
  for (const path of [
    "/account",
    "/academy/library",
    "/studio",
    "/channel-studio",
    "/course-studio",
    "/channel-access",
  ]) {
    async function guardedPage() {
      try {
        return Response.json(await page.requireCustomerUser(path));
      } catch (error) {
        if (!(error instanceof PageRedirect)) throw error;
        return new Response(null, { status: 307, headers: { location: error.message } });
      }
    }
    const verified = await authenticated.handleCustomerAuthentication(
      request(path + ".rsc", { cookie: "__session=test" }),
      env,
      guardedPage,
    );
    assert.equal(verified.status, 200, path);
    assert.equal((await verified.json()).accountUserId, "clerk:user_customer1", path);
    for (const headers of [
      { "oai-authenticated-user-email": "owner@example.com" },
      { cookie: "__session=invalid", "oai-authenticated-user-email": "owner@example.com" },
    ]) {
      const response = await signedOut.handleCustomerAuthentication(
        request(path + ".rsc", headers),
        env,
        guardedPage,
      );
      assert.equal(response.status, 307, path);
      assert.equal(response.headers.get("location"), paths.customerSignInPath(path), path);
      assert.equal(response.headers.get("cache-control"), "private, no-store", path);
    }
  }
  for (const suffix of ["?panel=workspace", ".rsc?panel=workspace&_rsc=flight"]) {
    const response = await signedOut.handleCustomerAuthentication(
      request("/studio/channel-access" + suffix),
      env,
      async () => {
        await assert.rejects(() => page.requireCustomerUser("/studio"), {
          message: paths.customerSignInPath("/studio/channel-access?panel=workspace"),
        });
        return new Response();
      },
    );
    assert.equal(response.status, 200);
  }
  assert.equal(legacyReads, 0);
});

test("RSC matching does not admit lookalike paths, provider endpoints or unapproved origins", async () => {
  const handler = await mockHandler();
  for (const path of [
    "/course-studio.rsc.json",
    "/course-studio.rsc/extra",
    "/course-studio-other.rsc",
    "/api/internal/owner-backup.rsc",
    "/api/webhooks/stripe-academy.rsc",
    "/api/v1/catalog/home.rsc",
  ]) {
    assert.equal(handler.isCustomerPath(path), false, path);
  }
  for (const origin of [
    "https://tngo.tv.evil.example",
    "https://evil.tngo.tv",
    "http://tngo.tv",
    "https://tngo.tv:444",
  ]) {
    const response = await handler.handleCustomerAuthentication(
      new Request(origin + "/course-studio.rsc"),
      env,
      async () => {
        throw new Error("unapproved origin reached page");
      },
    );
    assert.equal(response.status, 403, origin);
    assert.equal((await response.json()).error, "ACCOUNT_ORIGIN_FORBIDDEN", origin);
  }
});

test("workers.dev origins cannot obtain accounts with live or development keys", async () => {
  const handler = await mockHandler();
  const devKeys = {
    CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from("example.clerk.accounts.dev$").toString("base64")}`,
    CLERK_SECRET_KEY: "sk_test_fixtureonly",
    TNGO_CLERK_ENABLED: "true",
  };
  for (const origin of [
    "https://tngo-tv.zenas-capetown.workers.dev",
    "https://tngo-tv.evil.workers.dev",
  ]) {
    for (const [label, candidate] of [
      ["live keys", env],
      ["development keys", devKeys],
    ]) {
      const response = await handler.handleCustomerAuthentication(
        new Request(origin + "/account/billing"),
        candidate,
        async () => {
          throw new Error("workers.dev origin reached page: " + label);
        },
      );
      assert.equal(response.status, 403, origin + " " + label);
      assert.equal((await response.json()).error, "ACCOUNT_ORIGIN_FORBIDDEN", origin + " " + label);
    }
  }
  assert.equal(handler.TEST_SITE_ORIGINS, undefined);
});

test("removed shop and booking return paths fall back to the account page", () => {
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

test("merged Watch and Social return paths preserve both destinations and reject lookalikes", () => {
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

test("Clerk authenticates each request and caches a verified profile only within its user and session", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  let sessionId = "sess_a",
    userId = profile.id,
    checks = 0,
    lookups = 0,
    current = profile;
  const handler = await load("lib/server/clerk-customer.ts", {
    ...configuration,
    ...context,
    createClerkClient: () => ({
      authenticateRequest: async () => {
        checks++;
        return {
          isAuthenticated: true,
          headers: new Headers(),
          toAuth: () => ({
            userId,
            sessionId,
            sessionStatus: "active",
            sessionClaims: { iss: "https://clerk.tngo.tv", azp: "https://tngo.tv" },
          }),
        };
      },
      users: {
        getUser: async () => {
          lookups++;
          if (!current) throw Object.assign(new Error(), { status: 404 });
          return { ...current, id: userId };
        },
      },
    }),
  });
  const read = async () =>
    (
      await (
        await handler.handleCustomerAuthentication(
          request("/account", { cookie: "__session=fixture" }),
          env,
          showContext,
        )
      ).json()
    ).user;
  for (const disabled of [{ ...profile, banned: true }, { ...profile, locked: true }, null]) {
    current = profile;
    assert.equal((await read()).accountUserId, "clerk:" + userId);
    const before = lookups;
    current = disabled;
    t.mock.timers.tick(59999);
    assert.equal((await read()).accountUserId, "clerk:" + userId);
    assert.equal(lookups, before);
    t.mock.timers.tick(1);
    assert.equal(await read(), null);
    assert.equal(lookups, before + 1);
  }
  current = profile;
  await read();
  sessionId = "sess_b";
  await read();
  userId = "user_second";
  assert.equal((await read()).accountUserId, "clerk:user_second");
  assert.equal(lookups, 9);
  assert.equal(checks, 12);
});

test("recovery and capture handlers own bearer credentials across their route trees", async () => {
  let checks = 0;
  const boundary = await load("lib/server/clerk-customer.ts", {
    ...context,
    ...configuration,
    createClerkClient: () => ({
      authenticateRequest: async (req) => {
        checks++;
        if (req.headers.has("cookie")) assert.equal(req.headers.has("authorization"), false);
        else assert.equal(req.headers.get("authorization"), "Bearer fixture");
        return {
          isAuthenticated: false,
          status: "signed-out",
          headers: new Headers(),
          toAuth: () => null,
        };
      },
    }),
  });
  for (const root of ["/api/internal/media-recovery"]) {
    for (const suffix of ["", "/", "/jobs/123/complete"]) {
      for (const cookie of [false, true]) {
        const req = request(root + suffix, {
          authorization: "Bearer fixture",
          ...(cookie ? { cookie: "__session=fixture" } : {}),
        });
        const before = checks;
        const response = await boundary.handleCustomerAuthentication(req, env, async () => {
          assert.equal(req.headers.get("authorization"), "Bearer fixture");
          assert.equal(context.getCustomerContext().user, null);
          return new Response(null, { status: 204 });
        });
        assert.equal(response.status, 204);
        assert.equal(checks - before, Number(cookie));
      }
    }
    const before = checks;
    await boundary.handleCustomerAuthentication(
      request(root + "-other", { authorization: "Bearer fixture" }),
      env,
      showContext,
    );
    assert.equal(checks, before + 1);
  }
});

test("retired section hosts are not account origins; sessions belong to tngo.tv alone", async () => {
  const handler = await mockHandler();
  for (const name of ["academy", "creators", "brands", "studio"]) {
    const response = await handler.handleCustomerAuthentication(
      new Request("https://" + name + ".tngo.tv/api/account", {
        headers: { cookie: "__session=fixture" },
      }),
      env,
      showContext,
    );
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "ACCOUNT_ORIGIN_FORBIDDEN");
  }
});

test("Studio can refresh a missing session instead of sending an active browser back to sign-in", async () => {
  const handler = await mockHandler({
    status: "handshake",
    headers: new Headers({ location: "https://clerk.tngo.tv/v1/client/handshake" }),
  });
  for (const cookie of ["__client_uat=12345", "__client_uat_example=12345"]) {
    const response = await handler.handleCustomerAuthentication(
      new Request("https://tngo.tv/studio/channel-access", { headers: { cookie } }),
      env,
      showContext,
    );
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), "https://clerk.tngo.tv/v1/client/handshake");
  }
  const anon = await handler.handleCustomerAuthentication(
    request("/studio/channel-access", { cookie: "__client_uat=0" }),
    env,
    showContext,
  );
  assert.equal((await anon.json()).user, null);
  const signedOut = await mockHandler({
    status: "signed-out",
    isAuthenticated: false,
    toAuth: () => null,
  });
  for (const suffix of ["?__clerk_handshake_nonce=test", "?__clerk_handshake=test"]) {
    const res = await signedOut.handleCustomerAuthentication(
      request("/studio/channel-access" + suffix),
      env,
      showContext,
    );
    const ctx = await res.json();
    assert.equal(ctx.user, null);
    assert.equal(ctx.studioReturnTo, "/studio/channel-access");
    const verified = await (
      await mockHandler()
    ).handleCustomerAuthentication(request("/studio/channel-access" + suffix), env, showContext);
    assert.equal((await verified.json()).user.accountUserId, "clerk:user_customer1");
  }
});

test("Brand Studio compatibility session initialization is exact, including RSC", async () => {
  const { isCustomerPath } = await mockHandler();
  for (const path of ["/brand-studio", "/brand-studio/", "/brand-studio.rsc"])
    assert.equal(isCustomerPath(path), true, path);
  for (const path of ["/brand-studio/private", "/brand-studio-extra"])
    assert.equal(isCustomerPath(path), false, path);
});

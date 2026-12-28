import test from "node:test";
import assert from "node:assert/strict";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const origin = "https://tngo.tv",
  issuer = "https://customer-auth.tervory.com";
const b64 = (value) => Buffer.from(value).toString("base64url");
async function fixture(overrides = {}) {
  const mod = await loadD1Module("lib/server/trigger-web-auth.ts", {
    logError: () => {},
    ...overrides,
  });
  const objects = new Map(),
    calls = [];
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const jwk = {
    ...(await crypto.subtle.exportKey("jwk", keys.publicKey)),
    kid: "fixture",
    use: "sig",
    alg: "ES256",
  };
  const env = {
    TRIGGER_CUSTOMER_ISSUER: issuer,
    TRIGGER_CUSTOMER_CLIENT_ID: "web-client",
    TRIGGER_CUSTOMER_ORG_ID: "org",
    TRIGGER_SESSION_SECRET: "isolated-fixture-secret-only-".repeat(3),
    TNGO_VAULT_URL: "https://vault.fixture.invalid",
    TNGO_VAULT_INGEST_TOKEN: "fixture-only",
  };
  env.TRIGGER_AUTH_STATE = {
    getByName(name) {
      if (!objects.has(name)) {
        const values = new Map();
        let lock = Promise.resolve();
        const storage = {
          async get(k) {
            return values.get(k);
          },
          async put(k, v) {
            values.set(k, v);
          },
          async delete(k) {
            return values.delete(k);
          },
          async deleteAll() {
            values.clear();
          },
          async setAlarm(v) {
            this.alarm = v;
          },
          transaction(fn) {
            const next = lock.then(() => fn(storage));
            lock = next.catch(() => {});
            return next;
          },
        };
        objects.set(name, { ctx: { id: { toString: () => name }, storage }, values });
      }
      const obj = objects.get(name);
      return { fetch: (request) => new mod.TriggerAuthState(obj.ctx, env).fetch(request) };
    },
  };
  let nonce = "",
    claims = {},
    revocationFails = false,
    refresh = null,
    accessTtl = 3600,
    vaultStatus = 204;
  async function token(extra = {}) {
    const payload = {
      iss: issuer,
      sub: "opaque-member",
      aud: "web-client",
      azp: "web-client",
      org_id: "org",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...extra,
    };
    const input =
      b64(JSON.stringify({ alg: "ES256", kid: "fixture" })) + "." + b64(JSON.stringify(payload));
    return (
      input +
      "." +
      b64(
        await crypto.subtle.sign(
          { name: "ECDSA", hash: "SHA-256" },
          keys.privateKey,
          new TextEncoder().encode(input),
        ),
      )
    );
  }
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url) === issuer + "/.well-known/openid-configuration")
      return Response.json({
        issuer,
        authorization_endpoint: issuer + "/authorize",
        token_endpoint: issuer + "/token",
        revocation_endpoint: issuer + "/revoke",
        jwks_uri: issuer + "/jwks",
        code_challenge_methods_supported: ["S256"],
      });
    if (String(url) === issuer + "/jwks") return Response.json({ keys: [jwk] });
    if (String(url) === issuer + "/token" && options.body.get("grant_type") === "refresh_token")
      return await refresh(options.body);
    if (String(url) === issuer + "/token")
      return Response.json({
        token_type: "Bearer",
        id_token: await token({ nonce, ...claims }),
        access_token: await token({ exp: Math.floor(Date.now() / 1000) + accessTtl }),
        refresh_token: "fixture-refresh-token",
      });
    if (String(url) === issuer + "/revoke")
      return new Response(null, { status: revocationFails ? 503 : 200 });
    if (String(url).startsWith(env.TNGO_VAULT_URL))
      return new Response(null, { status: vaultStatus });
    throw Error("Unexpected external request " + url);
  };
  const request = (path, { method = "GET", body, cookie, site = origin } = {}) =>
    new Request(origin + path, {
      method,
      headers: {
        ...(method === "POST" ? { origin: site, "content-type": "application/json" } : {}),
        ...(cookie ? { cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  async function login(input = { mode: "sign-in", returnTo: "/account" }) {
    const response = await mod.handleTriggerAuth(
      request("/api/auth/login", { method: "POST", body: input }),
      env,
      fetchImpl,
    );
    const body = await response.json();
    if (response.ok) nonce = new URL(body.url).searchParams.get("nonce");
    return {
      response,
      body,
      cookie: response.headers.get("set-cookie")?.split(";")[0],
      url: body.url ? new URL(body.url) : null,
    };
  }
  const callback = (flow) =>
    mod.handleTriggerAuth(
      request(`/api/auth/callback?code=fixture-code&state=${flow.url.searchParams.get("state")}`, {
        cookie: flow.cookie,
      }),
      env,
      fetchImpl,
    );
  return {
    mod,
    env,
    calls,
    objects,
    request,
    login,
    callback,
    fetchImpl,
    token,
    setRefresh: (v) => (refresh = v),
    setAccessTtl: (v) => (accessTtl = v),
    setClaims: (v) => (claims = v),
    setRevocationFailure: (v) => (revocationFails = v),
    setVaultStatus: (v) => (vaultStatus = v),
  };
}
// Tank's encrypted signup payload at 734feade. Changing either document requires coordinated review.
const pins = {
  terms: {
    version: "review-20261224-v6",
    sha256: "653295d1d5fa77494e349663a79536334a69acafde3072883ac2fcf44e4b9102",
  },
  privacy: {
    version: "review-20261224-v6",
    sha256: "f6f4c7dd8cfc15c2336848e7234a1adf53f6f9e5db82b77a39eecde79f1e4c02",
  },
};
const contact = {
  policyAcceptance: pins,
  mode: "sign-up",
  returnTo: "/account",
  phoneNumber: "+12025550123",
  commsTermsAccepted: true,
  commsTermsVersion: "2026-12-20",
};
/** What the issuer returns once the member has typed and confirmed their details there. */
const details = { email: "member@fixture.invalid", email_verified: true, name: "Fixture Member" };
function sessionCookie(response) {
  return response.headers
    .getSetCookie()
    .find((s) => s.startsWith("__Host-tngo-session="))
    .split(";")[0];
}

test("OIDC login uses S256 and one-use state; callback creates only an opaque signed cookie", async () => {
  const f = await fixture(),
    flow = await f.login();
  assert.equal(flow.response.status, 200);
  assert.equal(flow.url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(flow.url.searchParams.get("redirect_uri"), origin + "/api/auth/callback");
  const response = await f.callback(flow);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/account");
  const cookie = sessionCookie(response);
  assert.match(response.headers.getSetCookie()[0], /HttpOnly; Secure; SameSite=Lax/);
  const body = JSON.parse(Buffer.from(cookie.split("=")[1].split(".")[0], "base64url"));
  assert.deepEqual(Object.keys(body).sort(), ["exp", "sub"]);
  assert.equal(body.sub, "trigger:opaque-member");
  const read = await f.mod.handleTriggerAuth(
    f.request("/api/auth/session", { cookie }),
    f.env,
    f.fetchImpl,
  );
  assert.deepEqual(Object.keys(await read.json()).sort(), ["expiresAt", "signedIn", "userId"]);
  // The same answer again is never used: it only starts a new sign-in.
  const exchanges = () => f.calls.filter((c) => c.url === issuer + "/token").length;
  const before = exchanges(),
    replay = await f.callback(flow);
  assert.ok(replay.headers.get("location").startsWith(issuer + "/authorize?"));
  assert.equal(exchanges(), before);
  assert.ok(
    f.calls.some(
      (c) =>
        c.url === issuer + "/token" &&
        c.options.body.get("code_verifier") &&
        c.options.redirect === "manual",
    ),
  );
});

test("member account API tokens remain server-only and cannot cross account or revoked-session boundaries", async () => {
  const f = await fixture();
  const response = await f.callback(await f.login());
  const cookie = sessionCookie(response);
  const request = f.request("/api/account/sessions", { cookie });
  const token = await f.mod.triggerAccountAccessToken(request, f.env, "trigger:opaque-member");
  assert.equal(typeof token, "string");
  assert.ok(token.length > 50);
  await assert.rejects(f.mod.triggerAccountAccessToken(request, f.env, "trigger:another-member"), {
    status: 401,
  });
  await assert.rejects(
    f.mod.triggerAccountAccessToken(
      f.request("/api/account/sessions"),
      f.env,
      "trigger:opaque-member",
    ),
    { status: 401 },
  );
  const status = await f.mod.handleTriggerAuth(
    f.request("/api/auth/session", { cookie }),
    f.env,
    f.fetchImpl,
  );
  assert.ok(!(await status.text()).includes(token));
  await f.mod.revokeTriggerWebSession(request, f.env, f.fetchImpl);
  await assert.rejects(f.mod.triggerAccountAccessToken(request, f.env, "trigger:opaque-member"), {
    status: 401,
  });
});
test("sign-up requires explicit consent and valid international phone before issuer access", async () => {
  for (const patch of [
    { commsTermsAccepted: false },
    { commsTermsAccepted: undefined },
    { phoneNumber: "0202555" },
    { commsTermsVersion: "old" },
  ]) {
    const f = await fixture();
    const flow = await f.login({ ...contact, ...patch });
    assert.equal(flow.response.status, 400);
    assert.equal(f.calls.length, 0);
  }
});
test("pending consent and provider tokens are encrypted server-side; vault handoff is verified-subject scoped", async () => {
  const f = await fixture(),
    flow = await f.login(contact);
  f.setClaims(details);
  assert.match(flow.url.searchParams.get("scope"), /(^| )profile email( |$)/);
  const dump = JSON.stringify([...f.objects.values()].map((o) => [...o.values.values()]));
  assert.doesNotMatch(dump, /member@fixture|12025550123|Fixture Member/);
  assert.doesNotMatch(flow.body.url, /member|phone|fixture\.invalid|12025550123/i);
  const response = await f.callback(flow);
  assert.equal(response.status, 303);
  const call = f.calls.find((c) => c.url.includes("/v1/tngo-vault/contacts"));
  const vaulted = JSON.parse(call.options.body);
  assert.equal(vaulted.accountUserId, "trigger:opaque-member");
  assert.equal(vaulted.email, details.email);
  assert.equal(vaulted.displayName, details.name);
  assert.equal(vaulted.phoneNumber, contact.phoneNumber);
  assert.deepEqual(vaulted.policyAcceptance, pins);
  assert.equal(vaulted.termsVersion, contact.commsTermsVersion);
  assert.doesNotMatch(JSON.stringify(response.headers.getSetCookie()), /policyAcceptance|sha256/);
  const dump2 = JSON.stringify([...f.objects.values()].map((o) => [...o.values.values()]));
  assert.doesNotMatch(dump2, /fixture-refresh-token|opaque-member|member@fixture|Fixture Member/);
  assert.equal(
    (
      await f.mod.readTriggerWebSession(
        f.request("/account", { cookie: sessionCookie(response) }),
        f.env,
      )
    ).sub,
    "trigger:opaque-member",
  );
});
test("W21: a published date without owner approval cannot authorize signup", async () => {
  for (const missing of ["terms", "privacy"]) {
    const documents = Object.entries(pins).map(([documentKey, pin]) => ({
      documentKey,
      sha256: pin.sha256,
      publishedAt: "2026-12-24T00:00:00Z",
      ...(documentKey === missing
        ? {}
        : { approval: { kind: "owner", by: "Test owner", date: "2026-12-24" } }),
    }));
    const f = await fixture({
      manifest: { releases: [{ version: pins.terms.version, documents }] },
    });
    const flow = await f.login(contact);
    assert.equal(flow.response.status, 503);
    assert.equal(flow.cookie, undefined);
    assert.equal(f.calls.length, 0);
  }
});

test("W21: missing, stale, swapped or expanded signup evidence stops before discovery", async () => {
  const f = await fixture();
  for (const policyAcceptance of [
    undefined,
    null,
    { terms: pins.terms },
    { ...pins, terms: pins.privacy },
    { ...pins, privacy: { ...pins.privacy, version: "old" } },
    { ...pins, terms: { ...pins.terms, sha256: "0".repeat(64) } },
    { ...pins, email: "extra@fixture.invalid" },
    { ...pins, privacy: { ...pins.privacy, marketing: true } },
  ]) {
    const flow = await f.login({ ...contact, policyAcceptance });
    assert.equal(flow.response.status, 409);
    assert.equal(flow.body.error, "POLICY_VERSION_CHANGED");
    assert.equal(flow.cookie, undefined);
  }
  assert.equal(f.calls.length, 0);
});

test("W21: a changed policy during sign-up or a legacy flow cannot write or mint a session", async () => {
  for (const legacy of [false, true]) {
    let starting = true;
    const f = await fixture({
      verifyPinnedSignUpPolicies: (value) => starting || (legacy && value !== undefined),
    });
    const flow = await f.login(legacy ? { ...contact, policyAcceptance: undefined } : contact);
    starting = false;
    f.setClaims(details);
    const before = f.calls.length;
    const response = await f.callback(flow);
    assert.equal(response.status, 409);
    assert.equal(response.headers.has("set-cookie"), false);
    assert.equal(f.calls.length, before);
  }
});

test("W21: ambiguous success or vault refusal never retries without the policy pair", async () => {
  for (const status of [200, 202, 400, 409]) {
    const f = await fixture();
    f.setVaultStatus(status);
    f.setClaims(details);
    const response = await f.callback(await f.login(contact));
    assert.ok(response.status >= 400);
    assert.equal(response.headers.has("set-cookie"), false);
    const uploads = f.calls.filter((c) => c.url.startsWith(f.env.TNGO_VAULT_URL));
    assert.equal(uploads.length, 1);
    assert.deepEqual(JSON.parse(uploads[0].options.body).policyAcceptance, pins);
  }
});

test("failed vault acknowledgement never mints a session", async () => {
  const f = await fixture();
  f.setVaultStatus(503);
  f.setClaims(details);
  const response = await f.callback(await f.login(contact));
  assert.equal(response.status, 503);
  assert.equal(response.headers.has("set-cookie"), false);
});
test("a sign-up without a confirmed email address stores no contact and mints no session", async () => {
  for (const claims of [
    {},
    { ...details, email_verified: undefined },
    { ...details, email_verified: false },
    { email_verified: true },
  ]) {
    const f = await fixture();
    f.setClaims(claims);
    const response = await f.callback(await f.login(contact));
    assert.ok(response.status >= 400, JSON.stringify(claims));
    assert.equal(response.headers.has("set-cookie"), false);
    assert.equal(
      f.calls.some((c) => c.url.startsWith(f.env.TNGO_VAULT_URL)),
      false,
    );
  }
});
test("an ordinary sign-in asks the issuer for no name or email address", async () => {
  const f = await fixture();
  assert.doesNotMatch((await f.login()).url.searchParams.get("scope"), /email|profile/);
});
test("state mismatch cannot consume another login transaction", async () => {
  const f = await fixture(),
    flow = await f.login();
  const response = await f.mod.handleTriggerAuth(
    f.request("/api/auth/callback?code=x&state=wrong", { cookie: flow.cookie }),
    f.env,
    f.fetchImpl,
  );
  assert.equal(response.status, 400);
  assert.equal((await f.callback(flow)).status, 303);
});
test("nonce, organization and authorized party are mandatory callback bindings", async () => {
  for (const claims of [
    { nonce: "wrong" },
    { org_id: "other" },
    { azp: "other" },
    { aud: ["web-client", "other"], azp: undefined },
    { iss: "https://other.invalid" },
    { nbf: String(Math.floor(Date.now() / 1000)) },
  ]) {
    const f = await fixture();
    f.setClaims(claims);
    assert.equal((await f.callback(await f.login())).status, 401);
  }
});
test("login/logout refuse cross-origin mutation and login refuses open redirects", async () => {
  const f = await fixture();
  assert.equal(
    (
      await f.mod.handleTriggerAuth(
        f.request("/api/auth/login", {
          method: "POST",
          site: "https://other.invalid",
          body: { mode: "sign-in" },
        }),
        f.env,
        f.fetchImpl,
      )
    ).status,
    403,
  );
  const response = await f.callback(
    await f.login({ mode: "sign-in", returnTo: "//other.invalid" }),
  );
  assert.equal(response.headers.get("location"), "/account");
});
test("logout revokes access and refresh tokens; failed revocation denies local access and can retry", async () => {
  const f = await fixture(),
    response = await f.callback(await f.login()),
    cookie = sessionCookie(response);
  f.setRevocationFailure(true);
  const logout = () =>
    f.mod.handleTriggerAuth(
      f.request("/api/auth/logout", { method: "POST", cookie }),
      f.env,
      f.fetchImpl,
    );
  assert.equal((await logout()).status, 503);
  assert.equal(await f.mod.readTriggerWebSession(f.request("/account", { cookie }), f.env), null);
  f.setRevocationFailure(false);
  const done = await logout();
  assert.equal(done.status, 200);
  assert.match(done.headers.get("set-cookie"), /Max-Age=0/);
  assert.deepEqual(
    f.calls
      .filter((c) => c.url.endsWith("/revoke"))
      .slice(-2)
      .map((c) => c.options.body.get("token_type_hint")),
    ["refresh_token", "access_token"],
  );
});
test("a new member goes to the create-account page, a returning member to sign-in, with no contact in the address", async () => {
  const f = await fixture();
  assert.equal((await f.login(contact)).url.searchParams.get("prompt"), "create");
  assert.equal((await f.login()).url.searchParams.get("prompt"), "login");
});
test("an emailed link opened in another browser starts that browser's own sign-in, once", async () => {
  const f = await fixture(),
    first = await f.login();
  const answer = "/api/auth/callback?code=x&state=" + first.url.searchParams.get("state");
  const ask = (path, cookie) => {
    const request = f.request(path, { cookie });
    request.headers.set("accept", "text/html");
    return f.mod.handleTriggerAuth(request, f.env, f.fetchImpl);
  };
  const response = await ask(answer);
  assert.equal(response.status, 303);
  const next = new URL(response.headers.get("location"));
  assert.equal(next.origin + next.pathname, issuer + "/authorize");
  // No prompt: whoever just confirmed their address is not asked for their password again.
  assert.equal(next.searchParams.has("prompt"), false);
  assert.notEqual(next.searchParams.get("state"), first.url.searchParams.get("state"));
  assert.match(response.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);
  assert.ok(
    !f.calls.some((c) => c.url === issuer + "/token"),
    "the other browser's code is unused",
  );
  // A browser that keeps no cookies is sent to the sign-in page, not round in a circle.
  const again = await ask("/api/auth/callback?code=x&state=" + next.searchParams.get("state"));
  assert.equal(again.headers.get("location"), "/sign-in?retry=1");
  assert.equal((await f.callback(first)).headers.get("location"), "/account");
  // An outage stays an error, in words a person can read.
  f.env.TRIGGER_CUSTOMER_CLIENT_ID = "";
  const outage = await ask(answer);
  assert.equal(outage.status, 503);
  assert.match(outage.headers.get("content-type"), /^text\/html/);
  assert.match(await outage.text(), /couldn't finish signing you in/);
});
test("a member stays signed in after the 15-minute access token, with one renewal however many requests arrive", async () => {
  const f = await fixture();
  f.setAccessTtl(30);
  const response = await f.callback(await f.login());
  assert.match(response.headers.getSetCookie()[0], /Max-Age=(2592000|2591999);?/);
  const cookie = sessionCookie(response);
  let used = [];
  f.setRefresh(async (body) => {
    used.push(body.get("refresh_token"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    return Response.json({
      token_type: "Bearer",
      access_token: await f.token({ exp: Math.floor(Date.now() / 1000) + 900 }),
      refresh_token: "fixture-refresh-token-2",
    });
  });
  const read = () =>
    f.mod.readTriggerWebSession(f.request("/account", { cookie }), f.env, f.fetchImpl);
  const all = await Promise.all([read(), read(), read()]);
  assert.deepEqual(
    all.map((session) => session?.sub),
    Array(3).fill("trigger:opaque-member"),
  );
  assert.deepEqual(used, ["fixture-refresh-token"]);
  assert.ok(await read());
  assert.equal(used.length, 1);
});
test("a refused renewal ends the session; an unreachable issuer does not", async () => {
  const f = await fixture();
  f.setAccessTtl(30);
  const cookie = sessionCookie(await f.callback(await f.login()));
  const read = () =>
    f.mod.readTriggerWebSession(f.request("/account", { cookie }), f.env, f.fetchImpl);
  f.setRefresh(async () => new Response(null, { status: 503 }));
  assert.equal((await read())?.sub, "trigger:opaque-member");
  for (const object of f.objects.values()) object.values.delete("lease");
  f.setRefresh(async () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  assert.equal(await read(), null);
  f.setRefresh(() => assert.fail("An ended session is not renewed"));
  assert.equal(await read(), null);
});
test("a renewal that names another member or organization ends the session", async () => {
  for (const claims of [{ sub: "someone-else" }, { org_id: "other" }]) {
    const f = await fixture();
    f.setAccessTtl(30);
    const cookie = sessionCookie(await f.callback(await f.login()));
    f.setRefresh(async () => Response.json({ access_token: await f.token(claims) }));
    assert.equal(
      await f.mod.readTriggerWebSession(f.request("/account", { cookie }), f.env, f.fetchImpl),
      null,
    );
  }
});
test("missing binding and unconfirmed identity deletion never claim deletion", async () => {
  const f = await fixture();
  await assert.rejects(
    f.mod.deleteTriggerIdentity(f.env, "trigger:opaque-member"),
    /NOT_CONFIGURED/,
  );
  f.env.TRIGGER_ACCOUNT_ADMIN = { fetch: async () => new Response(null, { status: 404 }) };
  await assert.rejects(f.mod.deleteTriggerIdentity(f.env, "trigger:opaque-member"), /PENDING/);
  f.env.TRIGGER_ACCOUNT_ADMIN = { fetch: async () => Response.json({ deleted: true }) };
  await assert.rejects(f.mod.deleteTriggerIdentity(f.env, "trigger:opaque-member"), /UNCONFIRMED/);
  await assert.rejects(f.mod.deleteTriggerIdentity(f.env, "clerk:historical"), /UNMAPPED/);
});
test("Durable Object transaction is single-use across instances and expires without returning stored data", async () => {
  const f = await fixture(),
    flow = await f.login();
  const pair = await Promise.all([f.callback(flow), f.callback(flow)]);
  // Only one of the two may sign in. The other is refused, or, when it arrives after the first has
  // used up the flow, is sent to start its own sign-in.
  const signedIn = pair.filter((r) =>
    r.headers.get("set-cookie")?.includes("__Host-tngo-session="),
  );
  assert.equal(signedIn.length, 1);
  const other = pair.find((r) => r !== signedIn[0]);
  if (other.status !== 400) {
    assert.equal(other.status, 303);
    assert.ok(other.headers.get("location").startsWith(issuer + "/authorize"));
  }
  for (const o of f.objects.values())
    for (const [k, v] of o.values) o.values.set(k, { ...v, expiresAt: Date.now() - 1 });
  assert.equal(
    await f.mod.readTriggerWebSession(
      f.request("/account", { cookie: sessionCookie(signedIn[0]) }),
      f.env,
    ),
    null,
  );
});
test("tampered session fails without reading any user profile or exposing a token", async () => {
  const f = await fixture(),
    r = await f.callback(await f.login()),
    cookie = sessionCookie(r);
  assert.equal(
    await f.mod.readTriggerWebSession(f.request("/account", { cookie: cookie + "A" }), f.env),
    null,
  );
});

test("noncanonical status is anonymous without reading state; login and logout remain refused", async () => {
  const f = await fixture();
  const cookie = sessionCookie(await f.callback(await f.login()));
  const calls = f.calls.length;
  const env = {
    ...f.env,
    TRIGGER_AUTH_STATE: {
      getByName() {
        assert.fail("Unsupported host must not read private state");
      },
    },
  };
  for (const host of [
    "http://127.0.0.1:3000",
    "https://workers.example.invalid",
    "https://tngo.tv.attacker.invalid",
  ]) {
    const status = await f.mod.handleTriggerAuth(
      new Request(host + "/api/auth/session", { headers: { cookie } }),
      env,
      f.fetchImpl,
    );
    assert.equal(status.status, 200);
    assert.deepEqual(await status.json(), { signedIn: false, userId: null, expiresAt: null });
    assert.match(status.headers.get("cache-control"), /no-store/);
    assert.equal(status.headers.has("set-cookie"), false);
    for (const path of ["/api/auth/login", "/api/auth/logout"]) {
      const response = await f.mod.handleTriggerAuth(
        new Request(host + path, {
          method: "POST",
          headers: { origin: host, cookie, "content-type": "application/json" },
          body: JSON.stringify({ mode: "sign-in" }),
        }),
        env,
        f.fetchImpl,
      );
      assert.equal(response.status, 403);
    }
  }
  assert.equal(f.calls.length, calls);
});

test("W13: a delayed issuer refusal cannot delete a newer renewal", async (t) => {
  const f = await fixture();
  f.setAccessTtl(30);
  const cookie = sessionCookie(await f.callback(await f.login()));
  const read = () =>
    f.mod.readTriggerWebSession(f.request("/account", { cookie }), f.env, f.fetchImpl);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const first = Promise.withResolvers(),
    release = Promise.withResolvers();
  f.setRefresh(async () => {
    first.resolve();
    await release.promise;
    return new Response(null, { status: 400 });
  });
  const stale = read();
  await first.promise;
  now += 21000;
  f.setRefresh(async () =>
    Response.json({
      access_token: await f.token({ exp: Math.floor(now / 1000) + 900 }),
      refresh_token: "next-token",
    }),
  );
  assert.equal((await read())?.sub, "trigger:opaque-member");
  release.resolve();
  await stale;
  assert.equal((await read())?.sub, "trigger:opaque-member");
});
test("W13: delayed issuer failure cannot restore grace after logout", async () => {
  const f = await fixture();
  f.setAccessTtl(30);
  const cookie = sessionCookie(await f.callback(await f.login()));
  const first = Promise.withResolvers(),
    release = Promise.withResolvers();
  f.setRefresh(async () => {
    first.resolve();
    await release.promise;
    return new Response(null, { status: 503 });
  });
  const stale = f.mod.readTriggerWebSession(f.request("/account", { cookie }), f.env, f.fetchImpl);
  await first.promise;
  const done = await f.mod.handleTriggerAuth(
    f.request("/api/auth/logout", { method: "POST", cookie }),
    f.env,
    f.fetchImpl,
  );
  release.resolve();
  assert.ok(done.ok);
  assert.equal(await stale, null);
});

test("W13: an interrupted refresh body rechecks grace instead of ending the session", async () => {
  const f = await fixture();
  f.setAccessTtl(30);
  const cookie = sessionCookie(await f.callback(await f.login()));
  f.setRefresh(
    async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.error(new DOMException("Interrupted", "AbortError"));
          },
        }),
      ),
  );
  assert.equal(
    (await f.mod.readTriggerWebSession(f.request("/account", { cookie }), f.env, f.fetchImpl))?.sub,
    "trigger:opaque-member",
  );
});

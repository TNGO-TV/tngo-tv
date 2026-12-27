import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair } from "jose";
import { createTriggerSession } from "../src/trigger-session.ts";
import { triggerConfig, triggerScopes, TRIGGER_REDIRECT_URI } from "../src/trigger-config.ts";
import { authorizationCode, discover, verifyTokens } from "../src/trigger-oidc.ts";
import { createTransport } from "../src/transport.ts";
import { triggerFixture } from "./support/trigger-fixture.mjs";

test("unconfigured defaults keep public browsing, never initialize identity or storage", async () => {
  assert.equal(triggerConfig({}), null);
  assert.equal(triggerConfig({ clientId: "native-client" }), null);
  for (const issuer of [
    "http://customer.fixture.test",
    "https://executive.tervory.com",
    "https://customer.fixture.test/",
    "https://u:p@customer.fixture.test",
    "https://customer.fixture.test?x=1",
  ]) {
    assert.equal(triggerConfig({ issuer, clientId: "native-client", nativeReady: "true" }), null);
  }
  assert.deepEqual(triggerConfig({ clientId: "native-client", nativeReady: "true" }), {
    issuer: "https://customer-auth.tervory.com",
    clientId: "native-client",
  });
  const noCall = () => {
    throw Error("Unconfigured must not call integration");
  };
  const controller = createTriggerSession(null, {
    send: noCall,
    read: noCall,
    write: noCall,
    wipe: noCall,
    clearAccount: noCall,
    authorize: noCall,
  });
  await controller.initialize();
  assert.equal(await controller.getToken(), null);
  await assert.rejects(controller.signIn(), /unavailable/);
  assert.equal(controller.snapshot().isSignedIn, false);
  const api = createTransport("https://tngo.tv", controller.getToken, async (_url, init) => {
    assert.equal(init.headers.Authorization, undefined);
    return Response.json({ items: [] });
  });
  assert.deepEqual(await api.request("/api/v1/news", (v) => v, { auth: "optional" }), {
    items: [],
  });
  await assert.rejects(
    api.request("/api/account/delete", (v) => v, {
      auth: "required",
      body: { confirm: "DELETE" },
      idempotencyKey: "synthetic",
    }),
  );
});

test("consent false, missing, and non-boolean never launch signup or discovery", async () => {
  const f = await triggerFixture();
  for (const consent of [
    undefined,
    {},
    { commsTermsAccepted: false },
    { commsTermsAccepted: "true" },
  ])
    await assert.rejects(f.controller.signUp(consent));
  assert.equal(f.calls.length, 0);
  assert.equal(await f.controller.signUp({ commsTermsAccepted: true }), true);
});

test("only verified minimal access/opaque refresh/userId persist; identity email and phone never persist", async () => {
  const f = await triggerFixture();
  assert.equal(await f.controller.signIn(), true);
  assert.equal(f.controller.snapshot().userId, "trigger:synthetic-account-a");
  const stored = JSON.parse(f.saved());
  assert.equal(stored.idToken, undefined);
  assert.ok(!/never-persist|15551234567|email|phone/.test(f.saved()));
  const payload = JSON.parse(Buffer.from(stored.accessToken.split(".")[1], "base64url"));
  assert.equal(payload.email, undefined);
  assert.equal(payload.phone_number, undefined);
  assert.ok((await f.controller.getToken()) === stored.accessToken);
  for (const call of f.calls) {
    assert.equal(call.init.redirect, "error");
    assert.equal(call.init.credentials, "omit");
  }
});

test("strict callback state, issuer, exact redirect, single code and query-only response", () => {
  const good = `${TRIGGER_REDIRECT_URI}?state=expected&code=abc`;
  assert.equal(authorizationCode(good, "expected", "https://customer.fixture.test"), "abc");
  for (const url of [
    good.replace("expected", "other"),
    good.replace("tv.tngo.app", "tngo"),
    good.replace("/callback", "/callback/"),
    good + "&state=expected",
    good + "&code=def",
    good + "#code=def",
    good + "&iss=https://executive.tervory.com",
    good + "&error=access_denied",
    good.replace("?state", ":443?state"),
  ]) {
    assert.throws(() => authorizationCode(url, "expected", "https://customer.fixture.test"));
  }
});

test("mismatched discovery and untrusted endpoints fail before browser or token exchange", async () => {
  for (const discovery of [
    { issuer: "https://executive.tervory.com" },
    { issuer: "https://customer.fixture.test/" },
    { token_endpoint: "https://other.fixture.test/token" },
    { jwks_uri: "http://customer.fixture.test/jwks" },
    { code_challenge_methods_supported: ["plain"] },
    { revocation_endpoint: undefined },
    { token_endpoint_auth_methods_supported: ["client_secret_basic"] },
  ]) {
    const f = await triggerFixture({ discovery });
    await assert.rejects(f.controller.signIn());
    assert.equal(f.saved(), null);
    assert.equal(f.calls.filter((c) => c.path === "/token").length, 0);
  }
});

test("wrong issuer, audience, azp, nonce, subject, expiry, at_hash or PII claims cannot sign in", async () => {
  for (const faults of [
    { access: { iss: "https://executive.tervory.com" } },
    { access: { aud: "executive-client" } },
    { access: { azp: "wrong" } },
    { access: { aud: ["native-fixture-client", "other"], client_id: undefined } },
    { access: { client_id: "wrong" } },
    { access: { "urn:zitadel:iam:user:resourceowner:id": "999999999999999999" } },
    { access: { "urn:zitadel:iam:user:resourceowner:id": undefined } },
    { access: { exp: 1 } },
    { access: { iat: 9999999999 } },
    { identity: { nonce: "other" } },
    { identity: { sub: "different-account" } },
    { identity: { at_hash: "wrong" } },
    { noId: true },
    { access: { email: "synthetic@example.test" } },
    { access: { phone_number: "+15551234567" } },
    { access: { custom: { email: "synthetic@example.test" } } },
    { access: { sub: "synthetic@example.test" } },
    { access: { sub: "15551234567" } },
    { refresh: "synthetic@example.test" },
    { refresh: "eyJ.header.signature" },
  ]) {
    const f = await triggerFixture(faults);
    await assert.rejects(f.controller.signIn(), /could not be verified/);
    assert.equal(f.saved(), null);
    assert.equal(f.writes.length, 0);
  }
});

test("real JOSE signature verification rejects token signed by a different key", async () => {
  const f = await triggerFixture();
  const other = await generateKeyPair("ES256");
  const token = await f.jwt({}, other.privateKey);
  const discovery = await discover(f.config, f.deps.send);
  await assert.rejects(
    verifyTokens(f.config, discovery, { accessToken: token, tokenType: "Bearer" }, f.deps.send, {}),
  );
});

test("sign-in asks for TNGO's organization, which tngo.tv requires in every token", () => {
  const input = { clientId: "native-client", nativeReady: "true" };
  const orgId = "123456789012345678901234567890";
  assert.deepEqual(triggerScopes(triggerConfig({ ...input, orgId })), [
    "openid",
    "offline_access",
    "urn:zitadel:iam:user:resourceowner",
    "urn:zitadel:iam:org:id:" + orgId,
  ]);
  assert.equal(triggerConfig({ ...input, orgId: "not an id" }), null);
});

test("a phone clock a few seconds behind the issuer can still sign in", async () => {
  const f = await triggerFixture();
  f.faults.access = { iat: Math.floor(f.deps.now() / 1000) + 5 };
  assert.equal(await f.controller.signIn(), true);
});

test("losing the connection never signs a member out or deletes their messages", async () => {
  for (const fault of ["offline", "issuerDown"]) {
    const f = await triggerFixture();
    await f.controller.signIn();
    const saved = f.saved();
    f.faults[fault] = true;
    f.tick(250);
    assert.equal(await f.controller.getToken(), JSON.parse(saved).accessToken, "still valid");
    f.tick(600);
    await assert.rejects(f.controller.getToken(), /temporarily unavailable/);
    assert.equal(f.controller.snapshot().isSignedIn, true);
    assert.equal(f.saved(), saved);
    // The app starts with no connection, then finds one.
    const restarted = createTriggerSession(f.config, f.deps);
    await restarted.initialize();
    assert.deepEqual(restarted.snapshot(), { isLoaded: true, isSignedIn: false, userId: null });
    assert.equal(await restarted.getToken(), null);
    assert.equal(f.saved(), saved);
    assert.deepEqual([f.cleared, f.revoked], [[], []]);
    f.faults[fault] = false;
    assert.ok(await restarted.getToken());
    assert.equal(restarted.snapshot().userId, "trigger:synthetic-account-a");
    // A refusal is different: the session really has ended.
    f.tick(600);
    f.faults.tokenError = true;
    await assert.rejects(restarted.getToken());
    assert.equal(f.saved(), null);
    assert.deepEqual(f.cleared, ["trigger:synthetic-account-a"]);
  }
});

test("signing out of a session that could not be verified yet still removes everything", async () => {
  const f = await triggerFixture();
  await f.controller.signIn();
  f.faults.offline = true;
  const restarted = createTriggerSession(f.config, f.deps);
  await restarted.initialize();
  f.faults.offline = false;
  await restarted.signOut();
  assert.equal(f.saved(), null);
  assert.deepEqual(f.cleared, ["trigger:synthetic-account-a"]);
  assert.equal(await restarted.getToken(), null);
});

test("refresh coalesces concurrent callers, rotates token, and re-verifies restoration", async () => {
  const f = await triggerFixture();
  await f.controller.signIn();
  const old = await f.controller.getToken();
  f.faults.refresh = "rotated-refresh-fixture-abcdefghijklmnopqrstuvwxyz";
  f.tick(250);
  const tokens = await Promise.all([
    f.controller.getToken(),
    f.controller.getToken(),
    f.controller.getToken(),
  ]);
  assert.ok(tokens[0] !== old);
  assert.equal(new Set(tokens).size, 1);
  assert.ok(JSON.parse(f.saved()).refreshToken === f.faults.refresh);
  assert.equal(f.calls.filter((c) => c.path === "/token").length, 2);
  const restored = createTriggerSession(f.config, f.deps);
  await restored.initialize();
  assert.equal(restored.snapshot().userId, "trigger:synthetic-account-a");
  assert.equal(f.calls.filter((c) => c.path === "/token").length, 3);
  assert.ok(
    new URLSearchParams(f.calls.filter((c) => c.path === "/token").at(-1).init.body).get(
      "refresh_token",
    ) === f.faults.refresh,
  );
  f.tick(250);
  f.faults.noRefresh = true;
  assert.ok(await restored.getToken());
  assert.ok(JSON.parse(f.saved()).refreshToken === f.faults.refresh);
});

test("refresh identity switch or issuer/client config change cannot restore another account", async () => {
  const f = await triggerFixture();
  await f.controller.signIn();
  f.tick(250);
  f.subject("synthetic-account-b");
  await assert.rejects(f.controller.getToken());
  assert.equal(f.controller.snapshot().isSignedIn, false);
  assert.equal(f.saved(), null);
  const second = await triggerFixture();
  await second.controller.signIn();
  const reads = second.calls.length;
  const other = createTriggerSession({ ...second.config, clientId: "changed-client" }, second.deps);
  await other.initialize();
  assert.equal(other.snapshot().isSignedIn, false);
  assert.equal(second.saved(), null);
  assert.equal(second.calls.length, reads);
});

test("sign-out revokes both credentials, clears account data and storage before account switch", async () => {
  const f = await triggerFixture();
  await f.controller.signIn();
  await assert.rejects(f.controller.signIn(), /Sign out before switching/);
  await f.controller.signOut();
  assert.equal(f.saved(), null);
  assert.equal(await f.controller.getToken(), null);
  assert.deepEqual(f.revoked.sort(), ["access_token", "refresh_token"]);
  assert.deepEqual(f.cleared, ["trigger:synthetic-account-a"]);
  f.subject("synthetic-account-b");
  await f.controller.signIn();
  assert.equal(f.controller.snapshot().userId, "trigger:synthetic-account-b");
});

test("revocation or E2EE failure still wipes tokens, visibly reports cleanup, and permits retry", async () => {
  for (const fault of ["revokeError", "clearError", "wipeError"]) {
    const f = await triggerFixture();
    await f.controller.signIn();
    f.faults[fault] = true;
    await assert.rejects(f.controller.signOut(), /cleanup incomplete/);
    assert.equal(await f.controller.getToken(), null);
    assert.equal(f.controller.snapshot().cleanupIncomplete, true);
    if (fault !== "wipeError") assert.equal(f.saved(), null);
    await assert.rejects(f.controller.signIn(), /Sign out/);
    f.faults[fault] = false;
    await f.controller.signOut();
    assert.equal(f.saved(), null);
    assert.equal(f.controller.snapshot().cleanupIncomplete, false);
  }
});

test("sign-out racing a refresh prevents late session resurrection and token persistence", async () => {
  const f = await triggerFixture();
  await f.controller.signIn();
  f.tick(250);
  let release, entered;
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  const ready = new Promise((resolve) => {
    entered = resolve;
  });
  f.faults.beforeToken = async () => {
    entered();
    await wait;
  };
  const refresh = f.controller.getToken();
  await ready;
  const leaving = f.controller.signOut();
  release();
  await assert.rejects(refresh);
  await leaving;
  assert.equal(f.saved(), null);
  assert.equal(f.controller.snapshot().isSignedIn, false);
});

test("storage write rejection cannot establish a session and revokes issued tokens", async () => {
  const f = await triggerFixture({ writeError: true });
  await assert.rejects(f.controller.signIn());
  assert.equal(f.controller.snapshot().isSignedIn, false);
  assert.equal(f.saved(), null);
  assert.equal(f.revoked.length, 2);
});

test("RS256 customer tokens interoperate through JOSE; refresh ID tokens retain nonce binding", async () => {
  const f = await triggerFixture({ alg: "RS256" });
  await f.controller.signIn();
  f.tick(250);
  f.faults.identity = { nonce: "wrong-refresh-nonce" };
  await assert.rejects(f.controller.getToken());
  assert.equal(f.saved(), null);
  const g = await triggerFixture();
  await g.controller.signIn();
  g.tick(250);
  g.faults.noId = true;
  assert.ok(await g.controller.getToken()); // OIDC refresh need not return an ID token.
});

test("opaque long numeric customer identifiers remain usable without accepting phone subjects", async () => {
  const f = await triggerFixture();
  f.config.clientId = "123456789012345678";
  f.subject("1234567890123456789");
  await f.controller.signIn();
  assert.equal(f.controller.snapshot().isSignedIn, true);
});

test("failed wipe of an unreadable saved session blocks new sign-in until cleanup succeeds", async () => {
  const f = await triggerFixture({ wipeError: true });
  f.save("invalid-session");
  await f.controller.initialize();
  assert.equal(f.controller.snapshot().cleanupIncomplete, true);
  await assert.rejects(f.controller.signIn(), /Sign out/);
  assert.equal(f.calls.length, 0);
  f.faults.wipeError = false;
  await f.controller.signOut();
  assert.equal(await f.controller.signIn(), true);
});

test("sign-out while startup storage is pending cancels a queued sign-in", async () => {
  const f = await triggerFixture();
  let release, entered;
  const waiting = new Promise((resolve) => {
    release = resolve;
  });
  const ready = new Promise((resolve) => {
    entered = resolve;
  });
  const controller = createTriggerSession(f.config, {
    ...f.deps,
    read: async () => {
      entered();
      await waiting;
      return null;
    },
  });
  const signingIn = controller.signIn();
  await ready;
  const signingOut = controller.signOut();
  release();
  await assert.rejects(signingIn);
  await signingOut;
  assert.equal(controller.snapshot().isSignedIn, false);
  assert.equal(f.calls.length, 0);
  assert.equal(f.writes.length, 0);
});

test("documented numeric application@project client IDs work, while contact addresses stay rejected", async () => {
  const clientId = "123456789012345678@synthetic-project";
  assert.ok(triggerConfig({ clientId, nativeReady: "true" }));
  for (const value of ["person@example.test", "123456789012345678@example.test"])
    assert.equal(triggerConfig({ clientId: value, nativeReady: "true" }), null);
  const f = await triggerFixture();
  f.config.clientId = clientId;
  await f.controller.signIn();
  assert.equal(f.controller.snapshot().isSignedIn, true);
  const g = await triggerFixture({ access: { jti: clientId } });
  g.config.clientId = clientId;
  await assert.rejects(g.controller.signIn());
  assert.equal(g.saved(), null);
});

test("03/M01 & 03/M02: failed sign-out persists nonsecret logout decision, exposes offline forget, and cold refresh refusal cleans prior account", async () => {
  const { createTriggerSession } = await import("../src/trigger-session.ts");
  const config = {
    issuer: "https://customer-auth.tervory.com",
    clientId: "404840740061972995",
    orgId: "466967818264006861032333092885",
  };
  const savedSession = JSON.stringify({
    issuer: config.issuer,
    clientId: config.clientId,
    userId: "trigger:member_a",
    nonce: "nonce_value_1234567890",
    accessToken: "a".repeat(48),
    refreshToken: "r".repeat(48),
    expiresAt: Date.now() + 60_000,
  });

  let stored = savedSession;
  let logoutPending = false;
  let clearedAccounts = [];
  let wipeShouldFail = true;
  const makeDeps = (sendImpl) => ({
    send: sendImpl,
    read: async () => stored,
    write: async (v) => {
      stored = v;
    },
    wipe: async () => {
      if (wipeShouldFail) throw new Error("keystore busy");
      stored = null;
    },
    clearAccount: async (id) => {
      clearedAccounts.push(id);
    },
    readLogoutDecision: async () => logoutPending,
    writeLogoutDecision: async (v) => {
      logoutPending = v;
    },
    authorize: async () => null,
  });

  const controller1 = createTriggerSession(
    config,
    makeDeps(async () => new Response(null, { status: 503 })),
  );
  assert.equal(typeof controller1.forgetDeviceOffline, "function");

  await controller1.initialize().catch(() => {});
  await assert.rejects(() => controller1.signOut(), /cleanup incomplete/i);
  assert.equal(controller1.snapshot().isSignedIn, false);
  assert.equal(logoutPending, true, "nonsecret logout decision must be persisted");

  let refreshCalled = false;
  const controller2 = createTriggerSession(
    config,
    makeDeps(async (url) => {
      if (String(url).includes("/token")) refreshCalled = true;
      return new Response(null, { status: 503 });
    }),
  );
  await controller2.initialize();
  assert.equal(controller2.snapshot().isSignedIn, false);
  assert.equal(
    refreshCalled,
    false,
    "restart after pending logout must fail closed without refreshing",
  );

  wipeShouldFail = false;
  await controller2.forgetDeviceOffline();
  assert.equal(stored, null);
  assert.equal(logoutPending, false);
  assert.equal(controller2.snapshot().cleanupIncomplete, false);

  stored = savedSession;
  logoutPending = false;
  clearedAccounts = [];
  const controller3 = createTriggerSession(
    config,
    makeDeps(async (url) => {
      if (String(url).includes("openid-configuration")) {
        return Response.json({
          issuer: config.issuer,
          authorization_endpoint: `${config.issuer}/oauth/authorize`,
          token_endpoint: `${config.issuer}/oauth/token`,
          jwks_uri: `${config.issuer}/oauth/jwks`,
          revocation_endpoint: `${config.issuer}/oauth/revoke`,
        });
      }
      if (String(url).includes("jwks")) return Response.json({ keys: [] });
      return new Response(JSON.stringify({ error: "invalid_grant" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }),
  );
  await controller3.initialize();
  assert.equal(controller3.snapshot().isSignedIn, false);
  assert.ok(
    clearedAccounts.includes("trigger:member_a"),
    "definitive cold refresh refusal must clear prior validated account data",
  );
});

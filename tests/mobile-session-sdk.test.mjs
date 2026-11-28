import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync, sign } from "node:crypto";
import { verifyToken } from "@clerk/backend";
import { load } from "./helpers/studios-fixture.mjs";

// Ephemeral local signing keys; no provider request or real credential is used.
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwtKey = publicKey.export({ type: "spki", format: "pem" });
const otherKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const settings = {
  CLERK_PUBLISHABLE_KEY: `pk_live_${Buffer.from("clerk.tngo.tv$").toString("base64")}`,
  CLERK_SECRET_KEY: "sk_live_localfixtureonly",
  TNGO_CLERK_ENABLED: "true",
};
function token(overrides = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const data = `${encode({ alg: "RS256", typ: "JWT", kid: "local-fixture" })}.${encode({
    sub: "user_nativefixture",
    iss: "https://clerk.tngo.tv",
    sid: "sess_fixture",
    iat: now,
    nbf: now - 1,
    exp: now + 120,
    v: 2,
    sts: "active",
    ...overrides,
  })}`;
  return `${data}.${sign("RSA-SHA256", Buffer.from(data), key).toString("base64url")}`;
}
async function fixture(env = settings) {
  let calls = 0;
  const configuration = await load("lib/server/clerk-configuration.ts");
  const session = await load("lib/server/mobile-session.ts", {
    ...configuration,
    env,
    verifyToken: (value, options) => {
      calls++;
      assert.deepEqual(
        options,
        { secretKey: env.CLERK_SECRET_KEY },
        "application verifier options remain unchanged",
      );
      return verifyToken(value, { ...options, jwtKey });
    },
  });
  const route = await load("app/api/mobile/v1/session/route.ts", session);
  return {
    calls: () => calls,
    get: (value) =>
      route.GET(
        new Request("https://tngo.tv/api/mobile/v1/session", {
          headers: value === null ? {} : { authorization: `Bearer ${value}` },
        }),
      ),
  };
}

test("mobile session consumes the installed Clerk SDK payload and returns only its boolean result", async () => {
  const value = token();
  const payload = await verifyToken(value, { jwtKey });
  assert.equal(payload.sub, "user_nativefixture");
  assert.equal(Object.hasOwn(payload, "data"), false);
  const f = await fixture();
  const response = await f.get(value);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { signedIn: true });
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(f.calls(), 1);
});

test("real Clerk verification rejects invalid signature, expiry, future activation and malformed JWTs", async () => {
  const f = await fixture();
  const now = Math.floor(Date.now() / 1000);
  for (const value of [
    token({}, otherKey),
    token({ exp: now - 600 }),
    token({ nbf: now + 600 }),
    "not-a-token",
  ]) {
    assert.deepEqual(await (await f.get(value)).json(), { signedIn: false });
  }
  assert.equal(f.calls(), 4);
});

test("mobile session retains its user subject validation after successful SDK signature verification", async () => {
  const f = await fixture();
  for (const sub of ["organization_fixture", "user_bad-subject", ""]) {
    assert.deepEqual(await (await f.get(token({ sub }))).json(), { signedIn: false });
  }
});

test("absent sessions and disabled, mismatched or development key modes never invoke verification", async () => {
  const absent = await fixture();
  assert.deepEqual(await (await absent.get(null)).json(), { signedIn: false });
  assert.equal(absent.calls(), 0);
  for (const env of [
    {},
    { ...settings, TNGO_CLERK_ENABLED: "false" },
    { ...settings, CLERK_SECRET_KEY: "sk_test_localfixtureonly" },
    {
      ...settings,
      CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from("fixture.clerk.accounts.dev$").toString("base64")}`,
      CLERK_SECRET_KEY: "sk_test_localfixtureonly",
    },
  ]) {
    const f = await fixture(env);
    assert.deepEqual(await (await f.get(token())).json(), { signedIn: false });
    assert.equal(f.calls(), 0);
  }
});

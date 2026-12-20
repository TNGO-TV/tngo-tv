import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync, sign } from "node:crypto";
import { triggerConfiguration, verifyTriggerJwt } from "../lib/server/trigger-customer.ts";
import { load } from "./helpers/studios-fixture.mjs";

// Ephemeral local signing keys; no provider request or real credential is used.
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwks = [
  { ...publicKey.export({ format: "jwk" }), kid: "local-fixture", use: "sig", alg: "RS256" },
];
const otherKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const settings = {
  TRIGGER_CUSTOMER_ISSUER: "https://customer-auth.tervory.com",
  TRIGGER_CUSTOMER_MOBILE_CLIENT_ID: "tngo-native",
  TRIGGER_CUSTOMER_ORG_ID: "org-tngo",
};
function token(overrides = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const data = `${encode({ alg: "RS256", typ: "JWT", kid: "local-fixture" })}.${encode({
    sub: "user_nativefixture",
    iss: settings.TRIGGER_CUSTOMER_ISSUER,
    aud: "tngo-native",
    azp: "tngo-native",
    org_id: "org-tngo",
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
  const session = await load("lib/server/mobile-session.ts", {
    triggerConfiguration,
    env,
    verifyTriggerJwt: (value, config) => {
      calls++;
      return verifyTriggerJwt(value, config, { jwks });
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

test("mobile session consumes a verified Trigger JWT and returns only its boolean result", async () => {
  const value = token();
  const payload = await verifyTriggerJwt(value, triggerConfiguration(settings), { jwks });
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

test("Trigger verification rejects invalid signature, expiry, future activation and malformed JWTs", async () => {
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

test("mobile session rejects malformed opaque subjects after signature verification", async () => {
  const f = await fixture();
  for (const sub of ["bad subject", "../subject", ""]) {
    assert.deepEqual(await (await f.get(token({ sub }))).json(), { signedIn: false });
  }
});

test("absent sessions and disabled, mismatched or development key modes never invoke verification", async () => {
  const absent = await fixture();
  assert.deepEqual(await (await absent.get(null)).json(), { signedIn: false });
  assert.equal(absent.calls(), 0);
  for (const env of [
    {},
    { ...settings, TRIGGER_CUSTOMER_ISSUER: "http://insecure.invalid" },
    { ...settings, TRIGGER_CUSTOMER_MOBILE_CLIENT_ID: "" },
  ]) {
    const f = await fixture(env);
    assert.deepEqual(await (await f.get(token())).json(), { signedIn: false });
    assert.equal(f.calls(), 0);
  }
});

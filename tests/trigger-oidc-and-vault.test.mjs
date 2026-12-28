import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as trigger from "../lib/server/trigger-customer.ts";
import * as vault from "../lib/server/executive-contact-vault.ts";

function toBase64Url(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signJwt(header, payload, privateKey, algorithm) {
  const headSeg = toBase64Url(JSON.stringify(header));
  const paySeg = toBase64Url(JSON.stringify(payload));
  const data = new TextEncoder().encode(`${headSeg}.${paySeg}`);
  const sig = await crypto.subtle.sign(algorithm, privateKey, data);
  return `${headSeg}.${paySeg}.${toBase64Url(sig)}`;
}

test("Trigger OIDC verifier validates RS256 and ES256 JWKS signatures, enforces iss/aud/azp/org/exp, and rejects alg:none or tampered tokens", async () => {
  trigger.clearTriggerJwksCache();
  const nowSec = Math.floor(Date.now() / 1000);
  const issuer = "https://customer-auth.tervory.com";
  const clientId = "tngo_web_client";
  const mobileClientId = "tngo_mobile_client";
  const orgId = "org_tngo_native";

  const rsa = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const rsaJwk = {
    ...(await crypto.subtle.exportKey("jwk", rsa.publicKey)),
    kid: "rsa-1",
    use: "sig",
    alg: "RS256",
  };

  const ec = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const ecJwk = {
    ...(await crypto.subtle.exportKey("jwk", ec.publicKey)),
    kid: "ec-1",
    use: "sig",
    alg: "ES256",
  };

  const config = trigger.triggerConfiguration({
    TRIGGER_CUSTOMER_ISSUER: issuer,
    TRIGGER_CUSTOMER_CLIENT_ID: clientId,
    TRIGGER_CUSTOMER_MOBILE_CLIENT_ID: mobileClientId,
    TRIGGER_CUSTOMER_ORG_ID: orgId,
    TRIGGER_OWNER_SUBJECTS: "sub_founder_001",
  });
  assert.ok(config);

  // Discovery + JWKS fetch stub
  const fetchStub = async (url) => {
    if (url === `${issuer}/.well-known/openid-configuration`) {
      return Response.json({ issuer, jwks_uri: `${issuer}/oauth/v2/keys` });
    }
    if (url === `${issuer}/oauth/v2/keys`) {
      return Response.json({ keys: [rsaJwk, ecJwk] });
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  // Valid RS256 token via OIDC Discovery + JWKS
  const validRs = await signJwt(
    { alg: "RS256", kid: "rsa-1", typ: "JWT" },
    {
      iss: issuer,
      sub: "sub_founder_001",
      aud: clientId,
      azp: clientId,
      exp: nowSec + 600,
      iat: nowSec - 10,
      org_id: orgId,
      given_name: "Jonathan",
      family_name: "Founder",
      email: "should-not-become-operational-identity@example.com",
    },
    rsa.privateKey,
    { name: "RSASSA-PKCS1-v1_5" },
  );
  const verifiedRs = await trigger.verifyTriggerJwt(validRs, config, { fetchImpl: fetchStub });
  assert.ok(verifiedRs);
  assert.equal(verifiedRs.user.accountUserId, "trigger:sub_founder_001");
  assert.equal(verifiedRs.user.provider, "trigger");
  assert.equal(verifiedRs.user.email, ""); // Operational identity never relies on email
  assert.equal(verifiedRs.user.displayName, "Jonathan Founder");
  assert.equal(verifiedRs.isOwner, true);

  // Valid ES256 mobile client token
  const validEs = await signJwt(
    { alg: "ES256", kid: "ec-1", typ: "JWT" },
    {
      iss: issuer,
      sub: "sub_member_42",
      aud: [mobileClientId],
      azp: mobileClientId,
      exp: nowSec + 600,
      "urn:zitadel:iam:user:resourceowner:id": orgId,
    },
    ec.privateKey,
    { name: "ECDSA", hash: "SHA-256" },
  );
  const verifiedEs = await trigger.verifyTriggerJwt(validEs, config, { jwks: [rsaJwk, ecJwk] });
  assert.ok(verifiedEs);
  assert.equal(verifiedEs.user.accountUserId, "trigger:sub_member_42");
  assert.equal(verifiedEs.isOwner, false);

  // Reject alg:none
  const noneTok = `${toBase64Url(JSON.stringify({ alg: "none" }))}.${toBase64Url(
    JSON.stringify({
      iss: issuer,
      sub: "sub_x",
      azp: clientId,
      aud: clientId,
      exp: nowSec + 600,
      org_id: orgId,
    }),
  )}.AAAA`;
  assert.equal(await trigger.verifyTriggerJwt(noneTok, config, { jwks: [rsaJwk] }), null);

  // Reject tampered payload
  const parts = validRs.split(".");
  const tampered = `${parts[0]}.${toBase64Url(
    JSON.stringify({
      iss: issuer,
      sub: "sub_evil",
      azp: clientId,
      aud: clientId,
      exp: nowSec + 600,
      org_id: orgId,
    }),
  )}.${parts[2]}`;
  assert.equal(await trigger.verifyTriggerJwt(tampered, config, { jwks: [rsaJwk] }), null);

  // Reject wrong issuer, wrong audience, wrong org, expired token
  for (const badClaims of [
    { iss: "https://evil.example", sub: "sub_1", aud: clientId, exp: nowSec + 600, org_id: orgId },
    { iss: issuer, sub: "sub_1", aud: "wrong_client", exp: nowSec + 600, org_id: orgId },
    {
      iss: issuer,
      sub: "sub_1",
      aud: clientId,
      azp: "wrong_azp",
      exp: nowSec + 600,
      org_id: orgId,
    },
    { iss: issuer, sub: "sub_1", aud: clientId, exp: nowSec + 600, org_id: "other_org" },
    { iss: issuer, sub: "sub_1", aud: clientId, exp: nowSec - 120, org_id: orgId },
    ...[
      { azp: undefined },
      { azp: mobileClientId },
      { banned: true },
      { locked: true },
      { email_verified: false },
      { session_status: "pending" },
    ].map((extra) => ({
      iss: issuer,
      sub: "sub_1",
      aud: clientId,
      exp: nowSec + 600,
      org_id: orgId,
      ...extra,
    })),
  ]) {
    const tok = await signJwt(
      { alg: "RS256", kid: "rsa-1" },
      { azp: clientId, ...badClaims },
      rsa.privateKey,
      {
        name: "RSASSA-PKCS1-v1_5",
      },
    );
    assert.equal(await trigger.verifyTriggerJwt(tok, config, { jwks: [rsaJwk] }), null);
  }

  // Reject HTTP issuer configuration
  assert.equal(
    trigger.triggerConfiguration({
      TRIGGER_CUSTOMER_ISSUER: "http://customer-auth.tervory.com",
      TRIGGER_CUSTOMER_CLIENT_ID: clientId,
    }),
    null,
  );
});

test("Offsite Executive Contact Vault client is strictly write-only + purge, enforces mandatory consent fail-closed, and never exposes read/list/export", async () => {
  // Export surface guard: TNGO app code must NEVER have read/list/search/export capability on the vault.
  const exportedNames = Object.keys(vault);
  for (const name of exportedNames) {
    assert.doesNotMatch(name, /read|get|list|search|export|dump/i);
  }

  let calls = [];
  const fetchStub = async (url, init) => {
    calls.push({
      url,
      method: init.method,
      headers: init.headers,
      body: init.body,
      redirect: init.redirect,
    });
    if (init.method === "DELETE") return new Response(null, { status: 204 });
    return Response.json({ ok: true }, { status: 200 });
  };
  const vaultEnv = {
    TNGO_VAULT_URL: "https://vault.tervory.com",
    TNGO_VAULT_INGEST_TOKEN: "synthetic-write-only-token",
  };

  // Refusing consent fails closed with zero outbound requests.
  await assert.rejects(
    vault.vaultExecutiveContact(
      vaultEnv,
      {
        accountUserId: "trigger:sub_123",
        email: "member@example.com",
        phoneNumber: "+1 555 234 5678",
        commsTermsAccepted: false,
        commsTermsVersion: "2026-12-20",
        source: "web",
      },
      fetchStub,
    ),
    (e) => e.code === "VAULT_CONSENT_REQUIRED" && e.status === 400,
  );
  assert.equal(calls.length, 0);

  // Invalid phone fails closed.
  await assert.rejects(
    vault.vaultExecutiveContact(
      vaultEnv,
      {
        accountUserId: "trigger:sub_123",
        email: "member@example.com",
        phoneNumber: "not-a-phone",
        commsTermsAccepted: true,
        commsTermsVersion: "2026-12-20",
        source: "web",
      },
      fetchStub,
    ),
    (e) => e.code === "VAULT_INVALID_PHONE" && e.status === 400,
  );
  assert.equal(calls.length, 0);

  // Insecure HTTP vault URL fails closed.
  await assert.rejects(
    vault.vaultExecutiveContact(
      { TNGO_VAULT_URL: "http://vault.tervory.com", TNGO_VAULT_INGEST_TOKEN: "tok" },
      {
        accountUserId: "trigger:sub_123",
        email: "member@example.com",
        phoneNumber: "+27 82 555 0199",
        commsTermsAccepted: true,
        commsTermsVersion: "2026-12-20",
        source: "mobile",
      },
      fetchStub,
    ),
    (e) => e.code === "VAULT_INSECURE_ENDPOINT" && e.status === 503,
  );

  // Valid consented sign-up vaults immediately over HTTPS with normalized E.164 phone and no redirects.
  const res = await vault.vaultExecutiveContact(
    vaultEnv,
    {
      accountUserId: "trigger:sub_123",
      email: "  Member@Example.COM ",
      phoneNumber: "+27 (82) 555-0199",
      displayName: "Range Member",
      commsTermsAccepted: true,
      commsTermsVersion: "2026-12-20",
      source: "mobile",
    },
    fetchStub,
  );
  assert.equal(res.vaulted, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://vault.tervory.com/v1/tngo-vault/contacts");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].redirect, "manual");
  const payload = JSON.parse(calls[0].body);
  assert.deepEqual(Object.keys(payload).sort(), [
    "accountUserId",
    "displayName",
    "email",
    "phoneNumber",
    "termsAccepted",
    "termsVersion",
  ]);
  assert.equal(payload.accountUserId, "trigger:sub_123");
  assert.equal(payload.displayName, "Range Member");
  assert.equal(payload.email, "member@example.com");
  assert.equal(payload.phoneNumber, "+27825550199");
  assert.equal(payload.termsAccepted, true);
  assert.equal(payload.termsVersion, "2026-12-20");

  // Omitted displayName normalizes to empty string (never null) for strict Tank validation.
  await vault.vaultExecutiveContact(
    vaultEnv,
    {
      accountUserId: "trigger:sub_124",
      email: "member2@example.com",
      phoneNumber: "+27 82 555 0198",
      commsTermsAccepted: true,
      commsTermsVersion: "2026-12-20",
      source: "web",
    },
    fetchStub,
  );
  assert.equal(JSON.parse(calls[1].body).displayName, "");

  // Account deletion permanently purges the vaulted record.
  const purged = await vault.purgeExecutiveContact(vaultEnv, "trigger:sub_123", fetchStub);
  assert.equal(purged.purged, true);
  assert.equal(calls[2].method, "DELETE");
  assert.equal(calls[2].url, "https://vault.tervory.com/v1/tngo-vault/contacts/trigger%3Asub_123");
  assert.equal(calls[2].redirect, "manual");
});

test("Zero-PII isolation guard: vault-contact route never touches D1 and exposes no GET handler", () => {
  const routeSource = readFileSync(
    new URL("../app/api/account/vault-contact/route.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(routeSource, /getD1|social_profiles|INSERT INTO|UPDATE /);
  assert.doesNotMatch(routeSource, /export\s+async\s+function\s+GET/);
  const e2eeMigration = readFileSync(
    new URL("../drizzle/0244_e2ee_zero_access_messaging.sql", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(e2eeMigration, /\b(email|phone|mobile_number)\b/i);
});

test("vault ingest and purge reject Location even when empty or attached to an otherwise successful status", async () => {
  const env = {
    TNGO_VAULT_URL: "https://vault.privacy.test",
    TNGO_VAULT_INGEST_TOKEN: "synthetic-write-only-vault",
  };
  const input = {
    accountUserId: "trigger:synthetic",
    email: "synthetic@privacy.invalid",
    phoneNumber: "+12025550123",
    commsTermsAccepted: true,
    commsTermsVersion: "2026-12-20",
    source: "web",
  };
  for (const operation of ["ingest", "purge"]) {
    for (const status of [200, 201, 204, 301, 307, 404]) {
      for (const location of ["", "/changed", "https://unapproved.privacy.test"]) {
        let calls = 0;
        const fetchStub = async (_url, init) => {
          calls++;
          assert.equal(init.redirect, "manual");
          const response = new Response(null, { status, headers: { location } });
          assert.equal(response.headers.has("location"), true);
          return response;
        };
        await assert.rejects(
          () =>
            operation === "ingest"
              ? vault.vaultExecutiveContact(env, input, fetchStub)
              : vault.purgeExecutiveContact(env, input.accountUserId, fetchStub),
          (error) => error.code === "VAULT_UNAVAILABLE" && error.status === 503,
        );
        assert.equal(calls, 1);
      }
    }
  }
});

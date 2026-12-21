import { createHash } from "node:crypto";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { createTriggerSession } from "../../src/trigger-session.ts";
import { TRIGGER_REDIRECT_URI } from "../../src/trigger-config.ts";

export async function triggerFixture(options = {}) {
  const config = {
    issuer: "https://customer.fixture.test",
    clientId: "native-fixture-client",
    orgId: "123456789012345678901234567890",
  };
  const organization = "urn:zitadel:iam:user:resourceowner";
  const { privateKey, publicKey } = await generateKeyPair(options.alg ?? "ES256");
  const jwk = {
    ...(await exportJWK(publicKey)),
    kid: "fixture-key",
    alg: options.alg ?? "ES256",
    use: "sig",
  };
  let clock = Date.now(),
    subject = "synthetic-account-a",
    nonce = "n".repeat(64),
    value = null;
  let challenge, authorizedState;
  const writes = [],
    cleared = [],
    revoked = [],
    calls = [];
  const faults = { ...options };
  const jwt = async (claims = {}, key = privateKey) =>
    new SignJWT({
      iss: config.issuer,
      aud: config.clientId,
      sub: subject,
      iat: Math.floor(clock / 1000),
      exp: Math.floor(clock / 1000) + 300,
      ...claims,
    })
      .setProtectedHeader({ alg: options.alg ?? "ES256", kid: "fixture-key" })
      .sign(key);
  const metadata = () => ({
    issuer: config.issuer,
    authorization_endpoint: config.issuer + "/authorize",
    token_endpoint: config.issuer + "/token",
    revocation_endpoint: config.issuer + "/revoke",
    jwks_uri: config.issuer + "/jwks",
    code_challenge_methods_supported: ["S256"],
    response_types_supported: ["code"],
    token_endpoint_auth_methods_supported: ["none"],
    ...faults.discovery,
  });
  const send = async (url, init = {}) => {
    const path = new URL(url).pathname;
    calls.push({ path, init });
    if (faults.offline) throw new TypeError("Network request failed");
    if (faults.issuerDown) return new Response(null, { status: 503 });
    if (path === "/.well-known/openid-configuration") return Response.json(metadata());
    if (path === "/jwks") return Response.json({ keys: [jwk] });
    if (path === "/token") {
      const body = new URLSearchParams(init.body);
      if (body.get("client_id") !== config.clientId) return Response.json({}, { status: 400 });
      if (
        body.get("grant_type") === "authorization_code" &&
        (body.get("redirect_uri") !== TRIGGER_REDIRECT_URI ||
          body.get("code") !== "fixture-code" ||
          (challenge &&
            createHash("sha256").update(body.get("code_verifier")).digest("base64url") !==
              challenge))
      )
        return Response.json({}, { status: 400 });
      await faults.beforeToken?.();
      if (faults.tokenError) return Response.json({}, { status: 400 });
      return Response.json({
        token_type: "Bearer",
        expires_in: 300,
        // ZITADEL's shape: no `azp` here, the project in the audience, and TNGO's organization.
        access_token: await jwt({
          aud: [config.clientId, "123456789012345678"],
          client_id: config.clientId,
          [organization + ":id"]: config.orgId,
          [organization + ":name"]: "Fixture organization",
          [organization + ":primary_domain"]: "customer.fixture.test",
          ...faults.access,
        }),
        refresh_token: faults.noRefresh
          ? undefined
          : (faults.refresh ?? "opaque-refresh-fixture-value-abcdefghijklmnopqrstuvwxyz"),
        ...(faults.noId
          ? {}
          : {
              id_token: await jwt({
                nonce,
                email: "never-persist@example.test",
                phone_number: "+15551234567",
                ...faults.identity,
              }),
            }),
      });
    }
    if (path === "/revoke") {
      revoked.push(new URLSearchParams(init.body).get("token_type_hint"));
      return new Response(null, { status: faults.revokeError ? 503 : 200 });
    }
    throw Error("Unexpected isolated endpoint");
  };
  const deps = {
    send,
    now: () => clock,
    read: async () => value,
    write: async (next) => {
      if (faults.writeError) throw Error("Synthetic storage error");
      writes.push(next);
      value = next;
    },
    wipe: async () => {
      if (faults.wipeError) throw Error("Synthetic wipe error");
      value = null;
    },
    clearAccount: async (id) => {
      cleared.push(id);
      if (faults.clearError) throw Error("Synthetic cleanup error");
    },
    authorize: async () => ({
      state: "fixture-state",
      nonce,
      codeVerifier: "v".repeat(64),
      url: `${TRIGGER_REDIRECT_URI}?state=fixture-state&code=fixture-code`,
      ...faults.authorization,
    }),
  };
  return {
    config,
    deps,
    faults,
    calls,
    cleared,
    revoked,
    writes,
    jwt,
    metadata,
    controller: createTriggerSession(config, deps),
    saved: () => value,
    save: (v) => {
      value = v;
    },
    tick: (seconds) => {
      clock += seconds * 1000;
    },
    subject: (next) => {
      subject = next;
    },
    browser: (url) => {
      const params = new URL(url).searchParams;
      nonce = params.get("nonce");
      challenge = params.get("code_challenge");
      authorizedState = params.get("state");
      return {
        type: "success",
        url: `${TRIGGER_REDIRECT_URI}?code=fixture-code&state=${authorizedState}`,
      };
    },
  };
}

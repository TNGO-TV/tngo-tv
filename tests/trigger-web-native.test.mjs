import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createWorker, scriptManifest, textBindings } from "./support/miniflare.mjs";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Actual auth entry point and Durable Object execute in workerd, with an isolated issuer.
// No customer identity, provider credential, live registration or production endpoint is used.
test("native workerd: OIDC callback persists an encrypted session through a new request and revokes it", async (t) => {
  const { outputFiles } = await build({
    stdin: {
      contents:
        'export {TriggerAuthState} from "./lib/server/trigger-web-auth"; import {handleTriggerAuth} from "./lib/server/trigger-web-auth"; export default {fetch(request,env){return handleTriggerAuth(request,env)}};',
      resolveDir: process.cwd(),
      sourcefile: "trigger-native.ts",
      loader: "ts",
    },
    bundle: true,
    write: false,
    platform: "browser",
    format: "esm",
    target: "es2022",
    external: ["node:*", "cloudflare:workers"],
  });
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const publicKey = {
    ...(await crypto.subtle.exportKey("jwk", keys.publicKey)),
    kid: "native",
    alg: "ES256",
    use: "sig",
  };
  const issuer = "https://customer-auth.fixture.invalid",
    origin = "https://tngo.tv";
  const b64 = (v) => Buffer.from(v).toString("base64url");
  let nonce = "";
  const revoked = [];
  async function jwt(extra = {}) {
    const value =
      b64(JSON.stringify({ alg: "ES256", kid: "native" })) +
      "." +
      b64(
        JSON.stringify({
          iss: issuer,
          sub: "native-member",
          aud: "native-client",
          azp: "native-client",
          org_id: "native-org",
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
          ...extra,
        }),
      );
    return (
      value +
      "." +
      b64(
        await crypto.subtle.sign(
          { name: "ECDSA", hash: "SHA-256" },
          keys.privateKey,
          new TextEncoder().encode(value),
        ),
      )
    );
  }
  const outbound = async (request) => {
    const path = new URL(request.url).pathname;
    if (path === "/.well-known/openid-configuration")
      return Response.json({
        issuer,
        authorization_endpoint: issuer + "/authorize",
        token_endpoint: issuer + "/token",
        revocation_endpoint: issuer + "/revoke",
        jwks_uri: issuer + "/jwks",
        code_challenge_methods_supported: ["S256"],
      });
    if (path === "/jwks") return Response.json({ keys: [publicKey] });
    if (path === "/token") {
      const body = new URLSearchParams(await request.text());
      assert.equal(body.get("grant_type"), "authorization_code");
      assert.match(body.get("code_verifier"), /^[A-Za-z0-9_-]{43}$/);
      return Response.json({
        id_token: await jwt({ nonce }),
        access_token: await jwt(),
        refresh_token: "native-fixture-refresh",
        token_type: "Bearer",
      });
    }
    if (path === "/revoke") {
      revoked.push(new URLSearchParams(await request.text()).get("token_type_hint"));
      return new Response(null, { status: 200 });
    }
    assert.fail("Unexpected external request: " + request.url);
  };
  const persistence = await mkdtemp(join(tmpdir(), "tngo-trigger-native-"));
  const deployedConfig = JSON.parse(await readFile("dist/server/wrangler.json", "utf8"));
  const runtime = createWorker(
    {
      manifest: scriptManifest(outputFiles[0].text),
      compatibilityDate: deployedConfig.compatibility_date,
      compatibilityFlags: deployedConfig.compatibility_flags,
      exports: { TriggerAuthState: { type: "durable-object", storage: "sqlite" } },
      env: {
        ...textBindings({
          TRIGGER_CUSTOMER_ISSUER: issuer,
          TRIGGER_CUSTOMER_CLIENT_ID: "native-client",
          TRIGGER_CUSTOMER_ORG_ID: "native-org",
          TRIGGER_SESSION_SECRET: "isolated-native-fixture-secret-".repeat(2),
        }),
        TRIGGER_AUTH_STATE: { type: "durable-object", worker: "", exportName: "TriggerAuthState" },
      },
    },
    {
      cf: false,
      resourcePersistencePath: persistence,
      dev: { outboundService: { type: "fetcher", handler: outbound } },
    },
  );
  t.after(async () => {
    await runtime.dispose();
    await rm(persistence, { recursive: true, force: true });
  });
  const start = await runtime.dispatchFetch(origin + "/api/auth/login", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ mode: "sign-in", returnTo: "/account" }),
  });
  assert.equal(start.status, 200, await start.clone().text());
  const target = new URL((await start.json()).url);
  nonce = target.searchParams.get("nonce");
  const flow = start.headers.get("set-cookie").split(";")[0];
  const callback = await runtime.dispatchFetch(
    origin + "/api/auth/callback?code=native-code&state=" + target.searchParams.get("state"),
    { headers: { cookie: flow }, redirect: "manual" },
  );
  assert.equal(callback.status, 303, await callback.clone().text());
  const cookie = callback.headers
    .getSetCookie()
    .find((v) => v.startsWith("__Host-tngo-session="))
    .split(";")[0];
  const session = await runtime.dispatchFetch(origin + "/api/auth/session", {
    headers: { cookie },
  });
  assert.equal((await session.json()).userId, "trigger:native-member");
  const logout = await runtime.dispatchFetch(origin + "/api/auth/logout", {
    method: "POST",
    headers: { origin, cookie },
  });
  assert.equal(logout.status, 200, await logout.clone().text());
  assert.deepEqual(revoked, ["refresh_token", "access_token"]);
  const after = await runtime.dispatchFetch(origin + "/api/auth/session", { headers: { cookie } });
  assert.equal((await after.json()).signedIn, false);
});

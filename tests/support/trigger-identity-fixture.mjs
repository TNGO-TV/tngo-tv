import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

/** An isolated OIDC issuer. It issues no real identities and accepts no live requests.
 * Application discovery, PKCE, token verification, session storage and callbacks remain real.
 */
export function isolatedTriggerIssuer(subjects = ["fixture_member"]) {
  const issuer = `https://trigger-${randomBytes(8).toString("hex")}.fixture.invalid`;
  const clientId = "isolated-web-client",
    orgId = "isolated-org";
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = randomBytes(12).toString("hex");
  const codes = new Map(),
    users = new Map(subjects.map((sub) => [sub, { enabled: true }]));
  const revoked = [],
    calls = [];
  const organizationScope = "urn:zitadel:iam:user:resourceowner";
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  // As ZITADEL does: the client is `azp` and `client_id` on an ID token but only `client_id` on an
  // access token, the audience also lists the project, and the organization needs its scope.
  function token(sub, { scope = organizationScope, ...claims } = {}) {
    const now = Math.floor(Date.now() / 1000);
    const account = users.get(sub);
    const data =
      encode({ alg: "RS256", typ: "JWT", kid }) +
      "." +
      encode({
        iss: issuer,
        sub,
        aud: [clientId, "isolated-project"],
        client_id: clientId,
        ...(scope.split(" ").includes(organizationScope)
          ? { [organizationScope + ":id"]: orgId, [organizationScope + ":name"]: "Isolated" }
          : {}),
        iat: now,
        nbf: now - 1,
        exp: now + 3600,
        ...(claims.nonce && scope.split(" ").includes("email")
          ? {
              email: account?.email ?? `${sub}@tngo.test`,
              email_verified: true,
              name: "Ada Fixture",
            }
          : {}),
        ...Object.fromEntries(
          ["banned", "locked", "email_verified"]
            .filter((key) => typeof account?.[key] === "boolean")
            .map((key) => [key, account[key]]),
        ),
        ...claims,
      });
    return data + "." + sign("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url");
  }
  function authorize(target, sub) {
    const url = new URL(target);
    assert.equal(url.origin, issuer);
    assert.equal(url.pathname, "/authorize");
    assert.equal(url.searchParams.get("client_id"), clientId);
    assert.equal(url.searchParams.get("response_type"), "code");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.match(url.searchParams.get("code_challenge"), /^[\w-]{43}$/);
    assert.match(url.searchParams.get("state"), /^[\w-]{43}$/);
    assert.match(url.searchParams.get("nonce"), /^[\w-]{43}$/);
    const callback = new URL(url.searchParams.get("redirect_uri"));
    assert(["https://tngo.tv", "https://shop.tngo.tv"].includes(callback.origin));
    assert.equal(callback.pathname, "/api/auth/callback");
    const code = randomBytes(24).toString("base64url");
    codes.set(code, {
      sub,
      challenge: url.searchParams.get("code_challenge"),
      nonce: url.searchParams.get("nonce"),
      scope: url.searchParams.get("scope"),
      redirect: callback.href,
    });
    callback.search = new URLSearchParams({
      code,
      state: url.searchParams.get("state"),
    }).toString();
    return callback.href;
  }
  async function fetchImpl(input, init) {
    const request =
      input instanceof Request && init === undefined
        ? input
        : input && typeof input === "object" && typeof input.url === "string" && init === undefined
          ? new Request(input.url, {
              method: input.method,
              headers: Object.fromEntries(input.headers),
              ...(["GET", "HEAD"].includes(input.method)
                ? {}
                : { body: await input.arrayBuffer() }),
            })
          : new Request(input, init);
    const url = new URL(request.url);
    assert.equal(url.origin, issuer, "No live provider or unrelated network allowed");
    calls.push({ path: url.pathname, method: request.method });
    if (url.pathname === "/.well-known/openid-configuration")
      return Response.json({
        issuer,
        authorization_endpoint: issuer + "/authorize",
        token_endpoint: issuer + "/token",
        revocation_endpoint: issuer + "/revoke",
        jwks_uri: issuer + "/jwks",
        code_challenge_methods_supported: ["S256"],
      });
    if (url.pathname === "/jwks")
      return Response.json({
        keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" }],
      });
    if (url.pathname === "/token" && request.method === "POST") {
      const body = new URLSearchParams(await request.text());
      const code = body.get("code"),
        flow = codes.get(code);
      codes.delete(code);
      const challenge = createHash("sha256")
        .update(body.get("code_verifier") ?? "")
        .digest("base64url");
      if (
        !flow ||
        !users.get(flow.sub)?.enabled ||
        body.get("grant_type") !== "authorization_code" ||
        body.get("client_id") !== clientId ||
        body.get("redirect_uri") !== flow.redirect ||
        challenge !== flow.challenge
      )
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      return Response.json({
        token_type: "Bearer",
        id_token: token(flow.sub, { scope: flow.scope, nonce: flow.nonce, azp: clientId }),
        access_token: token(flow.sub, { scope: flow.scope }),
        refresh_token: randomBytes(32).toString("base64url"),
      });
    }
    if (url.pathname === "/revoke" && request.method === "POST") {
      const body = new URLSearchParams(await request.text());
      assert.equal(body.get("client_id"), clientId);
      assert.ok(body.get("token"));
      revoked.push({ token: body.get("token"), hint: body.get("token_type_hint") });
      return new Response(null, { status: 200 });
    }
    return new Response(null, { status: 404 });
  }
  return {
    issuer,
    clientId,
    orgId,
    users,
    codes,
    calls,
    revoked,
    authorize,
    token,
    fetch: fetchImpl,
    bindings: {
      TRIGGER_CUSTOMER_ISSUER: issuer,
      TRIGGER_CUSTOMER_CLIENT_ID: clientId,
      TRIGGER_CUSTOMER_ORG_ID: orgId,
      TRIGGER_SESSION_SECRET: randomBytes(48).toString("base64url"),
    },
  };
}

/** Disposable storage adapter executing the actual encrypted Durable Object class.
 * Native workerd tests separately exercise its SQLite transaction/alarms implementation.
 */
export function isolatedTriggerState(AuthState, env) {
  const objects = new Map();
  return {
    objects,
    getByName(name) {
      if (!objects.has(name)) {
        const values = new Map();
        let tail = Promise.resolve();
        const storage = {
          get: async (key) => values.get(key),
          put: async (key, value) => {
            values.set(key, value);
          },
          delete: async (key) => values.delete(key),
          deleteAll: async () => {
            values.clear();
          },
          setAlarm: async () => {},
          transaction(fn) {
            const result = tail.then(() => fn(storage));
            tail = result.catch(() => {});
            return result;
          },
        };
        objects.set(name, { ctx: { id: { toString: () => name }, storage }, values });
      }
      const object = objects.get(name);
      return { fetch: (request) => new AuthState(object.ctx, env).fetch(request) };
    },
  };
}

export async function triggerFixtureLogin(
  dispatch,
  issuer,
  sub,
  input = { mode: "sign-in", returnTo: "/account" },
) {
  const origin = "https://tngo.tv";
  const start = await dispatch(
    new Request(origin + "/api/auth/login", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
  assert.equal(start.status, 200, await start.clone().text());
  const authorize = (await start.json()).url;
  const cookie = start.headers
    .getSetCookie()
    .find((value) => value.startsWith("__Host-tngo-auth-flow="))
    ?.split(";")[0];
  assert.ok(cookie);
  const response = await dispatch(
    new Request(issuer.authorize(authorize, sub), { headers: { cookie } }),
  );
  assert.equal(response.status, 303, await response.clone().text());
  const session = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("__Host-tngo-session="));
  assert.ok(session);
  assert.match(session, /HttpOnly/);
  assert.match(session, /Secure/);
  assert.match(session, /SameSite=Lax/);
  return { cookie: session.split(";")[0], response, authorize };
}

export async function isolatedTriggerBoundary({
  context,
  subjects = ["fixture_member"],
  db,
  owners = "",
} = {}) {
  const { loadD1Module: load } = await import("./academy-d1-fixture.mjs");
  context ??= await load("lib/server/customer-context.ts");
  const issuer = isolatedTriggerIssuer(subjects),
    env = { ...issuer.bindings, TRIGGER_OWNER_SUBJECTS: owners, ...(db ? { DB: db } : {}) };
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
  const dispatch = (request) => auth.handleTriggerAuth(request, env, issuer.fetch);
  const sessions = new Map();
  async function session(sub) {
    if (!sessions.has(sub)) sessions.set(sub, await triggerFixtureLogin(dispatch, issuer, sub));
    return sessions.get(sub);
  }
  return { context, issuer, env, auth, boundary, dispatch, session };
}

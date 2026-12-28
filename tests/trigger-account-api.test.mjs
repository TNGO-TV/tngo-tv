import test from "node:test";
import assert from "node:assert/strict";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const api = await loadD1Module("lib/server/trigger-account-api.ts");
const env = {
  TRIGGER_ACCOUNT_API_URL: "https://tank.fixture.invalid",
  TRIGGER_ACCOUNT_API_APP_KEY: "fixture-app-key",
};
const token = "isolated-member-token";
test("account API requires a trusted HTTPS origin and member bearer before any call", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return Response.json({});
  };
  for (const url of [
    undefined,
    "http://tank.fixture.invalid",
    "https://user:pass@tank.fixture.invalid",
    "https://tank.fixture.invalid/path",
    "https://tank.fixture.invalid/?redirect=x",
    "https://tank.fixture.invalid/#x",
  ]) {
    await assert.rejects(
      api.requestTriggerAccountApi(
        { ...env, TRIGGER_ACCOUNT_API_URL: url },
        token,
        "list-sessions",
        undefined,
        fetchImpl,
      ),
      { code: "TRIGGER_ACCOUNT_API_NOT_CONFIGURED" },
    );
  }
  for (const bearer of ["", "bad\r\nheader", "has space", "first,second", "x".repeat(16385)])
    await assert.rejects(
      api.requestTriggerAccountApi(env, bearer, "list-sessions", undefined, fetchImpl),
      { status: 401 },
    );
  for (const id of ["", "../other", "a/b", "a?b", "a%2Fb"])
    await assert.rejects(
      api.requestTriggerAccountApi(env, token, "revoke-session", id, fetchImpl),
      { status: 404 },
    );
  assert.equal(calls, 0);
});
test("account operations forward bearer only to fixed paths with manual redirects and no storage", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return Response.json({ ok: true });
  };
  for (const op of ["delete-account", "list-sessions", "revoke-session"])
    await api.requestTriggerAccountApi(env, token, op, "session_123", fetchImpl);
  assert.deepEqual(
    calls.map((x) => [x.url, x.init.method]),
    [
      ["https://tank.fixture.invalid/v1/trigger/accounts/me", "DELETE"],
      ["https://tank.fixture.invalid/v1/trigger/sessions", "GET"],
      ["https://tank.fixture.invalid/v1/trigger/sessions/session_123", "DELETE"],
    ],
  );
  assert.deepEqual(
    calls.map(({ init }) => new Headers(init.headers).get("X-Trigger-Session-Receipt")),
    ["subject", null, null],
  );
  for (const { init } of calls) {
    assert.equal(init.redirect, "manual");
    assert.equal(init.cache, "no-store");
    assert.equal(init.headers.authorization, `Bearer ${token}`);
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.headers["X-Trigger-App-Key"], "fixture-app-key");
    assert.equal(init.headers.origin, undefined);
    assert.equal(
      init.body,
      init.method === "DELETE" && calls.find((x) => x.init === init).url.endsWith("/accounts/me")
        ? '{"confirm":"DELETE"}'
        : undefined,
    );
  }
});
test("every redirect is refused without forwarding bearer or trusting an acknowledgement", async () => {
  for (const status of [300, 301, 302, 303, 304, 305, 307, 308]) {
    let calls = 0;
    await assert.rejects(
      api.requestTriggerAccountApi(env, token, "delete-account", undefined, async () => {
        calls++;
        return new Response(null, {
          status,
          headers: { location: "https://other.fixture.invalid" },
        });
      }),
      { code: "TRIGGER_ACCOUNT_REDIRECT_REFUSED" },
    );
    assert.equal(calls, 1);
  }
});
test("upstream errors, malformed and oversized responses never become success", async () => {
  for (const status of [400, 401, 403, 404, 429, 500])
    await assert.rejects(
      api.requestTriggerAccountApi(
        env,
        token,
        "list-sessions",
        undefined,
        async () => new Response("private provider detail", { status }),
      ),
      {
        code: "TRIGGER_ACCOUNT_REQUEST_REFUSED",
        status: [400, 401, 403, 404].includes(status) ? status : 503,
      },
    );
  for (const response of [
    new Response("<html>"),
    new Response("{", { headers: { "content-type": "application/json" } }),
    Response.json({ data: "x".repeat(66000) }),
  ])
    await assert.rejects(
      api.requestTriggerAccountApi(env, token, "list-sessions", undefined, async () => response),
      { code: "TRIGGER_ACCOUNT_RESPONSE_INVALID" },
    );
  await assert.rejects(
    api.requestTriggerAccountApi(env, token, "list-sessions", undefined, async () => {
      throw new Error(token);
    }),
    { code: "TRIGGER_ACCOUNT_API_UNAVAILABLE" },
  );
  await assert.rejects(
    api.requestTriggerAccountApi(
      env,
      token,
      "revoke-session",
      "session_1",
      async () => new Response(null, { status: 204 }),
    ),
    { code: "TRIGGER_ACCOUNT_RESPONSE_INVALID" },
  );
});

test("both config fields and single header values are required", async () => {
  for (const key of [undefined, "short", "x".repeat(257), "first,second", "bad\r\nvalue"]) {
    let calls = 0;
    await assert.rejects(
      api.requestTriggerAccountApi(
        { ...env, TRIGGER_ACCOUNT_API_APP_KEY: key },
        token,
        "list-sessions",
        undefined,
        async () => {
          calls++;
          return Response.json({});
        },
      ),
      { code: "TRIGGER_ACCOUNT_API_NOT_CONFIGURED" },
    );
    assert.equal(calls, 0);
  }
});
test("Location on any status is refused and all documented errors are safely classified", async () => {
  for (const status of [200, 400, 401, 403, 404, 502, 503])
    await assert.rejects(
      api.requestTriggerAccountApi(
        env,
        token,
        "list-sessions",
        undefined,
        async () =>
          new Response(null, { status, headers: { location: "https://other.fixture.invalid" } }),
      ),
      { code: "TRIGGER_ACCOUNT_REDIRECT_REFUSED" },
    );
  const errors = {
    400: ["TRIGGER_DELETE_NOT_CONFIRMED"],
    401: ["TRIGGER_APP_KEY_REQUIRED", "TRIGGER_APP_KEY_REFUSED", "TRIGGER_SIGNED_OUT"],
    403: ["TRIGGER_ORIGIN_REFUSED", "TRIGGER_ORGANISATION_REFUSED"],
    404: ["TRIGGER_SESSION_NOT_FOUND"],
    502: ["TRIGGER_ISSUER_UNAVAILABLE"],
    503: [
      "TRIGGER_ACCOUNTS_NOT_CONFIGURED",
      "TRIGGER_VAULT_UNAVAILABLE",
      "TRIGGER_ISSUER_UNAVAILABLE",
    ],
  };
  for (const [status, codes] of Object.entries(errors))
    for (const code of codes)
      await assert.rejects(
        api.requestTriggerAccountApi(env, token, "list-sessions", undefined, async () =>
          Response.json({ detail: { error: code, private: token } }, { status: Number(status) }),
        ),
        { code, status: Number(status) },
      );
});
test("deletion receipts must bind the authenticated subject and complete steps", () => {
  const good = {
    deleted: true,
    userId: "trigger:member",
    steps: { vault: "purged", identity: "deleted", sessions: "revoked" },
  };
  for (const vault of ["purged", "not_applicable"])
    for (const identity of ["deleted", "already_deleted"])
      for (const sessions of ["revoked", "already_absent"])
        assert.equal(
          api.verifiedTriggerDeletion(
            { ...good, steps: { vault, identity, sessions } },
            "trigger:member",
          ).steps.sessions,
          sessions,
        );
  for (const v of [
    null,
    {},
    { ...good, deleted: false },
    { ...good, userId: "trigger:other" },
    { ...good, steps: { vault: "purged", identity: "deleted" } },
    ...[
      null,
      true,
      false,
      "unknown",
      "already_revoked",
      "absent",
      "already_absent,revoked",
      "",
      {},
    ].map((sessions) => ({ ...good, steps: { ...good.steps, sessions } })),
    { ...good, steps: { ...good.steps, sessionError: "partial" } },
    { ...good, steps: { ...good.steps, sessions: ["revoked"] } },
    { ...good, steps: { ...good.steps, vault: "failed" } },
    { ...good, steps: { ...good.steps, identity: "failed" } },
  ])
    assert.throws(() => api.verifiedTriggerDeletion(v, "trigger:member"), {
      code: "TRIGGER_ACCOUNT_RESPONSE_INVALID",
    });
});
test("session receipts are bounded, projected and single-session revocations must match", () => {
  const session = {
    id: "one",
    createdAt: null,
    lastActiveAt: "2026-12-20T12:00:00Z",
    expiresAt: null,
    device: "Phone",
    current: true,
  };
  assert.deepEqual(
    api.verifiedTriggerSessions({
      sessions: [{ ...session, email: "never-return", ip: "never-return" }],
    }),
    [session],
  );
  const named = (device) =>
    api.verifiedTriggerSessions({ sessions: [{ ...session, device }] })[0].device;
  assert.equal(named("Chrome, 159.0.1, , , Blink, 159.0.1, , Windows, 10, "), "Chrome on Windows");
  assert.equal(
    named("Mobile Safari, 26.0, , mobile, Apple, iPhone, , WebKit, 605.1, , iOS, 26.0, "),
    "Safari on iPhone",
  );
  assert.equal(named("Safari, 26.0, , , WebKit, 605.1, , Mac OS, 10.15.7, "), "Safari on Mac");
  assert.equal(named(null), null);
  for (const value of [
    null,
    {},
    { sessions: new Array(101).fill(session) },
    { sessions: [session, session] },
    { sessions: [session, { ...session, id: "two" }] },
    ...[
      { id: "../" },
      { id: "x".repeat(65) },
      { current: 1 },
      { device: "x".repeat(121) },
      { device: "bad\nvalue" },
      { lastActiveAt: "yesterday" },
    ].map((v) => ({ sessions: [{ ...session, ...v }] })),
  ])
    assert.throws(() => api.verifiedTriggerSessions(value), {
      code: "TRIGGER_ACCOUNT_RESPONSE_INVALID",
    });
  assert.deepEqual(
    api.verifiedTriggerRevocation({ revoked: true, id: "one", email: "strip" }, "one"),
    { revoked: true, id: "one" },
  );
  for (const v of [null, { revoked: false, id: "one" }, { revoked: true, id: "other" }])
    assert.throws(() => api.verifiedTriggerRevocation(v, "one"), {
      code: "TRIGGER_ACCOUNT_RESPONSE_INVALID",
    });
});

import test from "node:test";
import assert from "node:assert/strict";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const api = await loadD1Module("lib/server/trigger-account-api.ts");
const env = { TRIGGER_ACCOUNT_API_URL: "https://tank.fixture.invalid" };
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
        { TRIGGER_ACCOUNT_API_URL: url },
        token,
        "list-sessions",
        undefined,
        fetchImpl,
      ),
      { code: "TRIGGER_ACCOUNT_API_NOT_CONFIGURED" },
    );
  }
  for (const bearer of ["", "bad\r\nheader", "has space", "x".repeat(16385)])
    await assert.rejects(
      api.requestTriggerAccountApi(env, bearer, "list-sessions", undefined, fetchImpl),
      { status: 401 },
    );
  for (const id of ["", "../other", "a/b", "a?b", "a%2Fb"])
    await assert.rejects(
      api.requestTriggerAccountApi(env, token, "revoke-session", id, fetchImpl),
      { status: 400 },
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
  for (const { init } of calls) {
    assert.equal(init.redirect, "manual");
    assert.equal(init.cache, "no-store");
    assert.equal(init.headers.authorization, `Bearer ${token}`);
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.body, undefined);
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
        status: [401, 403].includes(status) ? status : 503,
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
  assert.equal(
    await api.requestTriggerAccountApi(
      env,
      token,
      "revoke-session",
      "session_1",
      async () => new Response(null, { status: 204 }),
    ),
    null,
  );
});

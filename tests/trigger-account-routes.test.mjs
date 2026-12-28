import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
const env = {
  TRIGGER_ACCOUNT_API_URL: "https://tank.fixture.invalid",
  TRIGGER_ACCOUNT_API_APP_KEY: "fixture-app-key",
};
const accountUserId = "trigger:member";
const user = { accountUserId, email: "", provider: "trigger" };
const scopeModule = await loadD1Module("lib/domain/account-scope.ts");
const scope = await scopeModule.accountSubjectScope(accountUserId);
function request(path, method = "GET", body, headers = {}) {
  return new Request("https://tngo.tv" + path, {
    method,
    headers: {
      origin: "https://tngo.tv",
      "x-tngo-account-scope": scope,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
}
async function fixture(t) {
  const f = await d1Fixture(t);
  let current = user,
    settings = { ...env },
    reply = () =>
      Response.json({
        deleted: true,
        userId: accountUserId,
        steps: { vault: "purged", identity: "deleted", sessions: "revoked" },
      }),
    forgot = 0,
    vault = 0;
  const calls = [];
  const deps = {
    env: settings,
    getD1: () => f.db,
    getCustomerContext: () => ({ user: current }),
    triggerAccountAccessToken: async (_req, _env, id) => {
      assert.equal(id, current.accountUserId);
      return "fixture-bearer";
    },
    forgetTriggerWebSession: async () => {
      forgot++;
    },
    purgeExecutiveContact: async () => {
      vault++;
      return { purged: true };
    },
    logError: () => {},
    fetch: async (url, init) => {
      calls.push({ url, init });
      return reply(url, init);
    },
  };
  const deletion = await loadD1Module("app/api/account/delete/route.ts", deps);
  const sessions = await loadD1Module("lib/server/trigger-account-sessions.ts", deps);
  return {
    ...f,
    deletion,
    sessions,
    calls,
    settings,
    setUser: (v) => (current = v),
    setReply: (v) => (reply = v),
    forgot: () => forgot,
    vault: () => vault,
  };
}
test("typed deletion, auth, origin, switched account and partial config fail before any issuer call", async (t) => {
  const f = await fixture(t);
  for (const input of [
    {},
    { confirm: "delete" },
    { confirm: " DELETE" },
    { confirm: "DELETE", other: true },
    '{"confirm":"no","confirm":"DELETE"}',
  ])
    assert.equal(
      (await f.deletion.POST(request("/api/account/delete", "POST", input))).status,
      400,
    );
  f.setUser(null);
  assert.equal(
    (await f.deletion.POST(request("/api/account/delete", "POST", { confirm: "DELETE" }))).status,
    401,
  );
  f.setUser(user);
  assert.equal(
    (
      await f.deletion.POST(
        request(
          "/api/account/delete",
          "POST",
          { confirm: "DELETE" },
          { origin: "https://other.invalid" },
        ),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await f.deletion.POST(
        request(
          "/api/account/delete",
          "POST",
          { confirm: "DELETE" },
          { "x-tngo-account-scope": "wrong" },
        ),
      )
    ).status,
    409,
  );
  delete f.settings.TRIGGER_ACCOUNT_API_APP_KEY;
  assert.equal(
    (await f.deletion.POST(request("/api/account/delete", "POST", { confirm: "DELETE" }))).status,
    503,
  );
  assert.equal(f.calls.length, 0);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM account_deletions").get().n, 0);
});
test("documented Tank failure and malformed success never acknowledge deletion or disable the local account", async (t) => {
  const f = await fixture(t);
  for (const [status, body] of [
    [503, { detail: { error: "TRIGGER_VAULT_UNAVAILABLE" } }],
    [
      200,
      { deleted: true, userId: accountUserId, steps: { vault: "purged", identity: "deleted" } },
    ],
    [502, { detail: { error: "TRIGGER_ISSUER_UNAVAILABLE" } }],
    [502, { detail: { error: "TRIGGER_SESSION_INVENTORY_UNVERIFIED" } }],
    [
      200,
      {
        deleted: true,
        userId: accountUserId,
        steps: { vault: "purged", identity: "deleted", sessions: "already_revoked" },
      },
    ],
    [
      200,
      {
        deleted: true,
        userId: "trigger:other",
        steps: { vault: "purged", identity: "deleted", sessions: "revoked" },
      },
    ],
  ]) {
    f.setReply(() => Response.json(body, { status }));
    const r = await f.deletion.POST(request("/api/account/delete", "POST", { confirm: "DELETE" }));
    assert.equal(r.status, status === 200 ? 503 : status);
    const pending = f.raw
      .prepare(
        "SELECT account_user_id, clerk_deleted_at, purged_at, last_stage FROM account_deletions WHERE account_user_id=?",
      )
      .get(accountUserId);
    assert.equal(pending?.account_user_id, accountUserId);
    assert.equal(pending?.clerk_deleted_at, null);
    assert.equal(pending?.purged_at, null);
    assert.equal(pending?.last_stage, "intent_pending");
    assert.equal(
      f.raw.prepare("SELECT count(*) n FROM account_erasure_acknowledgements").get().n,
      0,
    );
  }
  assert.equal(f.forgot(), 0);
});
test("confirmed deletion records subject-bound receipts, retains the deadline and independently purges when required", async (t) => {
  const f = await fixture(t);
  let result = await f.deletion.POST(request("/api/account/delete", "POST", { confirm: "DELETE" }));
  assert.equal(result.status, 200);
  const first = await result.json();
  assert.equal(first.deleted, true);
  assert.match(result.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal(f.calls[0].init.body, '{"confirm":"DELETE"}');
  assert.equal(f.calls[0].init.headers.origin, undefined);
  const ack = f.raw
    .prepare(
      "SELECT account_user_id,vault_purged_at,issuer_deleted_at,sessions_revoked_at FROM account_erasure_acknowledgements",
    )
    .get();
  assert.equal(ack.account_user_id, accountUserId);
  for (const key of ["vault_purged_at", "issuer_deleted_at", "sessions_revoked_at"])
    assert.ok(ack[key]);
  f.setReply(() =>
    Response.json({
      deleted: true,
      userId: accountUserId,
      steps: { vault: "not_applicable", identity: "already_deleted", sessions: "already_absent" },
    }),
  );
  result = await f.deletion.POST(request("/api/account/delete", "POST", { confirm: "DELETE" }));
  assert.equal(result.status, 200);
  assert.equal((await result.json()).purgeAfter, first.purgeAfter);
  assert.equal(f.vault(), 1);
  assert.equal(f.forgot(), 2);
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM account_deletions WHERE account_user_id=?")
      .get("trigger:other").n,
    0,
  );
});
test("sessions require scoped same-origin identity, return projected data and revoke only the owned exact ID", async (t) => {
  const f = await fixture(t);
  const row = {
    id: "one",
    createdAt: null,
    lastActiveAt: null,
    expiresAt: null,
    device: "Phone",
    current: false,
  };
  f.setReply((_url, init) =>
    init.method === "GET"
      ? Response.json({ sessions: [{ ...row, ip: "not-public", email: "not-public" }] })
      : Response.json({ revoked: true, id: "one" }),
  );
  let r = await f.sessions.handleAccountSessions(request("/api/account/sessions"));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { scope, sessions: [row] });
  assert.match(r.headers.get("cache-control"), /no-store/);
  r = await f.sessions.handleAccountSessions(
    request("/api/account/sessions/other", "DELETE"),
    "other",
  );
  assert.equal(r.status, 404);
  assert.equal(f.calls.filter((x) => x.init.method === "DELETE").length, 0);
  r = await f.sessions.handleAccountSessions(request("/api/account/sessions/one", "DELETE"), "one");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { revoked: true, id: "one", current: false });
  assert.equal(f.forgot(), 0);
  f.setReply((_url, init) =>
    init.method === "GET"
      ? Response.json({ sessions: [{ ...row, current: true }] })
      : Response.json({ revoked: true, id: "one" }),
  );
  r = await f.sessions.handleAccountSessions(request("/api/account/sessions/one", "DELETE"), "one");
  assert.equal(r.status, 200);
  assert.equal(f.forgot(), 1);
  assert.match(r.headers.get("set-cookie"), /Max-Age=0/);
  const before = f.calls.length;
  assert.equal(
    (
      await f.sessions.handleAccountSessions(
        request("/api/account/sessions", "GET", undefined, { origin: "https://other.invalid" }),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await f.sessions.handleAccountSessions(
        request("/api/account/sessions", "GET", undefined, { "x-tngo-account-scope": "wrong" }),
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await f.sessions.handleAccountSessions(
        request("/api/account/sessions/bad", "DELETE"),
        "../bad",
      )
    ).status,
    404,
  );
  f.setUser(null);
  assert.equal(
    (await f.sessions.handleAccountSessions(request("/api/account/sessions"))).status,
    401,
  );
  assert.equal(f.calls.length, before);
});

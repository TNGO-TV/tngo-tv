import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

class Statement {
  constructor(raw, sql, args = []) {
    this.raw = raw;
    this.sql = sql;
    this.args = args;
  }
  bind(...args) {
    return new Statement(this.raw, this.sql, args);
  }
  async run() {
    return { meta: { changes: Number(this.raw.prepare(this.sql).run(...this.args).changes) } };
  }
  async first() {
    return this.raw.prepare(this.sql).get(...this.args) ?? null;
  }
  async all() {
    return { results: this.raw.prepare(this.sql).all(...this.args) };
  }
}
class D1 {
  constructor(raw) {
    this.raw = raw;
  }
  prepare(sql) {
    return new Statement(this.raw, sql);
  }
  async batch(statements) {
    this.raw.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const s of statements) results.push(await s.run());
      this.raw.exec("COMMIT");
      return results;
    } catch (error) {
      this.raw.exec("ROLLBACK");
      throw error;
    }
  }
}
async function load(relative, dependencies) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const sourceFile = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true);
  let body = "";
  for (const node of sourceFile.statements)
    if (!ts.isImportDeclaration(node)) body += node.getFullText(sourceFile);
  const key = `__recovery_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = transpileFixture(
    `const { ${Object.keys(dependencies).join(", ")} } = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const connectionId = "drive_connection_founding_library_v1";
const scope = "https://www.googleapis.com/auth/drive.readonly";
const cryptoHelpers = await load("lib/server/crypto.ts", {});
async function harness(t, options = {}) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((f) => /^\d+.*\.sql$/.test(f))
    .sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    if (file.startsWith("0000_"))
      raw.exec(
        "INSERT INTO organizations (id,slug,name,kind) VALUES ('org_tngo','tngo','TNGO','platform')",
      );
  }
  const db = new D1(raw);
  const env = {
    GOOGLE_DRIVE_OAUTH_CLIENT_ID: "fixture-client",
    GOOGLE_DRIVE_OAUTH_CLIENT_SECRET: "fixture-client-secret",
    TNGO_MEDIA_SOURCE_SIGNING_SECRET: "fixture-signing-secret-".repeat(3),
    TNGO_SOCIAL_TOKEN_KEK_V1: Buffer.alloc(32, 7).toString("base64url"),
    ...options.env,
  };
  const calls = [];
  const tokens = {
    access_token: "fixture-access",
    refresh_token: "fixture-refresh",
    expires_in: 3600,
    scope,
    token_type: "Bearer",
    ...options.tokens,
  };
  const provider = await load("lib/server/google-drive-transfer.ts", {
    env,
    ...cryptoHelpers,
    fetch: async (url, init) => {
      calls.push({ url, init });
      if (options.fetch) return options.fetch(url, init);
      if (url === "https://oauth2.googleapis.com/token") return Response.json(tokens);
      assert.equal(
        url,
        "https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)",
      );
      assert.equal(init.headers.authorization, "Bearer fixture-access");
      return Response.json({
        user: { displayName: "Fixture Owner", emailAddress: "owner@example.test" },
      });
    },
  });
  const secrets = await load("lib/server/drive-transfer-secret.ts", {
    env,
    getD1: () => db,
    ...cryptoHelpers,
    FOUNDING_DRIVE_CONNECTION_ID: connectionId,
  });
  const clock = { now: null };
  const deps = {
    Date: class extends Date {
      constructor(...args) {
        super(...(args.length ? args : [clock.now ?? Date.now()]));
      }
    },
    ...cryptoHelpers,
    ...provider,
    ...secrets,
    FOUNDING_DRIVE_CONNECTION_ID: connectionId,
    getD1: () => db,
    requestId: () => "fixture-request",
    apiError: (error, message, status) => Response.json({ error, message }, { status }),
    requireStudioOwner: async (request, options) => {
      assert.equal(options?.sameOrigin, request.method === "POST" ? true : undefined);
      if (
        request.headers.get("x-test-role") !== "owner" ||
        (options?.sameOrigin && request.headers.get("origin") !== "https://tngo.tv")
      )
        return { response: new Response(null, { status: 403 }) };
      return {
        actor: request.headers.get("x-test-actor") || "owner@example.test",
        organizationId: request.headers.get("x-test-org") || "org_tngo",
      };
    },
  };
  const start = await load("app/api/studio/drive-migration/oauth/start/route.ts", deps);
  const callback = await load("app/api/studio/drive-migration/oauth/callback/route.ts", deps);
  const headers = { "x-test-role": "owner", origin: "https://tngo.tv" };
  return {
    db,
    env,
    calls,
    secrets,
    provider,
    clock,
    start: (extra = {}) =>
      start.POST(
        new Request("https://tngo.tv/api/studio/drive-migration/oauth/start", {
          method: "POST",
          headers: { ...headers, ...extra },
        }),
      ),
    callback: (session, params = {}, extra = {}) =>
      callback.GET(
        new Request(
          "https://tngo.tv/api/studio/drive-migration/oauth/callback?" +
            new URLSearchParams({ code: "fixture-code", state: session.state, ...params }),
          { headers: { ...headers, cookie: session.cookie, ...extra } },
        ),
      ),
    state: () =>
      raw.prepare("SELECT * FROM drive_transfer_oauth_states ORDER BY created_at DESC").get(),
    connection: () =>
      raw.prepare("SELECT * FROM drive_transfer_connections WHERE id=?").get(connectionId),
    count: (table) => raw.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n,
  };
}
async function begin(h) {
  const response = await h.start();
  assert.equal(response.status, 200);
  const url = new URL((await response.json()).authorizationUrl);
  return {
    response,
    url,
    state: url.searchParams.get("state"),
    cookie: response.headers.get("set-cookie").split(";")[0],
  };
}
function result(response) {
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.match(response.headers.get("set-cookie"), /Max-Age=0/);
  const url = new URL(response.headers.get("location"));
  assert.equal(url.origin + url.pathname, "https://tngo.tv/studio/intake");
  return url.searchParams.get("drive");
}
test("Drive OAuth initiation requires owner/same-origin and configured credentials", async (t) => {
  const h = await harness(t);
  for (const headers of [{ "x-test-role": "viewer" }, { origin: "https://attacker.example" }])
    assert.equal((await h.start(headers)).status, 403);
  h.env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET = "";
  assert.equal((await h.start()).status, 503);
  h.env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET = "fixture";
  h.env.TNGO_SOCIAL_TOKEN_KEK_V1 = "";
  assert.equal((await h.start()).status, 503);
  assert.equal(h.count("drive_transfer_oauth_states"), 0);
  assert.equal(h.calls.length, 0);
});
test("Drive OAuth start stores only hashed state and requests read-only PKCE with a secure cookie", async (t) => {
  const h = await harness(t);
  const s = await begin(h);
  assert.equal(s.url.origin + s.url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(s.url.searchParams.get("scope"), scope);
  assert.equal(s.url.searchParams.get("include_granted_scopes"), "false");
  assert.equal(s.url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(
    s.url.searchParams.get("redirect_uri"),
    "https://tngo.tv/api/studio/drive-migration/oauth/callback",
  );
  const cookie = await h.provider.verifyGoogleDriveOauthCookie(s.cookie.split("=")[1]);
  assert.equal(
    s.url.searchParams.get("code_challenge"),
    Buffer.from(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cookie.verifier)),
    ).toString("base64url"),
  );
  assert.equal(h.state().state_sha256, await cryptoHelpers.sha256Hex(s.state));
  assert.equal(Date.parse(h.state().expires_at) - Date.parse(h.state().created_at), 600000);
  assert.match(
    s.response.headers.get("set-cookie"),
    /Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=600/,
  );
  assert.equal(s.response.headers.get("cache-control"), "private, no-store");
  assert.equal(h.connection().status, "authorization_pending");
  assert.equal(h.calls.length, 0);
  assert.doesNotMatch(
    JSON.stringify(h.db.raw.prepare("SELECT * FROM audit_events").all()),
    new RegExp(s.state + "|" + cookie.verifier),
  );
});
test("Drive callback rejects missing/malformed binding and wrong owner or organization without consuming state", async (t) => {
  const h = await harness(t);
  const s = await begin(h);
  assert.equal(result(await h.callback(s, {}, { "x-test-role": "viewer" })), "access_required");
  for (const [params, headers] of [
    [{ code: "" }, {}],
    [{ error: "access_denied" }, {}],
    [{ state: "" }, {}],
    [{ state: "x".repeat(257) }, {}],
    [{}, { cookie: "" }],
    [{}, { cookie: s.cookie + "x" }],
  ])
    assert.equal(result(await h.callback(s, params, headers)), "callback_invalid");
  for (const [params, headers] of [
    [{ state: "wrong" }, {}],
    [{}, { "x-test-actor": "other@example.test" }],
    [{}, { "x-test-org": "org_other" }],
  ])
    assert.equal(result(await h.callback(s, params, headers)), "state_expired");
  assert.equal(h.state().status, "pending");
  assert.equal(h.calls.length, 0);
});
test("Drive callback rejects expired and revoked state", async (t) => {
  const h = await harness(t);
  const s = await begin(h);
  h.clock.now = Date.now() + 601000;
  assert.equal(result(await h.callback(s)), "state_expired");
  h.clock.now = null;
  h.db.raw.exec("UPDATE drive_transfer_oauth_states SET status='revoked'");
  assert.equal(result(await h.callback(s)), "state_expired");
  assert.equal(h.calls.length, 0);
});
test("Drive callback connects with encrypted tokens and rejects replay", async (t) => {
  const h = await harness(t);
  const s = await begin(h);
  assert.equal(result(await h.callback(s)), "connected");
  assert.equal(h.state().status, "consumed");
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[0].init.body.get("code"), "fixture-code");
  const cookie = await h.provider.verifyGoogleDriveOauthCookie(s.cookie.split("=")[1]);
  assert.equal(h.calls[0].init.body.get("code_verifier"), cookie.verifier);
  const row = h.connection();
  assert.equal(row.status, "connected");
  assert.equal(
    (await h.secrets.readDriveTokenSecret(row.current_secret_ref)).refreshToken,
    "fixture-refresh",
  );
  assert.doesNotMatch(
    JSON.stringify(h.db.raw.prepare("SELECT * FROM drive_transfer_secret_versions").all()),
    /fixture-access|fixture-refresh/,
  );
  assert.equal(result(await h.callback(s)), "state_expired");
  assert.equal(h.calls.length, 2);
  assert.equal(h.count("drive_transfer_secret_versions"), 1);
  assert.equal(h.count("drive_transfer_runs"), 0);
});
test("simultaneous Drive callbacks exchange a state only once", async (t) => {
  const h = await harness(t);
  const s = await begin(h);
  const prepare = h.db.prepare.bind(h.db);
  let readers = 0;
  let release;
  const barrier = new Promise((resolve) => {
    release = resolve;
  });
  h.db.prepare = (sql) => {
    const statement = prepare(sql);
    if (sql.includes("SELECT id, initiated_by")) {
      const bind = statement.bind.bind(statement);
      statement.bind = (...args) => {
        const bound = bind(...args);
        const first = bound.first.bind(bound);
        bound.first = async () => {
          const row = await first();
          if (++readers === 2) release();
          await barrier;
          return row;
        };
        return bound;
      };
    }
    return statement;
  };
  const results = await Promise.all([h.callback(s), h.callback(s)]);
  assert.deepEqual(results.map(result).sort(), ["connected", "state_used"]);
  assert.equal(h.calls.length, 2);
  assert.equal(h.count("drive_transfer_secret_versions"), 1);
});
test("valid consent denial consumes state and cannot be replayed as success", async (t) => {
  const h = await harness(t);
  const s = await begin(h);
  assert.equal(result(await h.callback(s, { code: "", error: "access_denied" })), "not_connected");
  assert.equal(h.state().status, "consumed");
  assert.equal(h.connection().last_error_code, "DRIVE_OAUTH_DENIED");
  assert.equal(result(await h.callback(s)), "state_expired");
  assert.equal(h.calls.length, 0);
});
test("provider error callback consumes valid state and ignores untrusted error text", async (t) => {
  const h = await harness(t);
  const s = await begin(h);
  assert.equal(
    result(
      await h.callback(s, {
        code: "",
        error: "untrusted-provider-text",
        error_description: "fixture-private-detail",
      }),
    ),
    "not_connected",
  );
  assert.equal(h.state().status, "consumed");
  assert.equal(h.connection().last_error_code, "DRIVE_OAUTH_FAILED");
  assert.doesNotMatch(
    JSON.stringify(h.connection()),
    /untrusted-provider-text|fixture-private-detail/,
  );
  assert.equal(h.calls.length, 0);
});
test("forged denial cannot consume another state or change connection", async (t) => {
  const h = await harness(t);
  const s = await begin(h);
  const response = await h.callback(s, { code: "", error: "access_denied", state: "wrong" });
  assert.equal(result(response), "state_expired");
  assert.equal(h.state().status, "pending");
  assert.equal(h.connection().status, "authorization_pending");
  assert.equal(h.calls.length, 0);
});
test("token provider failure is sanitized and consumed state cannot retry", async (t) => {
  const h = await harness(t, {
    fetch: async () => Response.json({ error: "fixture-private-detail" }, { status: 400 }),
  });
  const s = await begin(h);
  assert.equal(result(await h.callback(s)), "not_connected");
  assert.equal(h.connection().last_error_code, "DRIVE_TOKEN_EXCHANGE_FAILED");
  assert.equal(result(await h.callback(s)), "state_expired");
  assert.equal(h.calls.length, 1);
  assert.equal(h.count("drive_transfer_secret_versions"), 0);
});
test("incomplete token grants cannot persist credentials", async (t) => {
  for (const tokens of [
    { refresh_token: "" },
    { scope: "https://www.googleapis.com/auth/drive.file" },
  ]) {
    const h = await harness(t, { tokens });
    const s = await begin(h);
    assert.equal(result(await h.callback(s)), "not_connected");
    assert.equal(h.count("drive_transfer_secret_versions"), 0);
    assert.equal(h.calls.length, 1);
  }
});
test("connection audit failure rolls back encrypted tokens and connection success", async (t) => {
  const h = await harness(t);
  const s = await begin(h);
  h.db.raw.exec(
    "CREATE TRIGGER reject_connected BEFORE INSERT ON audit_events WHEN NEW.action='drive_transfer.oauth_connected' BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  assert.equal(result(await h.callback(s)), "not_connected");
  assert.equal(h.connection().last_error_code, "DRIVE_OAUTH_FAILED");
  assert.equal(h.connection().current_secret_ref, null);
  assert.equal(h.count("drive_transfer_secret_versions"), 0);
  assert.equal(h.state().status, "consumed");
  assert.equal(
    h.db.raw
      .prepare("SELECT COUNT(*) n FROM audit_events WHERE action='drive_transfer.oauth_connected'")
      .get().n,
    0,
  );
});

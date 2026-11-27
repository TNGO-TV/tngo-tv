import assert from "node:assert/strict";
import { readdir, readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
import { Miniflare } from "miniflare";
import { getCustomerContext, isHttpLoopback, ownerIdentityAllowed, withCustomerContext } from "../lib/server/customer-context.ts";

test("ingress removes every identity header and preserves the request body", async () => {
  const { stripIdentityHeaders } = await load("worker/index.ts");
  const request = new Request("https://example.invalid", {method: "POST", body: "payload", headers: {
    "OAI-Authenticated-Custom": "untrusted", "oai-authenticated-user-id": "untrusted",
    "OAI-Authenticated-User-Email": "owner@example.invalid", "x-request-id": "keep",
  }});
  const clean = stripIdentityHeaders(request);
  assert.deepEqual([...clean.headers.keys()].filter(name => name.startsWith("oai-authenticated-")), []);
  assert.equal(clean.headers.get("x-request-id"), "keep");
  assert.equal(await clean.text(), "payload");
});

test("owner access requires a context or an explicit http loopback request", () => {
  assert.equal(ownerIdentityAllowed("owner@example.invalid"), false);
  for (const url of ["https://tngo.tv", "https://localhost", "http://localhost.example"]) {
    assert.equal(ownerIdentityAllowed("owner@example.invalid", "", new Request(url)), false);
  }
  assert.equal(ownerIdentityAllowed("owner@example.invalid", "", new Request("http://127.0.0.1")), true);
});

test("identity headers are available only to context-free HTTP loopback callers", async () => {
  const helpers = await load("lib/server/request.ts", { getCustomerContext, isHttpLoopback });
  const { getCustomerUser } = await load("app/customer-auth.ts", { getCustomerContext, ...helpers });
  const headers = { host: "localhost", "x-forwarded-host": "localhost", "x-forwarded-proto": "http",
    "oai-authenticated-user-email": "owner@example.invalid", "oai-authenticated-user-id": "fixture_owner" };
  for (const url of ["https://example.invalid", "https://localhost", "http://localhost.example"]) {
    const request = new Request(url, {headers});
    assert.equal(helpers.actorEmail(request), "");
    assert.equal(helpers.actorUserId(request), "");
    assert.equal(await getCustomerUser(request), null);
  }
  const local = new Request("http://localhost:3000", {headers});
  assert.equal(helpers.actorEmail(local), "owner@example.invalid");
  assert.equal((await getCustomerUser(local)).accountUserId, "fixture_owner");
  await withCustomerContext({user: null}, async () => {
    assert.equal(helpers.actorEmail(local), "");
    assert.equal(helpers.actorUserId(local), "");
    assert.equal(await getCustomerUser(local), null);
  });
});

test("the built Worker ignores client identity on every API and page", { timeout: 180000 }, async t => {
  const state = await mkdtemp(join(tmpdir(), "tngo-auth-"));
  t.after(() => rm(state, { recursive: true, force: true }));
  const config = JSON.parse(await readFile("dist/server/wrangler.json", "utf8"));
  const files = await readdir("dist/server", {recursive: true});
  const modules = await Promise.all([config.main, ...files.filter(file => file.endsWith(".js") && file !== config.main)].map(async file => ({
    type: "ESModule", path: file, contents: await readFile(join("dist/server", file), "utf8"),
  })));
  const email = "owner@example.invalid";
  const options = {
    modules, compatibilityDate: config.compatibility_date, compatibilityFlags: config.compatibility_flags,
    d1Databases: ["DB"], r2Buckets: ["BUCKET"], d1Persist: state, cf: false,
    outboundService: () => new Response(null, {status: 503}),
    bindings: {
      TNGO_BOOTSTRAP_OWNER_EMAIL: email, TNGO_CLERK_ENABLED: "false",
      CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("fixture.example.invalid$").toString("base64"),
      CLERK_SECRET_KEY: "sk_test_fixture",
    },
  };
  const runtime = new Miniflare(options);
  t.after(() => runtime.dispose());
  const binding = await runtime.getD1Database("DB");
  await binding.prepare("SELECT 1").first();
  const database = (await readdir(state, {recursive: true})).find(file => file.endsWith(".sqlite") && !file.endsWith("metadata.sqlite"));
  assert.ok(database);
  const db = new DatabaseSync(join(state, database));
  try {
    for (const file of (await readdir("drizzle")).filter(file => /^\d.*\.sql$/.test(file)).sort()) {
      db.exec(await readFile(join("drizzle", file), "utf8"));
      if (file.startsWith("0000_")) db.exec("INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')");
    }
    db.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('fixture_owner','org_tngo',?,'owner','active')").run(email);
  } finally { db.close(); }

  const identity = { "OAI-Authenticated-User-Email": email, "OAI-Authenticated-User-Id": "fixture_owner" };
  const status = async (path, method, headers, origin = "https://tngo.tv") => {
    // dispatchFetch talks only to this disposable in-process runtime.
    const response = await runtime.dispatchFetch(origin + path, {method, headers: { origin, ...headers }, redirect: "manual"});
    await response.arrayBuffer();
    return response.status;
  };
  for (const headers of [{}, identity]) {
    for (const path of ["/api/studio/overview", "/api/v1/watch/progress", "/api/internal/owner-backup"]) {
      assert.equal(await status(path, "GET", headers), 503, path);
    }
    assert.equal(await status("/api/v1/watch/progress", "GET", headers, "http://localhost"), 401);
  }

  assert.equal(await status("/legal", "GET", {cookie: "__session=expired"}), 200);
  assert.equal(await status("/legal", "POST", {}), 503);

  const app = await readdir("app", {recursive: true});
  for (const file of app.filter(file => /(^|\/)page\.[jt]sx?$/.test(file) || /^api\/.*\/route\.ts$/.test(file)).sort()) {
    const path = "/" + file.split("/").slice(0, -1).filter(part => !/^\(.*\)$/.test(part))
      .map(part => part.startsWith("[") ? "fixture" : part).join("/");
    let methods = ["GET"];
    if (file.endsWith("/route.ts")) {
      const source = await readFile(join("app", file), "utf8");
      methods = [...new Set(Array.from(source.matchAll(/(?:export\s+(?:async\s+)?(?:function|const)\s+|\bas\s+)(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\b/g), match => match[1]))];
      assert.ok(methods.length, file);
    }
    for (const method of methods) {
      const anonymous = await status(path, method, {});
      assert.equal(await status(path, method, identity), anonymous, method + " " + path);
      if (file.startsWith("api/")) assert.equal(anonymous, 503, file);
    }
  }
  // Old provider credentials in a deployment cannot re-open private routes.
  await runtime.setOptions({...options, bindings: {...options.bindings, TNGO_CLERK_ENABLED: "true"}});
  assert.equal(await status("/api/studio/overview", "GET", {...identity, cookie: "__session=retired"}), 503);
});

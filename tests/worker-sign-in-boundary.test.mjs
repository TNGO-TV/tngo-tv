import assert from "node:assert/strict";
import { readdir, readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
import { createWorker, textBindings, workerOptions } from "./support/miniflare.mjs";
import {
  getCustomerContext,
  ownerIdentityAllowed,
  withCustomerContext,
} from "../lib/server/customer-context.ts";

test("ingress removes every identity header and preserves the request body", async () => {
  const { stripIdentityHeaders } = await load("worker/index.ts");
  const request = new Request("https://example.invalid", {
    method: "POST",
    body: "payload",
    headers: {
      "OAI-Authenticated-Custom": "untrusted",
      "oai-authenticated-user-id": "untrusted",
      "OAI-Authenticated-User-Email": "owner@example.invalid",
      "x-request-id": "keep",
    },
  });
  const clean = stripIdentityHeaders(request);
  assert.deepEqual(
    [...clean.headers.keys()].filter((name) => name.startsWith("oai-authenticated-")),
    [],
  );
  assert.equal(clean.headers.get("x-request-id"), "keep");
  assert.equal(await clean.text(), "payload");
});

test("owner access requires a context or an explicit http loopback request", () => {
  assert.equal(ownerIdentityAllowed("owner@example.invalid"), false);
  for (const url of ["https://tngo.tv", "https://localhost", "http://localhost.example"]) {
    assert.equal(ownerIdentityAllowed("owner@example.invalid", "", new Request(url)), false);
  }
  assert.equal(
    ownerIdentityAllowed("owner@example.invalid", "", new Request("http://127.0.0.1")),
    true,
  );
});

test("only the sign-in context supplies customer identity, including on loopback", async () => {
  const helpers = await load("lib/server/request.ts", { getCustomerContext });
  const { getCustomerUser } = await load("app/customer-auth.ts", { getCustomerContext });
  const headers = {
    host: "localhost",
    "x-forwarded-host": "localhost",
    "x-forwarded-proto": "http",
    "oai-authenticated-user-email": "owner@example.invalid",
    "oai-authenticated-user-id": "fixture_owner",
  };
  for (const url of ["https://example.invalid", "http://localhost:3000", "https://localhost"]) {
    const request = new Request(url, { headers });
    assert.equal(await helpers.resolveViewer(request), null);
    assert.equal(helpers.actorEmail(), "");
    assert.equal(helpers.actorUserId(), "");
    assert.equal(await getCustomerUser(), null);
    const user = { email: "member@example.invalid", accountUserId: "fixture_member" };
    await withCustomerContext({ user }, async () => {
      assert.equal(helpers.actorEmail(), user.email);
      assert.equal(helpers.actorUserId(), user.accountUserId);
      assert.equal(await getCustomerUser(), user);
    });
  }
});

test("off-list requests receive isolated anonymous or verified Clerk contexts", async () => {
  const context = { getCustomerContext, withCustomerContext };
  const config = await load("lib/server/clerk-configuration.ts");
  const env = {
    TNGO_CLERK_ENABLED: "true",
    CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("fixture.example.invalid$").toString("base64"),
    CLERK_SECRET_KEY: "sk_test_fixture",
  };
  let calls = 0;
  const { handleCustomerAuthentication } = await load("lib/server/clerk-customer.ts", {
    ...context,
    ...config,
    createClerkClient: () => {
      calls++;
      return {
        authenticateRequest: async (_request, options) => {
          assert.deepEqual(options.authorizedParties, ["https://tngo.tv"]);
          assert.equal(options.acceptsToken, "session_token");
          return {
            isAuthenticated: true,
            status: "signed-in",
            headers: new Headers(),
            toAuth: () => ({
              userId: "user_fixture",
              sessionStatus: "active",
              sessionClaims: { iss: "https://fixture.example.invalid", azp: "https://tngo.tv" },
            }),
          };
        },
        users: {
          getUser: async () => ({
            id: "user_fixture",
            primaryEmailAddressId: "email_fixture",
            emailAddresses: [
              {
                id: "email_fixture",
                emailAddress: "member@example.invalid",
                verification: { status: "verified" },
              },
            ],
          }),
        },
      };
    },
  });
  const run = (path, headers) =>
    handleCustomerAuthentication(
      new Request("https://tngo.tv" + path, { headers }),
      env,
      async () => Response.json(getCustomerContext()),
    );
  for (const headers of [
    {},
    { cookie: "_ga=analytics" },
    { cookie: "__session=" },
    { authorization: "Basic anonymous" },
  ]) {
    assert.equal((await (await run("/api/v1/watch/progress", headers)).json()).user, null);
  }
  assert.equal(calls, 0);
  for (const [path, headers] of [
    ["/api/v1/watch/progress", { cookie: "__session=fixture" }],
    ["/legal", { authorization: "Bearer session" }],
  ]) {
    assert.equal(
      (await (await run(path, headers)).json()).user.accountUserId,
      "clerk:user_fixture",
    );
  }
  assert.equal(calls, 2);
  assert.equal(getCustomerContext(), undefined);
});

test(
  "the built Worker ignores client identity on every API and page",
  { timeout: 180000 },
  async (t) => {
    const state = await mkdtemp(join(tmpdir(), "tngo-auth-"));
    t.after(() => rm(state, { recursive: true, force: true }));
    const config = JSON.parse(await readFile("dist/server/wrangler.json", "utf8"));
    const files = await readdir("dist/server", { recursive: true });
    const modules = Object.fromEntries(
      await Promise.all(
        [config.main, ...files.filter((file) => file.endsWith(".js") && file !== config.main)].map(
          async (file) => [
            file,
            { type: "esm", contents: await readFile(join("dist/server", file), "utf8") },
          ],
        ),
      ),
    );
    const email = "owner@example.invalid";
    const bindings = {
      TNGO_BOOTSTRAP_OWNER_EMAIL: email,
      TNGO_CLERK_OWNER_USER_ID: "user_fixtureOwner",
      TNGO_CLERK_ENABLED: "false",
      CLERK_PUBLISHABLE_KEY:
        "pk_test_" + Buffer.from("fixture.example.invalid$").toString("base64"),
      CLERK_SECRET_KEY: "sk_test_fixture",
    };
    const fixtureConfig = (values) => ({
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      manifest: { mainModule: config.main, modules },
      env: {
        DB: { type: "d1", id: "DB" },
        BUCKET: { type: "r2", name: "BUCKET" },
        ...textBindings(values),
      },
    });
    const options = {
      resourcePersistencePath: state,
      cf: false,
      dev: {
        outboundService: { type: "fetcher", handler: () => new Response(null, { status: 503 }) },
      },
    };
    const runtime = createWorker(fixtureConfig(bindings), options);
    t.after(() => runtime.dispose());
    const binding = await runtime.getD1Database("DB");
    await binding.prepare("SELECT 1").first();
    const database = (await readdir(state, { recursive: true })).find(
      (file) => file.endsWith(".sqlite") && !file.endsWith("metadata.sqlite"),
    );
    assert.ok(database);
    const db = new DatabaseSync(join(state, database));
    try {
      for (const file of (await readdir("drizzle"))
        .filter((file) => /^\d.*\.sql$/.test(file))
        .sort()) {
        db.exec(await readFile(join("drizzle", file), "utf8"));
        if (file.startsWith("0000_"))
          db.exec(
            "INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
          );
      }
      db.prepare(
        "INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('fixture_owner','org_tngo',?,'owner','active')",
      ).run(email);
    } finally {
      db.close();
    }

    const identity = {
      "OAI-Authenticated-User-Email": email,
      "OAI-Authenticated-User-Id": "clerk:user_fixtureOwner",
    };
    const status = async (path, method, headers, origin = "https://tngo.tv") => {
      // dispatchFetch talks only to this disposable in-process runtime.
      const response = await runtime.dispatchFetch(origin + path, {
        method,
        headers: { origin, ...headers },
        redirect: "manual",
      });
      await response.arrayBuffer();
      return response.status;
    };
    for (const headers of [{}, identity]) {
      for (const path of [
        "/api/studio/overview",
        "/api/v1/watch/progress",
        "/api/internal/owner-backup",
      ]) {
        assert.equal(await status(path, "GET", headers), 503, path);
      }
      assert.equal(await status("/api/v1/watch/progress", "GET", headers, "http://localhost"), 401);
    }

    assert.equal(await status("/legal", "GET", { cookie: "__session=expired" }), 200);
    assert.equal(await status("/legal", "POST", {}), 503);

    await runtime.setOptions(
      workerOptions(fixtureConfig({ ...bindings, TNGO_CLERK_ENABLED: "true" }), options),
    );
    for (const headers of [{}, identity]) {
      assert.equal(await status("/api/v1/watch/progress", "GET", headers), 401);
      assert.equal(await status("/api/studio/overview", "GET", headers), 401);
    }
    const app = await readdir("app", { recursive: true });
    for (const file of app
      .filter((file) => /(^|\/)page\.[jt]sx?$/.test(file) || /^api\/.*\/route\.ts$/.test(file))
      .sort()) {
      const path =
        "/" +
        file
          .split("/")
          .slice(0, -1)
          .filter((part) => !/^\(.*\)$/.test(part))
          .map((part) => (part.startsWith("[") ? "fixture" : part))
          .join("/");
      let methods = ["GET"];
      if (file.endsWith("/route.ts")) {
        const source = await readFile(join("app", file), "utf8");
        methods = [
          ...new Set(
            Array.from(
              source.matchAll(
                /(?:export\s+(?:async\s+)?(?:function|const)\s+|\bas\s+)(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\b/g,
              ),
              (match) => match[1],
            ),
          ),
        ];
        assert.ok(methods.length, file);
      }
      for (const method of methods) {
        const anonymous = await status(path, method, {});
        assert.equal(await status(path, method, identity), anonymous, method + " " + path);
      }
    }
    await runtime.setOptions(
      workerOptions(
        fixtureConfig({ ...bindings, TNGO_CLERK_ENABLED: "true", CLERK_SECRET_KEY: "" }),
        options,
      ),
    );
    assert.equal(await status("/api/studio/overview", "GET", identity), 503);
  },
);

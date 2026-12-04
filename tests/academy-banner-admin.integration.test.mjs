import { transpileFixture } from "./support/fixture-logger.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
async function load(file, deps = {}) {
  const source = await readFile(new URL("../" + file, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "aa12_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = deps;
  try {
    return await import(
      "data:text/javascript;base64," +
        Buffer.from(
          transpileFixture(
            `const {${Object.keys(deps).join(",")}}=globalThis['${key}'];\n${body}`,
            { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
          ).outputText,
        ).toString("base64")
    );
  } finally {
    delete globalThis[key];
  }
}
const url = "https://tngo.tv/api/studio/academy-banners";
const req = (body, method = "POST") =>
  new Request(url, {
    method,
    headers: { "content-type": "application/json", origin: "https://tngo.tv" },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
async function fixture(t) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const f of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    raw.exec(await readFile(new URL("../drizzle/" + f, import.meta.url), "utf8"));
  raw.exec(
    "INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
  );
  const assetId = "asset_partner_" + "a".repeat(32);
  raw
    .prepare(
      "INSERT INTO media_assets(id,organization_id,kind,status,filename,mime_type,storage_key,created_by) VALUES(?,'org_tngo','partner_banner_image','ready','fixture.png','image/png','fixture/banner','fixture-owner')",
    )
    .run(assetId);
  let denied = false,
    failRead = false,
    dbCalls = 0;
  const authCalls = [];
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      if (failRead) throw Error("PRIVATE_FIXTURE_DATABASE_ERROR");
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
  }
  const db = {
    prepare: (sql) => {
      dbCalls++;
      return new Statement(sql);
    },
  };
  const request = await load("lib/server/request.ts");
  const brand = await load("lib/server/brand-studio.ts", { ...request });
  const academy = await load("lib/server/academy-studio.ts", { ...request, ...brand });
  const deps = { getD1: () => db, AcademyStudioInputError: brand.BrandStudioInputError };
  const domain = await load("lib/domain/academy-layout.ts");
  const service = await load("lib/server/academy-banners.ts", { ...deps, ...domain });
  const limit = await load("lib/server/academy-upload-limits.ts", deps);
  const route = await load("app/api/studio/academy-banners/route.ts", {
    ...deps,
    ...service,
    ...limit,
    readAcademyStudioJson: brand.readBoundedJson,
    academyStudioError: academy.academyStudioError,
    requireStudioOwner: async (_r, options) => {
      authCalls.push(options ?? null);
      return denied
        ? { response: Response.json({ error: "FIXTURE_OWNER_REQUIRED" }, { status: 403 }) }
        : { actor: "fixture-owner", response: null };
    },
  });
  return {
    raw,
    route,
    authCalls,
    calls: () => dbCalls,
    deny: () => {
      denied = true;
    },
    failRead: (value) => {
      failRead = value;
    },
    input: {
      slot: "academy_feature",
      assetId,
      headline: "Private fixture banner",
      altText: "Fixture description",
      destination: "/academy",
      rightsOwner: "Fixture owner",
      rightsConfirmed: true,
      status: "draft",
      expectedVersion: 0,
    },
  };
}
test("admin JSON POST persists private draft; GET reload and stale conflict preserve current record", async (t) => {
  const f = await fixture(t);
  const created = await f.route.POST(req(f.input));
  assert.equal(created.status, 200);
  assert.equal(created.headers.get("cache-control"), "private, no-store");
  const banner = (await created.json()).banner;
  assert.equal(banner.status, "draft");
  assert.equal(banner.version, 1);
  assert.equal(banner.updated_by, "fixture-owner");
  const updated = await f.route.POST(
    req({ ...f.input, expectedVersion: 1, headline: "Updated fixture" }),
  );
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).banner.version, 2);
  assert.equal(
    (await f.route.POST(req({ ...f.input, expectedVersion: 1, headline: "Losing fixture" })))
      .status,
    409,
  );
  const read = await f.route.GET(req(undefined, "GET"));
  assert.equal(read.status, 200);
  assert.equal(read.headers.get("cache-control"), "private, no-store");
  const rows = (await read.json()).banners;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].headline, "Updated fixture");
  assert.equal(rows[0].status, "draft");
  assert.deepEqual(f.authCalls, [
    { sameOrigin: true },
    { sameOrigin: true },
    { sameOrigin: true },
    null,
  ]);
});
test("admin owner denial precedes database/rate-limit reads for GET and POST", async (t) => {
  const f = await fixture(t);
  f.deny();
  assert.equal((await f.route.GET(req(undefined, "GET"))).status, 403);
  assert.equal((await f.route.POST(req(f.input))).status, 403);
  assert.equal(f.calls(), 0);
});
test("admin null JSON is a controlled input error, with no saved banner", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.route.POST(req(null))).status, 400);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_banners").get().n, 0);
});
test("admin rejects malformed and oversized JSON before banner writes", async (t) => {
  const f = await fixture(t);
  for (const [body, status] of [
    ["{invalid", 400],
    ["x".repeat(25000), 413],
  ]) {
    const r = await f.route.POST(
      new Request(url, { method: "POST", body, headers: { "content-type": "application/json" } }),
    );
    assert.equal(r.status, status);
  }
  assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_banners").get().n, 0);
});
test("admin enforces rights/publication consent and ready asset validation", async (t) => {
  const f = await fixture(t);
  for (const extra of [
    { rightsConfirmed: false },
    { status: "active", publishConfirmed: false },
    { assetId: "asset_partner_" + "b".repeat(32) },
    { destination: "javascript:alert(1)" },
  ])
    assert.equal((await f.route.POST(req({ ...f.input, ...extra }))).status, 400);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_banners").get().n, 0);
});
test("admin actor rate limit blocks request 21 without consuming another banner version", async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 20; i++)
    assert.equal((await f.route.POST(req({ ...f.input, expectedVersion: i }))).status, 200);
  const rejected = await f.route.POST(req({ ...f.input, expectedVersion: 20 }));
  assert.equal(rejected.status, 429);
  assert.equal((await rejected.json()).error, "ACADEMY_UPLOAD_RATE_LIMIT");
  assert.equal(f.raw.prepare("SELECT version FROM academy_banners").get().version, 20);
});
test("admin read/write database failures return controlled errors; retry remains possible", async (t) => {
  const f = await fixture(t);
  f.failRead(true);
  const read = await f.route.GET(req(undefined, "GET"));
  assert.equal(read.status, 500);
  assert.ok(!(await read.text()).includes("PRIVATE_FIXTURE_DATABASE_ERROR"));
  f.failRead(false);
  assert.equal((await f.route.GET(req(undefined, "GET"))).status, 200);
  f.raw.exec(
    "CREATE TRIGGER aa12_fail BEFORE INSERT ON academy_banners BEGIN SELECT RAISE(ABORT,'PRIVATE_FIXTURE_DATABASE_ERROR'); END",
  );
  const write = await f.route.POST(req(f.input));
  assert.equal(write.status, 500);
  assert.ok(!(await write.text()).includes("PRIVATE_FIXTURE_DATABASE_ERROR"));
  assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_banners").get().n, 0);
  f.raw.exec("DROP TRIGGER aa12_fail");
  assert.equal((await f.route.POST(req(f.input))).status, 200);
});

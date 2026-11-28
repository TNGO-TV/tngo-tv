import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";
async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter(
      (node) =>
        !ts.isImportDeclaration(node) && !(ts.isExportDeclaration(node) && node.moduleSpecifier),
    )
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = `__media_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const domain = await load("lib/domain/homepage.ts");
const validation = await load("lib/domain/homepage-validation.ts", domain);
async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((n) => /^\d.*\.sql$/.test(n))
    .sort())
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  raw.exec(
    "INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
  );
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
    async run() {
      return { meta: raw.prepare(this.sql).run(...this.args) };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        raw.exec("COMMIT");
        return results;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return {
    raw,
    db,
    service: await load("lib/server/homepage.ts", { getD1: () => db, ...domain, ...validation }),
  };
}
test("homepage drafts stay private, publication is explicit, stale saves cannot overwrite and audits are atomic", async () => {
  const f = await fixture();
  try {
    const draft = structuredClone(domain.defaultHomepage);
    draft.sections[0].title = "Edited headline";
    assert.deepEqual(validation.validateHomepage(domain.defaultHomepage), domain.defaultHomepage);
    const saved = await f.service.mutateHomepage(
      { action: "save", expectedVersion: 0, content: draft },
      "owner@example.com",
    );
    assert.equal(saved.version, 1);
    assert.notEqual((await f.service.publicHomepage()).sections[0].title, "Edited headline");
    await assert.rejects(
      () =>
        f.service.mutateHomepage(
          { action: "save", expectedVersion: 0, content: draft },
          "owner@example.com",
        ),
      (e) => e.status === 409,
    );
    assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events").get().n, 1);
    await assert.rejects(
      () =>
        f.service.mutateHomepage({ action: "publish", expectedVersion: 1 }, "owner@example.com"),
      /confirm/,
    );
    const published = await f.service.mutateHomepage(
      { action: "publish", expectedVersion: 1, publishConfirmed: true, rightsConfirmed: true },
      "owner@example.com",
    );
    assert.equal(published.version, 2);
    assert.equal(published.hasUnpublishedChanges, false);
    assert.equal((await f.service.publicHomepage()).sections[0].title, "Edited headline");
    draft.sections[0].title = "Private next edition";
    await f.service.mutateHomepage(
      { action: "save", expectedVersion: 2, content: draft },
      "owner@example.com",
    );
    assert.equal((await f.service.publicHomepage()).sections[0].title, "Edited headline");
    assert.equal((await f.service.homepageWorkspace()).hasUnpublishedChanges, true);
    await assert.rejects(
      () =>
        f.service.mutateHomepage(
          { action: "publish", expectedVersion: 2, publishConfirmed: true, rightsConfirmed: true },
          "owner@example.com",
        ),
      (e) => e.status === 409,
    );
    f.raw.exec(
      "CREATE TRIGGER fail_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'audit failure'); END",
    );
    await assert.rejects(
      () =>
        f.service.mutateHomepage(
          { action: "save", expectedVersion: 3, content: draft },
          "owner@example.com",
        ),
      /audit failure/,
    );
    assert.equal((await f.service.homepageWorkspace()).version, 3);
  } finally {
    f.raw.close();
  }
});
test("homepage validates dates, links, media types and section identities", () => {
  for (const mutate of [
    (d) => {
      d.sections[4].items = [domain.newItem({})];
      d.sections[4].items[0].date = "2026-99-99";
    },
    (d) => {
      d.sections[4].items = [domain.newItem({})];
      d.sections[4].items[0].date = "2026-02-30";
    },
    (d) => {
      d.sections[4].items = [domain.newItem({})];
      d.sections[4].items[0].href = "javascript:alert(1)";
    },
    (d) => (d.sections[0].image.src = "/hardy/carbon-hunter.mp4"),
    (d) => (d.sections[3].video = "/hardy/carbon-hunter-poster.jpg"),
    (d) => (d.sections[0].id = "constructor"),
    (d) => (d.sections[1].id = "hero"),
  ]) {
    const d = structuredClone(domain.defaultHomepage);
    mutate(d);
    assert.throws(() => validation.validateHomepage(d), validation.HomepageInputError);
  }
});
test("live badge requires TNGO coverage, working destination and unexpired explicit window", () => {
  const now = Date.parse("2026-09-12T12:00:00Z");
  const event = domain.newItem({
    date: "2026-09-12",
    href: "https://tngo.tv/events",
    status: "live",
    coverage: "tngo",
    liveUntil: "2026-09-12T13:00:00Z",
  });
  assert.equal(domain.eventState(event, now), "Live now");
  for (const change of [
    { coverage: "external" },
    { href: "" },
    { liveUntil: "2026-09-12T11:00:00Z" },
    { date: "2026-09-13" },
  ])
    assert.notEqual(domain.eventState({ ...event, ...change }, now), "Live now");
  assert.equal(domain.eventState({ ...event, status: "cancelled" }, now), "Cancelled");
});
test("owner API checks authorization and same origin before reading or mutating content", async () => {
  let touched = false;
  const route = await load("app/api/studio/homepage/route.ts", {
    requireStudioOwner: async (_r, options) => ({
      response: new Response("Denied", { status: options?.sameOrigin ? 403 : 401 }),
    }),
    homepageWorkspace: async () => {
      touched = true;
    },
    mutateHomepage: async () => {
      touched = true;
    },
    ...validation,
    apiError: (_c, message, status = 400) => Response.json({ message }, { status }),
  });
  assert.equal((await route.GET(new Request("https://tngo.tv/api/studio/homepage"))).status, 401);
  assert.equal(
    (
      await route.POST(
        new Request("https://tngo.tv/api/studio/homepage", { method: "POST", body: "{}" }),
      )
    ).status,
    403,
  );
  assert.equal(touched, false);
});
test("uploaded homepage artwork is public only while referenced by a published visible section", async () => {
  const f = await fixture();
  try {
    const id = "asset_partner_" + "a".repeat(32);
    f.raw
      .prepare(
        "INSERT INTO media_assets(id,organization_id,kind,status,storage_key,filename,mime_type,created_by) VALUES(?,'org_tngo','partner_banner_image','ready','private/key','image.png','image/png','owner@example.com')",
      )
      .run(id);
    const draft = structuredClone(domain.defaultHomepage);
    draft.sections[0].image = {
      ...draft.sections[0].image,
      src: "/api/v1/homepage/assets/" + id,
      alt: "Partner artwork",
    };
    await f.service.mutateHomepage(
      { action: "save", expectedVersion: 0, content: draft },
      "owner@example.com",
    );
    const route = await load("app/api/v1/homepage/assets/[assetId]/route.ts", {
      getD1: () => f.db,
      publicHomepage: f.service.publicHomepage,
      homepageAssetIds: validation.homepageAssetIds,
      getMediaBucket: () => ({
        get: async () => ({ body: "image", size: 5 }),
        head: async () => ({ size: 5 }),
      }),
    });
    const context = { params: Promise.resolve({ assetId: id }) },
      request = new Request("https://tngo.tv/");
    assert.equal((await route.GET(request, context)).status, 404);
    await f.service.mutateHomepage(
      { action: "publish", expectedVersion: 1, publishConfirmed: true, rightsConfirmed: true },
      "owner@example.com",
    );
    assert.equal((await route.GET(request, context)).status, 200);
    assert.equal((await route.HEAD(request, context)).headers.get("cache-control"), "no-store");
    draft.sections[0].enabled = false;
    await f.service.mutateHomepage(
      { action: "save", expectedVersion: 2, content: draft },
      "owner@example.com",
    );
    await f.service.mutateHomepage(
      { action: "publish", expectedVersion: 3, publishConfirmed: true, rightsConfirmed: true },
      "owner@example.com",
    );
    assert.equal((await route.GET(request, context)).status, 404);
  } finally {
    f.raw.close();
  }
});
test("default edition can initialise in Worker global scope without random generation", async () => {
  const loaded = await load("lib/domain/homepage.ts", {
    crypto: {
      randomUUID() {
        throw Error("Random generation outside a request");
      },
    },
  });
  assert.equal(loaded.defaultHomepage.sections.length, Object.keys(loaded.sectionNames).length);
});

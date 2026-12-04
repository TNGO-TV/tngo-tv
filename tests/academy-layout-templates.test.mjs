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
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "d" + crypto.randomUUID().replaceAll("-", "");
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
class InputError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
test("Academy categories and banner publication use owned assets, explicit approval and stale-write protection", async () => {
  const raw = new DatabaseSync(":memory:");
  try {
    for (const f of (await readdir(new URL("../drizzle", import.meta.url)))
      .filter((f) => f.endsWith(".sql"))
      .sort())
      raw.exec(await readFile(new URL("../drizzle/" + f, import.meta.url), "utf8"));
    const domain = await load("lib/domain/academy-layout.ts");
    assert.deepEqual(
      domain.academySubjects.map((s) => s.name),
      ["Firearms 101", "Skills and Training", "Gunsmith", "Sport Shooting", "Advanced Skills"],
    );
    assert.equal(domain.academyBannerSlots.length, 7);
    // A fresh DB without seeded owner organizations needs its own isolated fixture.
    raw
      .prepare(
        "INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
      )
      .run();
    const assetId = "asset_partner_" + "a".repeat(32);
    raw
      .prepare(
        "INSERT INTO media_assets(id,organization_id,kind,status,filename,mime_type,storage_key,created_by) VALUES(?,'org_tngo','partner_banner_image','ready','banner.png','image/png','test/banner','owner')",
      )
      .run(assetId);
    const db = {
      prepare: (sql) => ({
        bind: (...args) => ({ first: async () => raw.prepare(sql).get(...args) ?? null }),
      }),
    };
    const service = await load("lib/server/academy-banners.ts", {
      ...domain,
      getD1: () => db,
      AcademyStudioInputError: InputError,
    });
    const input = {
      slot: "academy_feature",
      assetId,
      headline: "Test artwork",
      altText: "An isolated test banner",
      destination: "/academy",
      rightsOwner: "TNGO",
      rightsConfirmed: true,
      status: "draft",
      expectedVersion: 0,
    };
    const draft = await service.saveAcademyBanner(input, "owner");
    assert.equal(draft.status, "draft");
    let reads = 0;
    const publicRoute = await load("app/api/academy/banners/[slot]/route.ts", {
      getD1: () => db,
      validBannerSlot: service.validBannerSlot,
      getMediaBucket: () => ({
        get: async () => {
          reads++;
          return { body: "fixture" };
        },
      }),
    });
    const context = { params: Promise.resolve({ slot: "academy_feature" }) };
    assert.equal(
      (
        await (
          await publicRoute.GET(
            new Request("https://tngo.tv/api/academy/banners/academy_feature"),
            context,
          )
        ).json()
      ).banner,
      null,
    );
    assert.equal(reads, 0);
    await assert.rejects(
      () => service.saveAcademyBanner({ ...input, status: "active", expectedVersion: 1 }, "owner"),
      (e) => e.status === 400,
    );
    await service.saveAcademyBanner(
      { ...input, status: "active", expectedVersion: 1, publishConfirmed: true },
      "owner",
    );
    const active = await (
      await publicRoute.GET(
        new Request("https://tngo.tv/api/academy/banners/academy_feature"),
        context,
      )
    ).json();
    assert.equal(active.banner.headline, "Test artwork");
    await assert.rejects(
      () => service.saveAcademyBanner({ ...input, expectedVersion: 1 }, "owner"),
      (e) => e.status === 409,
    );
    await service.saveAcademyBanner({ ...input, status: "paused", expectedVersion: 2 }, "owner");
    assert.equal(
      (
        await (
          await publicRoute.GET(
            new Request("https://tngo.tv/api/academy/banners/academy_feature?image=1"),
            context,
          )
        ).json()
      ).banner,
      null,
    );
    assert.equal(reads, 0);
    for (const destination of [
      "javascript:alert(1)",
      "//attacker.example",
      "https://user:secret@attacker.example",
    ])
      assert.throws(
        () => service.bannerInput({ ...input, destination }),
        (e) => e.status === 400,
      );
  } finally {
    raw.close();
  }
});
test("Academy banner edits deny unauthorised callers before storage or database access", async () => {
  let calls = 0;
  const route = await load("app/api/studio/academy-banners/route.ts", {
    requireStudioOwner: async () => ({ response: new Response(null, { status: 401 }) }),
    getD1: () => {
      calls++;
      throw Error("must not read");
    },
    saveAcademyBanner: () => {
      calls++;
    },
  });
  assert.equal(
    (
      await route.POST(
        new Request("https://tngo.tv/api/studio/academy-banners", { method: "POST" }),
      )
    ).status,
    401,
  );
  assert.equal(calls, 0);
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import ts from "typescript";
import { calls } from "./support/log-stub.mjs";
import { load } from "./helpers/studios-fixture.mjs";

async function brandsWithFailure(error) {
  const { apiError } = await load("lib/server/request.ts");
  return load("app/api/mobile/v1/brands/route.ts", {
    apiError,
    loadMobileCatalogue: async () => {
      throw error;
    },
  });
}

test("a catalogue outage logs the original exception and request and returns a safe 503", async () => {
  const error = new Error("catalogue read failed", { cause: new Error("database unavailable") });
  const { GET } = await brandsWithFailure(error);
  const request = new Request("https://tngo.tv/api/mobile/v1/brands");
  const before = calls.length;
  const response = await GET(request);
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /catalogue read failed|database unavailable/);
  const entries = calls.slice(before);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].method, "logError");
  assert.equal(entries[0].scope, "public.mobile.brands");
  assert.equal(entries[0].error, error);
  assert.equal(entries[0].context.request, request);
  assert.equal(entries[0].context.status, 503);
});

test("invalid cursors, client errors and cancelled catalogue requests stay quiet", async () => {
  const before = calls.length;
  const stories = await load("app/api/v1/short-form-videos/route.ts");
  assert.equal(
    (await stories.GET(new Request("https://tngo.tv/api/v1/short-form-videos?cursor=!"))).status,
    400,
  );
  for (const [error, signal] of [
    [new DOMException("cancelled", "AbortError")],
    [Object.assign(new Error("invalid input"), { status: 422 })],
    [new Error("request closed"), AbortSignal.abort()],
  ]) {
    const { GET } = await brandsWithFailure(error);
    await GET(new Request("https://tngo.tv/api/mobile/v1/brands", { signal }));
  }
  assert.deepEqual(calls.slice(before), []);
});

test("watch catalogue preserves available rows and logs the rejected source once", async () => {
  const error = new TypeError("brand catalogue unavailable");
  const creator = { id: "creator-film", thumbnailPath: "/cover" };
  const { watchCatalogue } = await load("lib/server/watch-catalogue.ts", {
    listPublicWatchFilms: async () => {
      throw error;
    },
    listPublicCreatorWatchFilms: async () => [creator],
    getCustomerContext: () => null,
    getWatchFeaturedMediaId: async () => null,
    listFollowedChannelSlugs: async () => [],
    listAcademyFreeVideos: async () => [],
  });
  const before = calls.length;
  const result = await watchCatalogue(null);
  assert.equal(result.failed, true);
  assert.deepEqual(result.films, [creator]);
  assert.equal("stories" in result || "flares" in result, false, "Watch lists films only");
  const entries = calls.slice(before);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].scope, "public.watch.brand-films");
  assert.equal(entries[0].error, error);
});

test("client modules cannot import the server logger", () => {
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0");
  const violations = [];
  for (const file of files.filter((file) => /\.[cm]?[jt]sx?$/.test(file))) {
    const source = readFileSync(file, "utf8");
    if (!source.includes("use client") || !source.includes("log")) continue;
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    let client = false;
    for (const statement of ast.statements) {
      if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
      if (statement.expression.text === "use client") client = true;
    }
    if (!client) continue;
    function visit(node) {
      const specifier =
        ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
          ? node.moduleSpecifier
          : ts.isCallExpression(node) &&
              (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
                (ts.isIdentifier(node.expression) && node.expression.text === "require"))
            ? node.arguments[0]
            : undefined;
      if (specifier && ts.isStringLiteralLike(specifier)) {
        const path = specifier.text.replace(/\.[cm]?[jt]s$/, "");
        if (
          path === "@/lib/server/log" ||
          (path.startsWith(".") && resolve(dirname(file), path) === resolve("lib/server/log"))
        )
          violations.push(file);
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  assert.deepEqual(violations, []);
});

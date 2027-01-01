import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import test from "node:test";
import ts from "typescript";

test("the production Worker's static imports leave the router, sign-in and scheduled jobs lazy", async () => {
  const root = resolve("dist/server");
  const { main } = JSON.parse(await readFile(resolve(root, "wrangler.json"), "utf8"));
  const seen = new Set();
  const sources = new Set();
  async function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    const js = await readFile(file, "utf8");
    const ast = ts.createSourceFile(file, js, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
    for (const node of ast.statements) {
      if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
      const specifier = node.moduleSpecifier?.text;
      if (specifier?.startsWith(".")) await visit(resolve(dirname(file), specifier));
    }
    if (js.includes("//# sourceMappingURL=")) {
      const map = JSON.parse(await readFile(file + ".map", "utf8"));
      for (const name of map.sources) sources.add(name);
    }
  }
  await visit(resolve(root, main));
  assert.ok([...sources].some((source) => source.endsWith("/worker/index.ts")));
  for (const source of sources) {
    assert.doesNotMatch(
      source,
      /\/(?:app-router-entry\.js|customer-authentication\.ts|academy-h5p-lifecycle\.ts|owner-backup\.ts|news-photo\.ts)$/,
    );
  }
});

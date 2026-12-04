import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

test("local runtimes import Miniflare only through the shared fixture", async () => {
  const files = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ).split("\0");
  const imports = [];
  for (const file of files) {
    if (
      !/\.[cm]?[jt]sx?$/.test(file) ||
      file.startsWith(".vinext/") ||
      file === "tests/support/miniflare.mjs"
    )
      continue;
    const code = await readFile(file, "utf8");
    if (!code.includes("miniflare")) continue;
    const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
    function visit(node) {
      const specifier =
        ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
          ? node.moduleSpecifier
          : ts.isCallExpression(node) &&
              (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
                (ts.isIdentifier(node.expression) && node.expression.text === "require"))
            ? node.arguments[0]
            : undefined;
      if (specifier && ts.isStringLiteralLike(specifier) && specifier.text === "miniflare")
        imports.push(file);
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  assert.deepEqual(imports, []);
});

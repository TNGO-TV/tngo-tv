import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const directory = new URL("../app/brand-studio/", import.meta.url);
// The shared design kit loads on every page from the root layout.
const kit = readFileSync(new URL("../app/ui/kit.css", import.meta.url), "utf8");

function classValues(node) {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isConditionalExpression(node))
    return [...classValues(node.whenTrue), ...classValues(node.whenFalse)];
  if (ts.isTemplateExpression(node))
    return [
      node.head.text,
      ...node.templateSpans.flatMap((span) => [...classValues(span.expression), span.literal.text]),
    ];
  assert.fail("Unaccounted className expression: " + node.getText());
}

test("each Brand Studio tool class is covered by a stylesheet its module imports or the shared kit", () => {
  for (const file of readdirSync(directory).filter((file) => file.endsWith(".tsx"))) {
    const source = readFileSync(new URL(file, directory), "utf8");
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const css = ast.statements
      .filter((node) => ts.isImportDeclaration(node) && node.moduleSpecifier.text.endsWith(".css"))
      .map((node) => readFileSync(new URL(node.moduleSpecifier.text, directory), "utf8"))
      .concat(kit)
      .join("\n");
    function visit(node) {
      if (ts.isJsxAttribute(node) && node.name.getText() === "className") {
        const value = node.initializer;
        for (const name of classValues(ts.isJsxExpression(value) ? value.expression : value)
          .flatMap((s) => s.split(/\s+/))
          .filter(Boolean)) {
          assert.match(
            css,
            new RegExp("\\." + name + "(?![\\w-])"),
            file + " lacks an imported rule for ." + name,
          );
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
});

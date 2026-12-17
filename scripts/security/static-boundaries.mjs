import ts from "typescript";
import path from "node:path";
import { globSync } from "node:fs";
export function browserOriginGaps(root = process.cwd()) {
  const paths = globSync(["app/**/*.ts", "lib/**/*.ts", "worker/**/*.ts"], { cwd: root }).map((p) =>
    path.join(root, p),
  );
  const program = ts.createProgram(paths, {
    target: ts.ScriptTarget.ES2022,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
    skipLibCheck: true,
  });
  const checker = program.getTypeChecker(),
    gaps = [];
  function guarded(node, seen = new Set()) {
    if (!node || seen.has(node)) return false;
    seen.add(node);
    let found = false;
    function follow(expression) {
      let symbol = checker.getSymbolAtLocation(expression);
      if (symbol?.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
      for (const declaration of symbol?.declarations ?? []) {
        if (
          symbol.name === "requireSameOrigin" &&
          declaration.getSourceFile().fileName.endsWith("/lib/server/request.ts")
        ) {
          found = true;
          return;
        }
        if (ts.isFunctionDeclaration(declaration) || ts.isVariableDeclaration(declaration))
          if (guarded(declaration, seen)) {
            found = true;
            return;
          }
      }
    }
    function visit(n) {
      if (found) return;
      if (ts.isCallExpression(n)) follow(n.expression);
      if (ts.isVariableDeclaration(n) && n.initializer) {
        if (ts.isIdentifier(n.initializer)) follow(n.initializer);
        else if (ts.isPropertyAccessExpression(n.initializer)) follow(n.initializer.expression);
      }
      ts.forEachChild(n, visit);
    }
    visit(node);
    return found;
  }
  const machines = new Set([
    "app/api/webhooks/social-account/route.ts",
    "app/api/webhooks/stripe/route.ts",
    "app/api/webhooks/clerk/route.ts",
    "app/api/webhooks/stripe-academy/route.ts",
    "app/api/webhooks/mux/route.ts",
    "app/api/internal/media-recovery/route.ts",
  ]);
  for (const source of program.getSourceFiles()) {
    const relative = path.relative(root, source.fileName).replaceAll("\\", "/");
    if (
      !relative.startsWith("app/api/") ||
      !relative.endsWith("/route.ts") ||
      machines.has(relative)
    )
      continue;
    const symbol = checker.getSymbolAtLocation(source);
    if (!symbol) continue;
    for (let exported of checker.getExportsOfModule(symbol)) {
      if (!["POST", "PUT", "PATCH", "DELETE"].includes(exported.name)) continue;
      const name = exported.name;
      if (exported.flags & ts.SymbolFlags.Alias) exported = checker.getAliasedSymbol(exported);
      if (!(exported.declarations ?? []).some((d) => guarded(d))) gaps.push(`${relative}:${name}`);
    }
  }
  return gaps;
}
/** Reject request-derived expressions in SQL text; values belong in bind(). */
export function unsafeSqlTemplates(sourceText, file = "fixture.ts") {
  const source = ts.createSourceFile(file, sourceText, ts.ScriptTarget.Latest, true),
    bad = [];
  const tainted = new Set(["request", "req", "input", "payload", "body", "params", "searchParams"]);
  const declarations = [];
  function collect(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer)
      declarations.push(node);
    ts.forEachChild(node, collect);
  }
  collect(source);
  function untrusted(node) {
    let unsafe = false;
    function visit(n) {
      if (
        ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) &&
        n.expression.name.text === "join" &&
        ts.isCallExpression(n.expression.expression) &&
        ts.isPropertyAccessExpression(n.expression.expression.expression) &&
        n.expression.expression.expression.name.text === "map"
      ) {
        const mapped = n.expression.expression;
        if (
          mapped.arguments[0] &&
          ts.isArrowFunction(mapped.arguments[0]) &&
          ts.isStringLiteral(mapped.arguments[0].body)
        ) {
          for (const arg of n.arguments) visit(arg);
          return;
        }
      }
      if (ts.isConditionalExpression(n)) {
        visit(n.whenTrue);
        visit(n.whenFalse);
        return;
      }
      if (ts.isPropertyAccessExpression(n)) {
        visit(n.expression);
        return;
      }
      if (ts.isIdentifier(n) && tainted.has(n.text)) unsafe = true;
      ts.forEachChild(n, visit);
    }
    visit(node);
    return unsafe;
  }
  for (let pass = 0; pass < declarations.length; pass++) {
    let change = false;
    for (const d of declarations)
      if (!tainted.has(d.name.text) && untrusted(d.initializer)) {
        tainted.add(d.name.text);
        change = true;
      }
    if (!change) break;
  }
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "prepare"
    ) {
      const sql = node.arguments[0];
      if (
        sql &&
        ts.isTemplateExpression(sql) &&
        sql.templateSpans.some((s) => untrusted(s.expression))
      )
        bad.push(source.getLineAndCharacterOfPosition(node.getStart()).line + 1);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return bad;
}

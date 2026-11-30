// Static check that a page loads the stylesheets for the classes its modules render.
//
// For each page, the closure is every module reachable by import from the page and its layouts
// ("use client" modules included: their styles reach the browser through the client build).
// A class literal written in that closure, and defined by some stylesheet under app/, must be
// defined by a stylesheet in the same closure or in the root layout's closure.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import postcss from "postcss";
import ts from "typescript";

const EXTENSIONS = [
  "",
  ".tsx",
  ".ts",
  ".jsx",
  ".js",
  ".mjs",
  "/index.tsx",
  "/index.ts",
  "/index.js",
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) walk(file, out);
    else out.push(file);
  }
  return out;
}

export function analyseComponentStyles(root) {
  const app = path.join(root, "app");
  const files = walk(app);

  // Classes each stylesheet defines, and the stylesheets it @imports.
  const sheetClasses = new Map();
  const sheetImports = new Map();
  for (const file of files.filter((f) => f.endsWith(".css"))) {
    const classes = new Set();
    const imports = [];
    const css = postcss.parse(readFileSync(file, "utf8"), { from: file });
    css.walkAtRules("import", (rule) => {
      const match = /^(?:url\()?["']([^"']+)["']/.exec(rule.params);
      if (match && match[1].startsWith("."))
        imports.push(path.resolve(path.dirname(file), match[1]));
    });
    css.walkRules((rule) => {
      if (rule.parent?.type === "atrule" && /keyframes$/i.test(rule.parent.name)) return;
      const selector = rule.selector.replace(/\[[^\]]*\]/g, "").replace(/"[^"]*"|'[^']*'/g, "");
      for (const match of selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) classes.add(match[1]);
    });
    sheetClasses.set(file, classes);
    sheetImports.set(file, imports);
  }
  const definedBy = new Map();
  for (const [file, classes] of sheetClasses)
    for (const name of classes) {
      if (!definedBy.has(name)) definedBy.set(name, []);
      definedBy.get(name).push(file);
    }

  const resolveImport = (from, specifier) => {
    let base;
    if (specifier.startsWith(".")) base = path.resolve(path.dirname(from), specifier);
    else if (specifier.startsWith("@/")) base = path.join(root, specifier.slice(2));
    else return null;
    base = base.replace(/\?.*$/, "");
    for (const suffix of EXTENSIONS) {
      const candidate = base + suffix;
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
    return null;
  };

  // Imports and class-like string tokens of each source module.
  const modules = new Map();
  const readModule = (file) => {
    if (modules.has(file)) return modules.get(file);
    const record = { imports: [], tokens: new Set() };
    modules.set(file, record);
    if (file.endsWith(".css")) {
      record.imports = sheetImports.get(file) ?? [];
      return record;
    }
    if (!/\.(?:[jt]sx?|mjs)$/.test(file)) return record;
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const specifiers = new Set();
    const visit = (node) => {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const typeOnly = ts.isImportDeclaration(node)
          ? node.importClause?.isTypeOnly
          : node.isTypeOnly;
        if (!typeOnly) specifiers.add(node.moduleSpecifier.text);
        return;
      }
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        specifiers.add(node.arguments[0].text);
        return;
      }
      if (
        ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)
      )
        for (const token of node.text.split(/\s+/)) if (token) record.tokens.add(token);
      ts.forEachChild(node, visit);
    };
    visit(source);
    for (const specifier of specifiers) {
      const target = resolveImport(file, specifier);
      if (target) record.imports.push(target);
    }
    return record;
  };
  const closure = (starts) => {
    const seen = new Set(starts);
    for (const queue = [...starts]; queue.length;)
      for (const next of readModule(queue.shift()).imports)
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
    return seen;
  };

  const api = path.join(app, "api") + path.sep;
  const rootLayout = closure([path.join(app, "layout.tsx")]);
  // Route entries: pages and the not-found, error and loading screens rendered in their place.
  const pages = files.filter(
    (f) => /[/\\](?:page|not-found|error|loading|global-error)\.tsx$/.test(f) && !f.startsWith(api),
  );
  // Page closures first: a stylesheet no page imports defines nothing that reaches a browser.
  const closures = new Map();
  for (const page of pages) {
    const chain = [];
    for (let dir = path.dirname(page); dir.startsWith(app); dir = path.dirname(dir)) {
      for (const name of ["layout.tsx", "template.tsx"]) {
        const file = path.join(dir, name);
        if (existsSync(file)) chain.push(file);
      }
      if (dir === app) break;
    }
    closures.set(path.relative(app, page), closure([page, ...chain]));
  }
  const usedSheets = new Set([...rootLayout].filter((f) => f.endsWith(".css")));
  for (const reached of closures.values())
    for (const file of reached) if (file.endsWith(".css")) usedSheets.add(file);
  const unusedSheets = [...sheetClasses.keys()].filter((f) => !usedSheets.has(f));
  for (const [name, sheets] of definedBy) {
    const used = sheets.filter((sheet) => usedSheets.has(sheet));
    if (used.length) definedBy.set(name, used);
    else definedBy.delete(name);
  }

  const findings = [];
  for (const [pageRel, reached] of closures) {
    const loaded = new Set();
    for (const file of [...reached, ...rootLayout])
      if (file.endsWith(".css")) for (const name of sheetClasses.get(file) ?? []) loaded.add(name);
    for (const file of reached) {
      // Components live under app/ (outside API routes); lib/ strings are data, not class names.
      if (file.endsWith(".css") || !file.startsWith(app + path.sep) || file.startsWith(api))
        continue;
      for (const token of readModule(file).tokens) {
        // Plain lowercase or snake_case words ("ready", "pending_review") are state values and modifier
        // classes; the component's own class (which carries the modifier) is what is checked.
        if (/^[a-z][a-z_]*$/.test(token)) continue;
        const sheets = definedBy.get(token);
        if (!sheets || loaded.has(token)) continue;
        findings.push({
          page: pageRel,
          module: path.relative(app, file),
          className: token,
          sheets: sheets.map((sheet) => path.relative(app, sheet)),
        });
      }
    }
  }
  return {
    findings,
    closures,
    unusedSheets: unusedSheets.map((sheet) => path.relative(app, sheet)),
  };
}

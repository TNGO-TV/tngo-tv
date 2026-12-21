import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import * as logger from "./log-stub.mjs";

const stub = new URL("./log-stub.mjs", import.meta.url);
const productionLogger = fileURLToPath(new URL("../../lib/server/log", import.meta.url));

function isLogger(specifier, importer) {
  const path = specifier.replace(/\.(?:js|ts)$/, "");
  if (path === "@/lib/server/log") return true;
  if (!path.startsWith(".")) return false;
  // Transpilers loading source into a data URL have lost its original filename.
  if (!importer) return path === "./log" || path.endsWith("/lib/server/log");
  return resolve(dirname(importer), path) === productionLogger;
}

export function fixtureRequire(require, importer) {
  return (specifier) => (isLogger(specifier, importer) ? logger : require(specifier));
}

export const fixtureLoggerPlugin = {
  name: "fixture-logger",
  setup(build) {
    build.onResolve({ filter: /\/log(\.(js|ts))?$/ }, ({ path, importer }) =>
      isLogger(path, importer) ? { path: fileURLToPath(stub) } : undefined,
    );
  },
};

// Source-extraction fixtures may have removed either or both imports. Restore their
// lexical bindings and preserve aliases in imports that survived the fixture transform.
export function withFixtureLogger(source) {
  const missing = new Set(["logError", "logEvent"]);
  let result = source;
  if (source.includes("import") && /\/log(?:\.[jt]s)?["']/.test(source)) {
    const ast = ts.createSourceFile("fixture.js", source, ts.ScriptTarget.Latest, true);
    for (const statement of [...ast.statements].reverse()) {
      if (!ts.isImportDeclaration(statement) || !isLogger(statement.moduleSpecifier.text)) continue;
      const specifier = statement.moduleSpecifier;
      result =
        result.slice(0, specifier.getStart(ast)) +
        JSON.stringify(stub.href) +
        result.slice(specifier.end);
      const bindings = statement.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const binding of bindings.elements) missing.delete(binding.name.text);
      }
    }
  }
  return withD1Changes(
    missing.size
      ? `import { ${[...missing].join(", ")} } from ${JSON.stringify(stub.href)};\n${result}`
      : result,
  );
}

const d1Changes = new URL("../../lib/server/d1-changes.ts", import.meta.url).href;

// Fixtures that strip imports also lose the shared D1 change-count helpers. Restore
// them unless the fixture kept the import or injected its own binding.
function withD1Changes(source) {
  const missing = ["wroteRow", "wroteRows"].filter(
    (name) =>
      new RegExp(`\\b${name}\\(`).test(source) &&
      !new RegExp(`(?:import|const|let|var)\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`).test(source) &&
      !new RegExp(`function\\s+${name}\\b`).test(source),
  );
  return missing.length
    ? `import { ${missing.join(", ")} } from ${JSON.stringify(d1Changes)};\n${source}`
    : source;
}

// The same applies to the shared SVG marks from app/ui/glyph.tsx. The stub keeps the name visible.
// One fixed stub per JSX factory the fixtures use, so no fixture text is built into code here.
const glyphStubs = [
  [
    "React.createElement(Glyph",
    'const Glyph = ({ name }) => React.createElement("svg", { "data-glyph": name, "aria-hidden": "true" });\n',
  ],
  [
    "h(Glyph",
    'const Glyph = ({ name }) => h("svg", { "data-glyph": name, "aria-hidden": "true" });\n',
  ],
];

function withGlyph(source) {
  if (/(?:const|function|import)[^;(]*\bGlyph\b/.test(source)) return source;
  const stub = glyphStubs.find(([call]) => source.includes(call))?.[1];
  return stub ? stub + source : source;
}

export function transpileFixture(source, options) {
  const output = ts.transpileModule(source, options);
  output.outputText = withFixtureLogger(withGlyph(output.outputText));
  return output;
}

export const viteFixtureLogger = {
  name: "fixture-logger",
  enforce: "pre",
  resolveId(specifier, importer) {
    if (isLogger(specifier, importer)) return fileURLToPath(stub);
  },
};

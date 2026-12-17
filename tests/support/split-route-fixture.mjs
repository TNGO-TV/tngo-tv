import { fixtureRequire } from "./fixture-logger.mjs";
import { readFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import ts from "typescript";

const compiled = new Map();
// Load the entry point and its extracted modules together, retaining the fixture's external bindings.
export function loadSplitRoute(entry, directory, dependencies) {
  const modules = new Map();
  const prefix = resolve(directory) + sep;
  function load(path) {
    if (modules.has(path)) return modules.get(path);
    let evaluate = compiled.get(path);
    if (!evaluate) {
      const js = ts.transpileModule(readFileSync(path, "utf8"), {
        fileName: path,
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText;
      evaluate = new Function("exports", "require", js);
      compiled.set(path, evaluate);
    }
    const exports = {};
    modules.set(path, exports);
    evaluate(
      exports,
      fixtureRequire((specifier) => {
        const target = resolve(dirname(path), specifier) + ".ts";
        return target.startsWith(prefix) || target === resolve("lib/domain/page-cursor.ts")
          ? load(target)
          : dependencies;
      }, path),
    );
    return exports;
  }
  return load(resolve(entry));
}

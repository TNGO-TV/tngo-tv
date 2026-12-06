// Page loaders strip a file's imports and inject its dependencies. The shared presentation
// helpers below have no imports of their own, so a file that uses them gets them by default.
import { readFile } from "node:fs/promises";
import ts from "typescript";

const shared = {
  "lib/domain/wireframe-text": null,
  "lib/domain/media-placeholders": null,
};

async function module(path) {
  if (!shared[path]) {
    const source = await readFile(new URL(`../../${path}.ts`, import.meta.url), "utf8");
    const js = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText;
    shared[path] = import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  }
  return shared[path];
}

/** The shared helpers a page source imports, keyed by export name. */
export async function domainDeps(source) {
  const deps = {};
  for (const path of Object.keys(shared))
    if (source.includes(path)) Object.assign(deps, await module(path));
  return deps;
}

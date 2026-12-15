import { readFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import ts from "typescript";
const modules = new Map();
async function moduleUrl(path) {
  if (modules.has(path)) return modules.get(path);
  let source = await readFile(path, "utf8");
  const matches = [...source.matchAll(/from ["'](\.[^"']+)["']/g)];
  for (const match of matches) {
    const dependency = resolve(dirname(path), `${match[1]}.ts`);
    source = source.replaceAll(match[0], `from "${await moduleUrl(dependency)}"`);
  }
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  const url = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
  modules.set(path, url);
  return url;
}
export async function loadDirector(relative) {
  return import(await moduleUrl(resolve(relative)));
}

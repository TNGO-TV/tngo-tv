import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import manifest from "../dist/server/__vite_rsc_assets_manifest.js";

// Built-output check for build/route-styles.ts: each server module's stylesheets come only
// from modules it imports itself (or from the root layout, which every page renders).
const root = fileURLToPath(new URL("../", import.meta.url));
const app = path.join(root, "app") + path.sep;
const serverAssets = path.join(root, "dist/server/assets");

const isClientFile = (file) =>
  /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use client["']/.test(readFileSync(file, "utf8"));
function resolveImport(from, specifier) {
  let base;
  if (specifier.startsWith(".")) base = path.resolve(path.dirname(from), specifier);
  else if (specifier.startsWith("@/")) base = path.join(root, specifier.slice(2));
  else return null;
  base = base.replace(/\?.*$/, "");
  for (const suffix of ["", ".tsx", ".ts", ".js", ".mjs", "/index.tsx", "/index.ts", "/index.js"]) {
    const candidate = base + suffix;
    if (existsSync(candidate) && !readdirSafe(candidate)) return candidate;
  }
  return null;
}
function readdirSafe(file) {
  try {
    readdirSync(file);
    return true;
  } catch {
    return false;
  }
}
const edges = new Map();
function importsOf(file) {
  if (!edges.has(file)) {
    const list = [];
    // A "use client" file is a reference on the server; its styles ship with the client build.
    if (/\.(?:[jt]sx?|mjs)$/.test(file) && !isClientFile(file)) {
      const code = readFileSync(file, "utf8");
      for (const match of code.matchAll(
        /(?:^|[;\n])\s*(?:import|export)\s+(type\s+)?(?:[^"';]*?\sfrom\s*)?["']([^"']+)["']/g,
      )) {
        if (match[1]) continue;
        const target = resolveImport(file, match[2]);
        if (target) list.push(target);
      }
    }
    edges.set(file, list);
  }
  return edges.get(file);
}
function sourceClosure(file) {
  const seen = new Set([file]);
  for (const queue = [file]; queue.length;)
    for (const next of importsOf(queue.shift()))
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
  return seen;
}

const chunks = new Map();
for (const file of readdirSync(serverAssets).filter((name) => name.endsWith(".js"))) {
  const code = readFileSync(path.join(serverAssets, file), "utf8");
  const mapFile = path.join(serverAssets, file + ".map");
  const sources = existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, "utf8")).sources : [];
  chunks.set(file, {
    imports: [...code.matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)].map((m) => m[1]),
    modules: sources
      .map((source) => path.resolve(serverAssets, source))
      .filter((source) => source.startsWith(app)),
  });
}
// A chunk carries styles when one of its modules imports a stylesheet itself.
for (const chunk of chunks.values())
  chunk.styled = chunk.modules.some((id) => importsOf(id).some((next) => next.endsWith(".css")));
const chunkOf = new Map();
for (const [file, chunk] of chunks) for (const id of chunk.modules) chunkOf.set(id, file);

test("no catch-all stylesheet: no page shares the router's chunk styles", () => {
  const client = readdirSync(path.join(root, "dist/client/assets"));
  assert.deepEqual(
    client.filter((name) => /^app-router-entry-.*\.css$/.test(name)),
    [],
  );
  const entry = [...chunks].find(([file]) => file.startsWith("app-router-entry-"));
  assert.ok(entry, "router chunk");
  assert.equal(entry[1].styled, false, "the router chunk holds no module that imports styles");
});

test("each server module loads only the stylesheets of modules it imports", () => {
  const rootLayout = sourceClosure(path.join(root, "app/layout.tsx"));
  const modules = Object.keys(manifest.serverResources);
  assert.ok(modules.length > 30, "styled server modules found");
  const failures = [];
  for (const key of modules) {
    const id = path.join(root, key);
    const own = sourceClosure(id);
    const start = chunkOf.get(id);
    assert.ok(start, `${key} has a server chunk`);
    const reached = new Set([start]);
    for (const queue = [start]; queue.length;)
      for (const next of chunks.get(queue.shift())?.imports ?? [])
        if (!reached.has(next)) {
          reached.add(next);
          queue.push(next);
        }
    for (const file of reached) {
      const chunk = chunks.get(file);
      if (!chunk?.styled) continue;
      const foreign = chunk.modules.filter((m) => !own.has(m) && !rootLayout.has(m));
      if (foreign.length)
        failures.push(`${key} loads ${file}: ${foreign.map((m) => path.relative(root, m))}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("the film player's stylesheet is emitted once, so no page can load it twice", () => {
  const dir = path.join(root, "dist/client/assets");
  const copies = readdirSync(dir).filter(
    (name) =>
      name.endsWith(".css") &&
      readFileSync(path.join(dir, name), "utf8").includes(".filmPlayerSpinner{"),
  );
  assert.equal(copies.length, 1, copies.join(", "));
});

// A server component that calls a plain function exported from a "use client" file gets a
// client reference, not the function: the call throws while rendering on the server, and the
// page shows "This page could not load". /shop did this with shopMoney, so it broke as soon
// as a product existed (8 Dec). Server files may import components from client files, never
// helpers: move shared helpers to a plain module (lib/domain/...).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const isClient = (source) =>
  /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/.*\n\s*)*["']use client["']/.test(source);

function resolve(from, spec) {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(from), spec);
  for (const candidate of [
    base,
    ...[".tsx", ".ts", "/index.tsx", "/index.ts"].map((e) => base + e),
  ])
    if (existsSync(candidate) && !candidate.endsWith("/")) {
      try {
        return path.extname(candidate) ? candidate : null;
      } catch {
        return null;
      }
    }
  return null;
}

test('server files never call helpers exported from "use client" files', async () => {
  const files = (await readdir(path.join(root, "app"), { recursive: true }))
    .filter((f) => /\.(tsx|ts)$/.test(f))
    .map((f) => path.join(root, "app", f));
  const clientCache = new Map();
  const client = async (file) => {
    if (!clientCache.has(file)) clientCache.set(file, isClient(await readFile(file, "utf8")));
    return clientCache.get(file);
  };
  const problems = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    if (isClient(source)) continue;
    for (const m of source.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/g)) {
      if (m[1]) continue;
      const target = resolve(file, m[3]);
      if (!target || !(await client(target))) continue;
      for (const raw of m[2].split(",")) {
        const name = raw
          .trim()
          .replace(/^type\s+/, "")
          .split(/\s+as\s+/)[0];
        if (!name || raw.trim().startsWith("type ")) continue;
        // Components (Capitalised) render as client references; anything else is a call.
        if (/^[a-z]/.test(name) && !/^use[A-Z]/.test(name))
          problems.push(`${path.relative(root, file)} imports ${name} from ${m[3]}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

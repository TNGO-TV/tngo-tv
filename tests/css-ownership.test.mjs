// Every stylesheet in this app is global: a class defined in two files is styled by whichever
// loads last, and deleting or editing one file silently changes pages that use the other.
// That is how /brands, the Studio overview and the headers drifted apart. New class names
// must be defined in one stylesheet only. The existing overlaps are listed in
// tests/fixtures/css/shared-classes.json; that list may only shrink.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");

async function stylesheets() {
  const files = [];
  for (const dir of ["app", "lib"])
    for (const file of await readdir(path.join(root, dir), { recursive: true }))
      if (file.endsWith(".css")) files.push(path.join(dir, file));
  return files.sort();
}

// The component class each rule styles: the first class of the selector's last compound.
// Modifiers chained onto it (.studioEmpty.compact, .tab.active) belong to that component.
export function ownedClasses(css) {
  const owned = new Set();
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const match of text.matchAll(/([^{}@;]+)\{/g)) {
    for (const selector of match[1].split(",")) {
      const subject =
        selector
          .trim()
          .split(/\s+|>|\+|~/)
          .filter(Boolean)
          .pop() ?? "";
      const first = subject
        .replace(/:(?:is|where|not|has)\([^)]*\)/g, "")
        .match(/\.(-?[_a-zA-Z][\w-]*)/);
      if (first) owned.add(first[1]);
    }
  }
  return owned;
}

test("a class name is styled by one stylesheet only (shared list may only shrink)", async () => {
  const owners = new Map();
  for (const file of await stylesheets())
    for (const name of ownedClasses(await readFile(path.join(root, file), "utf8")))
      owners.set(name, [...(owners.get(name) ?? []), file]);
  const shared = Object.fromEntries(
    [...owners].filter(([, files]) => files.length > 1).sort(([a], [b]) => a.localeCompare(b)),
  );
  const allowedPath = path.join(root, "tests/fixtures/css/shared-classes.json");
  if (process.env.TNGO_WRITE_CSS_BASELINE) {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(allowedPath, JSON.stringify(Object.keys(shared), null, 2) + "\n");
  }
  const allowed = new Set(JSON.parse(await readFile(allowedPath, "utf8")));
  const added = Object.keys(shared).filter((name) => !allowed.has(name));
  assert.deepEqual(
    added.map((name) => `.${name}: ${shared[name].join(", ")}`),
    [],
    "These classes are now styled in more than one stylesheet. Rename one, or move the rule to the one file that owns the component.",
  );
  const fixed = [...allowed].filter((name) => !shared[name]);
  assert.deepEqual(
    fixed,
    [],
    "These classes are no longer shared: remove them from tests/fixtures/css/shared-classes.json",
  );
});

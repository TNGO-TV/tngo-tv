import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Production D1 counts rows written by triggers and foreign-key actions in
// meta.changes, so a one-row write can report 2. Only "nothing changed" (0) is
// exact; everything else must use wroteRow/wroteRows from lib/server/d1-changes.ts.
const root = fileURLToPath(new URL("..", import.meta.url));
const changes = String.raw`\.changes\b(?!\s*\()(?:\s*\?\?\s*-?\d+)?\s*\)?`;
const operator = String.raw`[!=]==?`;
const nonZero = String.raw`(?!0(?![\w.]))[\w$.[\]?]+`;
const after = new RegExp(`${changes}\\s*${operator}\\s*${nonZero}`);
const before = new RegExp(`${nonZero}\\s*${operator}\\s*(?:Number\\()?[\\w$.[\\]?]*${changes}`);

function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(?:ts|tsx|mts|js|mjs)$/.test(name) ? [path] : [];
  });
}

test("no code compares D1 meta.changes to an exact number other than 0", () => {
  const offenders = [];
  for (const dir of ["app", "lib", "worker"])
    for (const file of sources(join(root, dir)))
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, index) => {
          if (after.test(line) || before.test(line))
            offenders.push(`${relative(root, file)}:${index + 1}: ${line.trim()}`);
        });
  assert.deepEqual(
    offenders,
    [],
    "D1 counts trigger writes in meta.changes. Use wroteRow/wroteRows from lib/server/d1-changes.ts.",
  );
});

test("the guard catches exact comparisons and allows 0", () => {
  for (const bad of [
    "if (Number(result.meta.changes) !== 1)",
    "if (Number(results[0]?.meta.changes ?? 0) === 1) {",
    "if (saved.meta.changes == 2) return;",
    "Number(results[1].meta.changes) !== destinationCount ||",
    "if (1 !== result.meta.changes)",
  ])
    assert.ok(after.test(bad) || before.test(bad), bad);
  for (const good of [
    "if (Number(receipt.meta.changes ?? 0) === 0) {",
    "if (!wroteRow(result))",
    "WHERE changes() = 1 AND EXISTS (",
    "if (result.meta.changes) return reply(response, 201);",
  ])
    assert.ok(!after.test(good) && !before.test(good), good);
});

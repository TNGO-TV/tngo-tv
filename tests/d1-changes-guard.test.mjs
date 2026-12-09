import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Production D1 counts rows written by triggers and foreign-key actions in
// meta.changes, so a one-row write can report 2. Only "nothing changed" (0) is
// exact; everything else must use wroteRow/wroteRows from lib/server/d1-changes.ts.
//
// Whole files are scanned, not single lines, so a comparison split over several
// lines is still caught. A `changes` value pulled out of meta by destructuring
// (`const { changes } = result.meta`) counts like `.changes`. Allowed: comparing
// with 0, `> 0`, `< 1`, `>= n` (a floor, which trigger rows can only raise).
const root = fileURLToPath(new URL("..", import.meta.url));
const changes = String.raw`(?:\.changes\b|(?<![\w$.])changes(?![\w$\[.(]))(?!\s*\()(?:\s*\?\?\s*-?\d+)?\s*\)?`;
const exact = String.raw`[!=]==?`;
const nonZero = String.raw`(?!0(?![\w.]))[\w$.[\]?]+`;
const notOne = String.raw`(?!1(?![\w.]))[\w$.[\]?]+`;
const patterns = [
  // x.changes === 1, x.changes !== n
  new RegExp(`${changes}\\s*${exact}\\s*${nonZero}`, "g"),
  // 1 !== x.changes
  new RegExp(`${nonZero}\\s*${exact}\\s*(?:Number\\()?[\\w$.[\\]?]*${changes}`, "g"),
  // x.changes > 1, x.changes <= 1 (a ceiling: trigger rows break it)
  new RegExp(`${changes}\\s*(?:>|<=)\\s*${nonZero}`, "g"),
  // x.changes < 2 (only < 1, i.e. "nothing changed", is exact)
  new RegExp(`${changes}\\s*<(?!=)\\s*${notOne}`, "g"),
];

function offending(source) {
  return patterns.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match.index));
}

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
    for (const file of sources(join(root, dir))) {
      const text = readFileSync(file, "utf8");
      const lines = text.split("\n");
      for (const index of new Set(offending(text))) {
        const line = text.slice(0, index).split("\n").length;
        offenders.push(`${relative(root, file)}:${line}: ${lines[line - 1].trim()}`);
      }
    }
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
    "if (result.meta?.changes !== 1)",
    "if (\n  Number(\n    changes[0].meta.changes\n  ) !== 1\n)",
    "const { changes } = result.meta;\nif (changes !== 1) return conflict();",
    "if (result.meta.changes > 1) throw new Error('too many');",
    "if (result.meta.changes <= 1)",
    "if (result.meta.changes < 2)",
  ])
    assert.ok(offending(bad).length > 0, bad);
  for (const good of [
    "if (Number(receipt.meta.changes ?? 0) === 0) {",
    "if (!wroteRow(result))",
    "WHERE changes() = 1 AND EXISTS (",
    "if (result.meta.changes) return reply(response, 201);",
    "if (result.meta.changes > 0)",
    "if (result.meta.changes < 1)",
    "if (result.meta.changes >= 2)",
    "const changes = await db.batch([]);\nif (!wroteRow(changes[0]) || changes.length !== 5)",
  ])
    assert.equal(offending(good).length, 0, good);
});

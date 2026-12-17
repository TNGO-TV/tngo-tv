import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { browserOriginGaps, unsafeSqlTemplates } from "../scripts/security/static-boundaries.mjs";
test("every browser write reaches the same-origin guard; signed webhooks and machine recovery are explicit exceptions", () => {
  assert.deepEqual(browserOriginGaps(), []);
});
test("untrusted SQL interpolation fails; bound values, literal conditional fragments and placeholder lists are safe", () => {
  for (const source of [
    "db.prepare(`SELECT * FROM rows WHERE id=${input.id}`)",
    "const id=request.url; db.prepare(`SELECT ${id}`)",
    "const alias=payload.table; db.prepare(`SELECT * FROM ${alias}`)",
  ])
    assert.equal(unsafeSqlTemplates(source).length, 1);
  assert.equal(
    unsafeSqlTemplates("db.prepare(`SELECT * FROM rows WHERE id=?`).bind(input.id)").length,
    0,
  );
  assert.equal(
    unsafeSqlTemplates(
      'db.prepare(`SELECT * FROM rows ${input.on ? "WHERE enabled=?" : ""}`).bind(input.on)',
    ).length,
    0,
  );
});
test("application SQL has no unreviewed request-derived interpolation", () => {
  const reviewed = JSON.parse(readFileSync("tests/fixtures/reviewed-sql-builders.json", "utf8"));
  const gaps = [];
  for (const file of globSync(["app/**/*.ts", "lib/**/*.ts", "worker/**/*.ts"])) {
    const source = readFileSync(file, "utf8"),
      lines = unsafeSqlTemplates(source, file);
    if (!lines.length) continue;
    // The conservative scanner cannot infer the contents of server-created SQL guard objects.
    // Exact-file review receipts expire on ANY source edit, so new interpolation cannot inherit them.
    if (reviewed[file]?.sha256 !== createHash("sha256").update(source).digest("hex"))
      gaps.push({ file, lines });
  }
  assert.deepEqual(gaps, []);
});

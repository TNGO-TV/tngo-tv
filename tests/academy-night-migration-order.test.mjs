import assert from "node:assert/strict";
import test from "node:test";
import { assertMigrationOrder } from "../scripts/acceptance/migration-order.mjs";
test("migration order allows assigned lane gaps while preserving uniqueness and the complete legacy prefix", () => {
  assert.deepEqual(
    assertMigrationOrder([
      "0000_base.sql",
      "0001_next.sql",
      "0100_access.sql",
      "0120_academy.sql",
      "0150_content.sql",
    ]),
    [0, 1, 100, 120, 150],
  );
  for (const files of [
    ["0000_a.sql", "0000_b.sql"],
    ["0000_a.sql", "0002_b.sql"],
    ["0001_b.sql", "0000_a.sql"],
    ["0000_a.sql", "0160_bad.sql"],
  ])
    assert.throws(() => assertMigrationOrder(files));
});

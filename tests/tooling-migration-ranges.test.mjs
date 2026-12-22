import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync } from "node:fs";
import { assertMigrationOrder, assertNightMigrationOrder } from "./helpers/migration-order.mjs";

const migrations = readdirSync(new URL("../drizzle/", import.meta.url))
  .filter((name) => name.endsWith(".sql"))
  .sort();

test("both migration validators accept the assigned ranges and enforce their boundaries", () => {
  const before = migrations.filter((name) => Number(name.slice(0, 4)) < 170);
  const reserved = Array.from({ length: 130 }, (_, i) => `0${170 + i}_reserved.sql`);
  for (const validate of [assertMigrationOrder, assertNightMigrationOrder]) {
    validate([...before, ...reserved]);
    assert.throws(() => validate([...before, "0163_reserved.sql"].sort()), /assigned/);
    assert.throws(() => validate([...before, "0300_outside.sql"]), /assigned/);
  }
});

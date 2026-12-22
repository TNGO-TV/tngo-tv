import assert from "node:assert/strict";
/** Night runs use 0100–0159. Migrations 0164–0166 cover messages and story edits.
 * Stage two assigned 0167 to editorial trigger depth, 0168 to brand presentation and 0169 to newsroom.
 */
/** Thread ranges: A 0170–0179, B 0180–0189, C 0190–0199, D 0200–0209, E 0210–0249.
 * All are used up to 0249. From there on, 0250–0299 is taken in order, starting with Social chat. */
export const assignedMigration = (number) =>
  (number >= 100 && number <= 159) || (number >= 164 && number <= 299);
/** Historical ordinals remain contiguous; night-run threads own separate numeric ranges. */
export function assertNightMigrationOrder(files) {
  const numbers = files.map((name) => {
    assert.match(name, /^\d{4}_.+\.sql$/);
    return Number(name.slice(0, 4));
  });
  assert.equal(new Set(numbers).size, numbers.length, "Migration numbers must not be duplicated");
  assert.deepEqual(
    numbers,
    [...numbers].sort((a, b) => a - b),
    "Migrations must stay ordered",
  );
  const historical = numbers.filter((number) => number < 100);
  assert.deepEqual(
    historical,
    Array.from({ length: historical.length }, (_, index) => index),
    "Historical migration chain must remain contiguous",
  );
  for (const number of numbers.filter((number) => number >= 100))
    assert.ok(
      assignedMigration(number),
      "Night-run migration is outside assigned ranges 0100–0159 and 0164–0299",
    );
}
/** Preserve the historical contiguous chain; night-run filenames use reserved, deliberately gapped ranges. */
export function assertMigrationOrder(files) {
  const numbers = files.map((name) => Number(name.slice(0, 4))),
    historical = numbers.filter((number) => number < 100);
  assert.ok(historical.length >= 84, "Historical migrations 0000–0083 must all remain");
  assert.deepEqual(
    historical,
    Array.from({ length: historical.length }, (_, index) => index),
    "Historical migration numbers remain contiguous",
  );
  assert.equal(new Set(numbers).size, numbers.length, "Migration numbers must be unique");
  assert.ok(
    numbers.filter((number) => number >= 100).every(assignedMigration),
    "Night-run migrations stay in assigned 0100–0159 and 0164–0299 ranges",
  );
  assert.deepEqual(
    numbers,
    [...numbers].sort((a, b) => a - b),
    "Migrations remain in numeric order",
  );
}

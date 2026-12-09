// Loaded before every test file (scripts/cloud-verify.mjs passes --import).
//
// Cloudflare D1 reports meta.changes as every row the statement wrote, including
// rows written by triggers (watch_revision_*, audit rows) and foreign-key actions.
// node:sqlite's run().changes counts only the statement's own rows, so test D1
// adapters built on it hid every `meta.changes !== 1` check that fails in
// production. Make run().changes count the way D1 does, for every adapter.
import { DatabaseSync, StatementSync } from "node:sqlite";

const owner = new WeakMap();
const totals = new WeakMap();
const prepare = DatabaseSync.prototype.prepare;
const run = StatementSync.prototype.run;

DatabaseSync.prototype.prepare = function prepareCountingTriggers(...args) {
  const statement = prepare.apply(this, args);
  owner.set(statement, this);
  return statement;
};

function totalChanges(database) {
  let statement = totals.get(database);
  if (!statement) {
    statement = prepare.call(database, "SELECT total_changes() AS n");
    totals.set(database, statement);
  }
  return Number(statement.get().n);
}

StatementSync.prototype.run = function runCountingTriggers(...args) {
  const database = owner.get(this);
  if (!database) return run.apply(this, args);
  const before = totalChanges(database);
  const result = run.apply(this, args);
  const changes = totalChanges(database) - before;
  return { ...result, changes: typeof result.changes === "bigint" ? BigInt(changes) : changes };
};

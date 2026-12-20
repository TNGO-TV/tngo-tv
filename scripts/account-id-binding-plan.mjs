import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const tables = new Set([
  "organization_memberships",
  "devices",
  "playback_progress",
  "playback_progress_events",
  "playback_sessions",
  "newsletter_preferences",
  "course_leads",
]);
const quote = (v) => "'" + v.replaceAll("'", "''") + "'";
/** Render a reviewable transaction. No database, network or production writes. */
export function bindingPlan(entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 10000)
    throw Error("A nonempty reviewed binding manifest is required");
  const seen = new Set(),
    sql = ["BEGIN IMMEDIATE;"];
  for (const entry of entries) {
    const { table, recordId, accountUserId, evidenceReference } = entry ?? {};
    if (
      !tables.has(table) ||
      typeof recordId !== "string" ||
      !/^[A-Za-z0-9_.:-]{1,200}$/.test(recordId) ||
      typeof accountUserId !== "string" ||
      !/^(?:clerk:user_[A-Za-z0-9]+|trigger:[A-Za-z0-9._:@-]+)$/.test(accountUserId) ||
      accountUserId.length > 200 ||
      typeof evidenceReference !== "string" ||
      !/^[A-Za-z0-9_./:#-]{3,200}$/.test(evidenceReference)
    )
      throw Error("Invalid reviewed binding");
    const key = `${table}:${recordId}`;
    if (seen.has(key)) throw Error("Duplicate record binding");
    seen.add(key);
    const id = quote(recordId),
      subject = quote(accountUserId),
      evidence = quote(evidenceReference),
      name = quote(table);
    const tenant = ["organization_memberships", "newsletter_preferences", "course_leads"].includes(
      table,
    )
      ? " AND organization_id='org_tngo'"
      : "";
    sql.push(
      `SELECT json(CASE WHEN EXISTS(SELECT 1 FROM ${table} WHERE id=${id}${tenant} AND (account_user_id IS NULL OR account_user_id=${subject})) THEN '{}' ELSE 'binding conflict' END);`,
    );
    sql.push(
      `UPDATE ${table} SET account_user_id=${subject} WHERE id=${id}${tenant} AND account_user_id IS NULL;`,
    );
    sql.push(
      `INSERT INTO account_identity_bindings(table_name,record_id,account_user_id,evidence_reference) VALUES(${name},${id},${subject},${evidence}) ON CONFLICT(table_name,record_id) DO NOTHING;`,
    );
    sql.push(
      `SELECT json(CASE WHEN EXISTS(SELECT 1 FROM account_identity_bindings WHERE table_name=${name} AND record_id=${id} AND account_user_id=${subject} AND evidence_reference=${evidence}) THEN '{}' ELSE 'binding evidence conflict' END);`,
    );
  }
  return sql.concat("COMMIT;", "").join("\n");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3)
    throw Error("Usage: node scripts/account-id-binding-plan.mjs reviewed-manifest.json");
  const plan = bindingPlan(JSON.parse(readFileSync(process.argv[2], "utf8")));
  // D1 has no user BEGIN/COMMIT. The reviewed statements must be submitted in
  // ONE D1Database.batch; the SQL wrapper above is only for disposable SQLite proof.
  process.stdout.write(
    JSON.stringify(
      { transport: "D1Database.batch", statements: plan.split("\n").slice(1, -2) },
      null,
      2,
    ) + "\n",
  );
}

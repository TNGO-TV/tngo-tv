import { socialExport } from "./social-community";
import { accountTables, ownedAccountScopes } from "./account-data";
// Internal credentials/payloads and private delivery keys are not account export fields.
function isPrivateColumn(name: string) {
  return (
    /token|secret|credential|signature|password|payload|raw_|(?:object|storage|screenshot|file|cover)_key|claim_id|evidence_reference/i.test(
      name,
    ) ||
    /(?:provider|native|request|response)_.*json|(?:actor|reviewer)(?:_|$)|(?:invited|activated|approved|reviewed|updated|requested|revoked)_by/i.test(
      name,
    )
  );
}
export async function exportAccountData(
  db: D1Database,
  user: { accountUserId: string; email: string; fullName?: string | null; displayName?: string },
) {
  const data: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    account: {
      id: user.accountUserId,
      email: user.email,
      name: user.fullName ?? user.displayName ?? null,
    },
  };
  const tables = await accountTables(db);
  for (const scope of ownedAccountScopes(tables, user)) {
    const columns = await db.prepare(`PRAGMA table_info("${scope.table}")`).all<{ name: string }>(),
      fields = (columns.results ?? [])
        .map((row) => row.name)
        .filter((name) => /^[a-z_][a-z0-9_]*$/.test(name) && !isPrivateColumn(name));
    if (!fields.length) continue;
    const result = await db
      .prepare(
        `SELECT ${fields.map((name) => `"${name}"`).join(",")} FROM "${scope.table}" WHERE ${scope.where} LIMIT 10001`,
      )
      .bind(...scope.values)
      .all();
    if ((result.results?.length ?? 0) > 10000) throw Error("EXPORT_REQUIRES_BATCH");
    data[scope.table] = result.results ?? [];
  }
  const profile = await db
    .prepare("SELECT id FROM social_profiles WHERE account_user_id=?")
    .bind(user.accountUserId)
    .first<{ id: string }>();
  if (profile) data.social = await socialExport(profile.id);
  const invites = await db
    .prepare(
      "SELECT role,status,created_at,accepted_at FROM invitations WHERE accepted_user_id=? AND email=?",
    )
    .bind(user.accountUserId, user.email)
    .all();
  data.invitations = invites.results ?? [];
  return data;
}

import { socialExport } from "./social-community";
import { accountTables, ownedAccountScopes } from "./account-data";
// Internal credentials/payloads and private delivery keys are not account export fields.
function isPrivateColumn(name: string) {
  return (
    /email|phone|mobile_number|token|secret|credential|signature|password|payload|raw_|(?:object|storage|screenshot|file|cover)_key|claim_id|evidence_reference/i.test(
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
    const rows: unknown[] = [];
    for await (const row of accountExportRows(
      db,
      `SELECT ${fields.map((name) => `"${name}"`).join(",")} FROM "${scope.table}" WHERE ${scope.where} ORDER BY rowid`,
      scope.values,
    ))
      rows.push(row);
    data[scope.table] = rows;
  }
  const profile = await db
    .prepare("SELECT id FROM social_profiles WHERE account_user_id=?")
    .bind(user.accountUserId)
    .first<{ id: string }>();
  if (profile) data.social = await socialExport(profile.id);
  const invites = await db
    .prepare("SELECT role,status,created_at,accepted_at FROM invitations WHERE accepted_user_id=?")
    .bind(user.accountUserId)
    .all();
  data.invitations = invites.results ?? [];
  return data;
}

/** Sequential, bounded reads; concurrent writes can change an export, which is not a backup. */
async function* accountExportRows(db: D1Database, sql: string, values: string[]) {
  for (let offset = 0; ; offset += 256) {
    const page = await db
      .prepare(`${sql} LIMIT 256 OFFSET ?`)
      .bind(...values, offset)
      .all();
    for (const row of page.results ?? []) yield row;
    if ((page.results?.length ?? 0) < 256) break;
  }
}
async function* jsonRows(db: D1Database, sql: string, values: string[]) {
  yield "[";
  let comma = "";
  for await (const row of accountExportRows(db, sql, values)) {
    yield comma + JSON.stringify(row);
    comma = ",";
  }
  yield "]";
}
/** The HTTP path streams JSON into ZIP64 without accumulating the account or Social export. */
export async function* streamAccountJson(
  db: D1Database,
  user: { accountUserId: string; email: string; fullName?: string | null; displayName?: string },
) {
  const tables = await accountTables(db);
  yield JSON.stringify({
    exportedAt: new Date().toISOString(),
    account: {
      id: user.accountUserId,
      name: user.fullName ?? user.displayName ?? null,
    },
  }).slice(0, -1);
  for (const scope of ownedAccountScopes(tables, user)) {
    const columns = await db.prepare(`PRAGMA table_info("${scope.table}")`).all<{ name: string }>();
    const fields = (columns.results ?? [])
      .map((row) => row.name)
      .filter((name) => /^[a-z_][a-z0-9_]*$/.test(name) && !isPrivateColumn(name));
    if (!fields.length) continue;
    yield `,${JSON.stringify(scope.table)}:`;
    yield* jsonRows(
      db,
      `SELECT ${fields.map((name) => `"${name}"`).join(",")} FROM "${scope.table}" WHERE ${scope.where} ORDER BY rowid`,
      scope.values,
    );
  }
  const profile = await db
    .prepare("SELECT id FROM social_profiles WHERE account_user_id=?")
    .bind(user.accountUserId)
    .first<{ id: string }>();
  if (profile) {
    yield ',"social":{';
    const definitions = [
      [
        "profile",
        "social_profiles",
        "id,type,name,bio,privacy,interests_json,onboarded,settings_json,created_at,updated_at",
        "id=?",
      ],
      ...[
        "social_flares",
        "social_comments",
        "social_reactions",
        "social_flips",
        "social_bunker",
        "social_notifications",
        "social_story_views",
        "social_story_reactions",
      ].map((table) => [table, table, "*", "profile_id=?"]),
      ["alertPhones", "alert_phones", "platform,created_at,updated_at", "profile_id=?"],
      ["liveShowMessages", "live_show_messages", "show_id,body,status,created_at", "profile_id=?"],
      ["warnings", "social_warnings", "id,message,created_at,acknowledged_at", "profile_id=?"],
      [
        "images",
        "social_images",
        "id,flare_id,alt,position,width,height,created_at",
        "profile_id=?",
      ],
      [
        "stories",
        "social_stories",
        "id,caption,visibility,status,duration,created_at,published_at,expires_at",
        "profile_id=?",
      ],
      [
        "follows",
        "social_follows",
        "follower_id,following_id,created_at",
        "follower_id=? OR following_id=?",
      ],
      ["blocks", "social_blocks", "blocked_id,created_at", "blocker_id=?"],
      [
        "reports",
        "social_reports",
        "target_type,target_id,reason,details,status,created_at",
        "reporter_id=?",
      ],
      [
        "messages",
        "social_messages",
        "id,sender_id,body,flare_id,status,created_at",
        "conversation_id IN (SELECT id FROM social_conversations WHERE ? IN(first_profile_id,second_profile_id))",
      ],
      [
        "messageReads",
        "social_message_reads",
        "conversation_id,through_sequence,muted",
        "profile_id=?",
      ],
      [
        "messageReports",
        "social_message_reports",
        "message_id,reason,details,status,created_at",
        "reporter_id=?",
      ],
    ];
    let comma = "";
    for (const [name, table, selectedFields, where] of definitions) {
      if (!tables.has(table)) continue;
      const info = await db.prepare(`PRAGMA table_info("${table}")`).all<{ name: string }>();
      const available = (info.results ?? []).map((c) => c.name);
      const fields = (selectedFields === "*" ? available : selectedFields.split(","))
        .filter((c) => available.includes(c) && /^[a-z_][a-z0-9_]*$/.test(c) && !isPrivateColumn(c))
        .map((c) => `"${c}"`)
        .join(",");
      if (!fields) continue;
      yield `${comma}${JSON.stringify(name)}:`;
      const values = name === "follows" ? [profile.id, profile.id] : [profile.id];
      if (name === "profile")
        yield JSON.stringify(
          await db
            .prepare(`SELECT ${fields} FROM ${table} WHERE ${where}`)
            .bind(...values)
            .first(),
        );
      else
        yield* jsonRows(db, `SELECT ${fields} FROM ${table} WHERE ${where} ORDER BY rowid`, values);
      comma = ",";
    }
    yield "}";
  }
  yield ',"invitations":';
  yield* jsonRows(
    db,
    "SELECT role,status,created_at,accepted_at FROM invitations WHERE accepted_user_id=? ORDER BY rowid",
    [user.accountUserId],
  );
  yield "}";
}

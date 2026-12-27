import { accountTables, ownedAccountScopes } from "./account-data";

// Internal credentials/payloads, hashed viewer keys, and private delivery keys are not export fields.
function isPrivateColumn(name: string) {
  return (
    /email|phone|mobile_number|token|secret|credential|signature|password|payload|raw_/i.test(
      name,
    ) ||
    /(?:object|storage|screenshot|file|cover)_key|claim_id|evidence_reference|viewer_hash/i.test(
      name,
    ) ||
    /issued_by|resolved_by|report_id|mux_asset_id|request_key|source_sha256/i.test(name) ||
    /(?:provider|native|request|response)_.*json|(?:actor|reviewer)(?:_|$)/i.test(name) ||
    /(?:invited|activated|approved|reviewed|updated|requested|revoked)_by/i.test(name)
  );
}

const INSTRUCTOR_REVIEW_KEYS = new Set([
  "name",
  "country",
  "channels",
  "experience",
  "credentials",
  "certificationLinks",
  "sampleVideoUrl",
  "socialLinks",
  "agreed",
  "commsTermsVersion",
  "consentedAt",
]);

function projectInstructorApplicationRow(row: Record<string, unknown>) {
  const application: Record<string, unknown> = {};
  if (typeof row.payload_json === "string") {
    try {
      const parsed = JSON.parse(row.payload_json) as Record<string, unknown> | null;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
          if (INSTRUCTOR_REVIEW_KEYS.has(key)) application[key] = value;
        }
      }
    } catch {
      /* Omit unparseable JSON rather than echoing raw payload. */
    }
  }
  const attachments: Array<{ name: string }> = [];
  if (typeof row.attachments_json === "string") {
    try {
      const parsed = JSON.parse(row.attachments_json) as unknown;
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (
            entry &&
            typeof entry === "object" &&
            typeof (entry as { name?: unknown }).name === "string"
          ) {
            attachments.push({ name: (entry as { name: string }).name });
          }
        }
      }
    } catch {
      /* Ignore malformed attachment metadata. */
    }
  }
  let onboarding: unknown = null;
  if (typeof row.onboarding_json === "string") {
    try {
      onboarding = JSON.parse(row.onboarding_json);
    } catch {
      onboarding = null;
    }
  }
  return {
    lead_id: row.lead_id ?? null,
    application,
    attachments,
    onboarding,
    updated_at: row.updated_at ?? null,
  };
}

type SocialExportDefinition = {
  readonly name: string;
  readonly table: string;
  readonly columns: readonly string[];
  readonly where: string;
  readonly single?: boolean;
  readonly doubleBind?: boolean;
};

/**
 * Single explicit column-allowlisted manifest shared by /api/account/export and /api/social/export.
 * Never uses SELECT * so newly added internal/private columns cannot leak automatically.
 */
export const SOCIAL_EXPORT_DEFINITIONS: readonly SocialExportDefinition[] = [
  {
    name: "profile",
    table: "social_profiles",
    columns: [
      "id",
      "type",
      "name",
      "bio",
      "privacy",
      "interests_json",
      "onboarded",
      "settings_json",
      "created_at",
      "updated_at",
    ],
    where: "id=?",
    single: true,
  },
  {
    name: "social_flares",
    table: "social_flares",
    columns: [
      "id",
      "profile_id",
      "caption",
      "tags_json",
      "status",
      "visibility",
      "version",
      "created_at",
      "updated_at",
    ],
    where: "profile_id=?",
  },
  {
    name: "social_comments",
    table: "social_comments",
    columns: [
      "id",
      "profile_id",
      "flare_id",
      "story_id",
      "parent_id",
      "body",
      "status",
      "created_at",
      "updated_at",
    ],
    where: "profile_id=?",
  },
  {
    name: "social_reactions",
    table: "social_reactions",
    columns: ["flare_id", "profile_id", "kind", "created_at"],
    where: "profile_id=?",
  },
  {
    name: "social_flips",
    table: "social_flips",
    columns: ["flare_id", "profile_id", "created_at"],
    where: "profile_id=?",
  },
  {
    name: "social_bunker",
    table: "social_bunker",
    columns: ["flare_id", "profile_id", "created_at"],
    where: "profile_id=?",
  },
  {
    name: "social_notifications",
    table: "social_notifications",
    columns: ["id", "profile_id", "kind", "target_id", "target_type", "read_at", "created_at"],
    where: "profile_id=?",
  },
  {
    name: "social_story_views",
    table: "social_story_views",
    columns: ["story_id", "profile_id", "created_at"],
    where: "profile_id=?",
  },
  {
    name: "social_story_reactions",
    table: "social_story_reactions",
    columns: ["story_id", "profile_id", "kind", "created_at"],
    where: "profile_id=?",
  },
  {
    name: "alertPhones",
    table: "alert_phones",
    columns: ["platform", "created_at", "updated_at"],
    where: "profile_id=?",
  },
  {
    name: "liveShowMessages",
    table: "live_show_messages",
    columns: ["show_id", "body", "status", "created_at"],
    where: "profile_id=?",
  },
  {
    name: "warnings",
    table: "social_warnings",
    columns: ["id", "message", "created_at", "acknowledged_at"],
    where: "profile_id=?",
  },
  {
    name: "images",
    table: "social_images",
    columns: ["id", "flare_id", "alt", "position", "width", "height", "created_at"],
    where: "profile_id=?",
  },
  {
    name: "stories",
    table: "social_stories",
    columns: [
      "id",
      "caption",
      "visibility",
      "status",
      "duration",
      "created_at",
      "published_at",
      "expires_at",
    ],
    where: "profile_id=?",
  },
  {
    name: "follows",
    table: "social_follows",
    columns: ["follower_id", "following_id", "created_at"],
    where: "follower_id=? OR following_id=?",
    doubleBind: true,
  },
  {
    name: "blocks",
    table: "social_blocks",
    columns: ["blocked_id", "created_at"],
    where: "blocker_id=?",
  },
  {
    name: "reports",
    table: "social_reports",
    columns: ["target_type", "target_id", "reason", "details", "status", "created_at"],
    where: "reporter_id=?",
  },
  {
    name: "messages",
    table: "social_messages",
    columns: ["id", "sender_id", "body", "flare_id", "status", "created_at"],
    where:
      "conversation_id IN (SELECT id FROM social_conversations WHERE ? IN(first_profile_id,second_profile_id))",
  },
  {
    name: "messageReads",
    table: "social_message_reads",
    columns: ["conversation_id", "through_sequence", "muted"],
    where: "profile_id=?",
  },
  {
    name: "messageReports",
    table: "social_message_reports",
    columns: ["message_id", "reason", "details", "status", "created_at"],
    where: "reporter_id=?",
  },
];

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

async function* jsonRows(
  db: D1Database,
  sql: string,
  values: string[],
  transform?: (row: Record<string, unknown>) => unknown,
) {
  yield "[";
  let comma = "";
  for await (const row of accountExportRows(db, sql, values)) {
    const projected = transform ? transform(row as Record<string, unknown>) : row;
    yield comma + JSON.stringify(projected);
    comma = ",";
  }
  yield "]";
}

/** Streams bounded, explicitly column-allowlisted Social JSON for one profile. */
export async function* streamSocialExportJson(
  db: D1Database,
  profileId: string,
  existingTables?: Set<string>,
) {
  const tables = existingTables ?? (await accountTables(db));
  yield "{";
  let comma = "";
  for (const def of SOCIAL_EXPORT_DEFINITIONS) {
    if (!tables.has(def.table)) continue;
    const info = await db.prepare(`PRAGMA table_info("${def.table}")`).all<{ name: string }>();
    const available = new Set((info.results ?? []).map((c) => c.name));
    const fields = def.columns
      .filter((c) => available.has(c) && /^[a-z_][a-z0-9_]*$/.test(c) && !isPrivateColumn(c))
      .map((c) => `"${c}"`)
      .join(",");
    if (!fields) continue;
    yield `${comma}${JSON.stringify(def.name)}:`;
    const values = def.doubleBind ? [profileId, profileId] : [profileId];
    if (def.single) {
      yield JSON.stringify(
        await db
          .prepare(`SELECT ${fields} FROM "${def.table}" WHERE ${def.where}`)
          .bind(...values)
          .first(),
      );
    } else {
      yield* jsonRows(
        db,
        `SELECT ${fields} FROM "${def.table}" WHERE ${def.where} ORDER BY rowid`,
        values,
      );
    }
    comma = ",";
  }
  yield "}";
}

/** Materializes the bounded, allowlisted Social export object for programmatic callers. */
export async function exportSocialData(
  db: D1Database,
  profileId: string,
  existingTables?: Set<string>,
): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of streamSocialExportJson(db, profileId, existingTables)) text += chunk;
  return JSON.parse(text) as Record<string, unknown>;
}

/** Wraps an async string chunk generator into a private, no-store streaming JSON HTTP response. */
export function jsonStreamResponse(
  chunks: AsyncIterable<string>,
  extraHeaders: HeadersInit = {},
): Response {
  const encoder = new TextEncoder();
  const iterator = chunks[Symbol.asyncIterator]();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await iterator.next();
        if (next.done) {
          controller.close();
          return;
        }
        controller.enqueue(encoder.encode(next.value));
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });
  const headers = new Headers(extraHeaders);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  return new Response(stream, { status: 200, headers });
}

export async function exportAccountData(
  db: D1Database,
  user: { accountUserId: string; email: string; fullName?: string | null; displayName?: string },
) {
  let text = "";
  for await (const chunk of streamAccountJson(db, user)) text += chunk;
  return JSON.parse(text) as Record<string, unknown>;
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
    if (scope.table === "academy_application_uploads") continue;
    if (scope.table === "academy_instructor_applications_d1") {
      yield `,${JSON.stringify(scope.table)}:`;
      yield* jsonRows(
        db,
        `SELECT lead_id,payload_json,attachments_json,onboarding_json,updated_at FROM "academy_instructor_applications_d1" WHERE ${scope.where} ORDER BY rowid`,
        scope.values,
        projectInstructorApplicationRow,
      );
      continue;
    }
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
  const profile = tables.has("social_profiles")
    ? await db
        .prepare("SELECT id FROM social_profiles WHERE account_user_id=?")
        .bind(user.accountUserId)
        .first<{ id: string }>()
    : null;
  if (profile) {
    yield ',"social":';
    yield* streamSocialExportJson(db, profile.id, tables);
  }
  yield ',"invitations":';
  if (tables.has("invitations")) {
    yield* jsonRows(
      db,
      "SELECT role,status,created_at,accepted_at FROM invitations WHERE accepted_user_id=? ORDER BY rowid",
      [user.accountUserId],
    );
  } else {
    yield "[]";
  }
  yield "}";
}

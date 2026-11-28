import { getD1 } from "../../../../../db";
import { apiError, requestId } from "../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../lib/server/studio";

const REQUIRED_COLUMNS = [
  "id",
  "organization_id",
  "channel_id",
  "upload_id",
  "asset_id",
  "media_id",
  "provider",
  "provider_asset_id",
  "upload_url",
  "upload_length",
  "reserved_duration_seconds",
  "status",
  "expires_at",
  "transferred_at",
  "failure_code",
  "version",
  "created_at",
  "updated_at",
] as const;

const REQUIRED_SCHEMA_OBJECTS = [
  "stream_direct_uploads",
  "stream_direct_uploads_upload_unique",
  "stream_direct_uploads_asset_unique",
  "stream_direct_uploads_media_unique",
  "stream_direct_uploads_provider_asset_unique",
  "stream_direct_uploads_channel_status_idx",
  "stream_direct_uploads_status_expiry_idx",
  "stream_direct_uploads_scope_insert",
  "stream_direct_uploads_scope_update",
  "official_channel_media_portal_private_insert",
] as const;

const EXPECTED_COLUMN_SHAPES = {
  id: ["TEXT", 1, null, 1],
  organization_id: ["TEXT", 1, null, 0],
  channel_id: ["TEXT", 1, null, 0],
  upload_id: ["TEXT", 1, null, 0],
  asset_id: ["TEXT", 1, null, 0],
  media_id: ["TEXT", 1, null, 0],
  provider: ["TEXT", 1, "'cloudflare_stream'", 0],
  provider_asset_id: ["TEXT", 1, null, 0],
  upload_url: ["TEXT", 1, null, 0],
  upload_length: ["INTEGER", 1, null, 0],
  reserved_duration_seconds: ["INTEGER", 1, null, 0],
  status: ["TEXT", 1, "'provisioned'", 0],
  expires_at: ["TEXT", 1, null, 0],
  transferred_at: ["TEXT", 0, null, 0],
  failure_code: ["TEXT", 0, null, 0],
  version: ["INTEGER", 1, "1", 0],
  created_at: ["TEXT", 1, "CURRENT_TIMESTAMP", 0],
  updated_at: ["TEXT", 1, "CURRENT_TIMESTAMP", 0],
} as const;

const EXPECTED_OBJECT_SHAPES: Record<
  (typeof REQUIRED_SCHEMA_OBJECTS)[number],
  { type: "table" | "index" | "trigger"; tableName: string; sqlIncludes: readonly string[] }
> = {
  stream_direct_uploads: {
    type: "table",
    tableName: "stream_direct_uploads",
    sqlIncludes: [
      "references organizations(id)",
      "references channels(id)",
      "references media_uploads(id)",
      "references media_assets(id)",
      "references official_channel_media(id)",
      "check (provider = 'cloudflare_stream')",
      "check (upload_url like 'https://%')",
      "check (reserved_duration_seconds between 60 and 14400)",
      "'provider_error'",
    ],
  },
  stream_direct_uploads_upload_unique: {
    type: "index",
    tableName: "stream_direct_uploads",
    sqlIncludes: ["unique index", "(upload_id)"],
  },
  stream_direct_uploads_asset_unique: {
    type: "index",
    tableName: "stream_direct_uploads",
    sqlIncludes: ["unique index", "(asset_id)"],
  },
  stream_direct_uploads_media_unique: {
    type: "index",
    tableName: "stream_direct_uploads",
    sqlIncludes: ["unique index", "(media_id)"],
  },
  stream_direct_uploads_provider_asset_unique: {
    type: "index",
    tableName: "stream_direct_uploads",
    sqlIncludes: ["unique index", "(provider, provider_asset_id)"],
  },
  stream_direct_uploads_channel_status_idx: {
    type: "index",
    tableName: "stream_direct_uploads",
    sqlIncludes: ["(channel_id, status, created_at)"],
  },
  stream_direct_uploads_status_expiry_idx: {
    type: "index",
    tableName: "stream_direct_uploads",
    sqlIncludes: ["(status, expires_at)"],
  },
  stream_direct_uploads_scope_insert: {
    type: "trigger",
    tableName: "stream_direct_uploads",
    sqlIncludes: [
      "before insert on stream_direct_uploads",
      "asset.archive_provider = 'cloudflare_stream'",
      "media.inclusion_status = 'included_private'",
      "media.automatic_publish = 0",
      "media.automatic_syndication = 0",
    ],
  },
  stream_direct_uploads_scope_update: {
    type: "trigger",
    tableName: "stream_direct_uploads",
    sqlIncludes: ["before update of organization_id", "direct stream upload identity is immutable"],
  },
  official_channel_media_portal_private_insert: {
    type: "trigger",
    tableName: "official_channel_media",
    sqlIncludes: [
      "before insert on official_channel_media",
      "new.source_path like 'tngo://private-ingest/%'",
      "new.source_path = 'cloudflare-stream://' || new.source_file_id",
      "asset.stream_access_policy = 'signed_required'",
      "new.automatic_publish <> 0",
      "new.automatic_syndication <> 0",
    ],
  },
};

const DIRECT_STREAM_MIGRATION = String.raw`
CREATE TABLE IF NOT EXISTS stream_direct_uploads (
  id text PRIMARY KEY NOT NULL,
  organization_id text NOT NULL,
  channel_id text NOT NULL,
  upload_id text NOT NULL,
  asset_id text NOT NULL,
  media_id text NOT NULL,
  provider text DEFAULT 'cloudflare_stream' NOT NULL,
  provider_asset_id text NOT NULL,
  upload_url text NOT NULL,
  upload_length integer NOT NULL,
  reserved_duration_seconds integer NOT NULL,
  status text DEFAULT 'provisioned' NOT NULL,
  expires_at text NOT NULL,
  transferred_at text,
  failure_code text,
  version integer DEFAULT 1 NOT NULL,
  created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at text DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (channel_id) REFERENCES channels(id) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (upload_id) REFERENCES media_uploads(id) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (asset_id) REFERENCES media_assets(id) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (media_id) REFERENCES official_channel_media(id) ON UPDATE no action ON DELETE restrict,
  CHECK (provider = 'cloudflare_stream'),
  CHECK (provider_asset_id = lower(provider_asset_id) AND length(provider_asset_id) = 32 AND provider_asset_id NOT GLOB '*[^0-9a-f]*'),
  CHECK (upload_url LIKE 'https://%'),
  CHECK (upload_length > 0),
  CHECK (reserved_duration_seconds BETWEEN 60 AND 14400),
  CHECK (status IN ('provisioned', 'transferring', 'processing', 'ready', 'provider_error', 'expired'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS stream_direct_uploads_upload_unique ON stream_direct_uploads (upload_id);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS stream_direct_uploads_asset_unique ON stream_direct_uploads (asset_id);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS stream_direct_uploads_media_unique ON stream_direct_uploads (media_id);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS stream_direct_uploads_provider_asset_unique ON stream_direct_uploads (provider, provider_asset_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS stream_direct_uploads_channel_status_idx ON stream_direct_uploads (channel_id, status, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS stream_direct_uploads_status_expiry_idx ON stream_direct_uploads (status, expires_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS stream_direct_uploads_scope_insert
BEFORE INSERT ON stream_direct_uploads
WHEN NOT EXISTS (
  SELECT 1
  FROM media_uploads upload
  JOIN media_assets asset
    ON asset.id = upload.asset_id
    AND asset.organization_id = upload.organization_id
  JOIN official_channel_media media
    ON media.id = upload.target_media_id
    AND media.organization_id = upload.organization_id
    AND media.channel_id = upload.channel_id
  WHERE upload.id = NEW.upload_id
    AND upload.organization_id = NEW.organization_id
    AND upload.channel_id = NEW.channel_id
    AND upload.asset_id = NEW.asset_id
    AND upload.target_media_id = NEW.media_id
    AND upload.byte_size = NEW.upload_length
    AND asset.archive_provider = 'cloudflare_stream'
    AND asset.video_provider = 'cloudflare_stream'
    AND asset.provider_asset_id = NEW.provider_asset_id
    AND media.archive_asset_id = NEW.asset_id
    AND media.inclusion_status = 'included_private'
    AND media.release_status = 'draft_only'
    AND media.automatic_publish = 0
    AND media.automatic_syndication = 0
)
BEGIN SELECT RAISE(ABORT, 'direct Stream upload tenant, channel, or private-media scope mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS stream_direct_uploads_scope_update
BEFORE UPDATE OF organization_id,channel_id,upload_id,asset_id,media_id,provider,provider_asset_id,upload_url,upload_length,reserved_duration_seconds ON stream_direct_uploads
BEGIN SELECT RAISE(ABORT, 'direct Stream upload identity is immutable'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS official_channel_media_portal_private_insert;
--> statement-breakpoint
CREATE TRIGGER official_channel_media_portal_private_insert
BEFORE INSERT ON official_channel_media
WHEN NEW.source_provider = 'tngo_portal'
 AND (
  NEW.media_kind <> 'video'
  OR NEW.inclusion_status <> 'included_private'
  OR NEW.release_status <> 'draft_only'
  OR NEW.automatic_publish <> 0
  OR NEW.automatic_syndication <> 0
  OR NEW.public_approved_at IS NOT NULL
  OR NEW.public_approved_by IS NOT NULL
  OR CASE
    WHEN NEW.source_path LIKE 'tngo://private-ingest/%'
     AND NEW.archive_asset_id IS NULL
      THEN 0
    WHEN NEW.source_path = 'cloudflare-stream://' || NEW.source_file_id
     AND NEW.source_file_id = lower(NEW.source_file_id)
     AND length(NEW.source_file_id) = 32
     AND NEW.source_file_id NOT GLOB '*[^0-9a-f]*'
     AND NEW.archive_asset_id IS NOT NULL
     AND EXISTS (
      SELECT 1
      FROM media_assets asset
      WHERE asset.id = NEW.archive_asset_id
        AND asset.organization_id = NEW.organization_id
        AND asset.kind = 'stream_source'
        AND asset.status = 'uploading'
        AND asset.archive_provider = 'cloudflare_stream'
        AND asset.video_provider = 'cloudflare_stream'
        AND asset.provider_asset_id = NEW.source_file_id
        AND asset.stream_access_policy = 'signed_required'
     )
      THEN 0
    ELSE 1
  END = 1
 )
BEGIN
  SELECT RAISE(ABORT, 'portal media must begin as a private non-automatic draft');
END;
`;

const DIRECT_STREAM_STATEMENTS = DIRECT_STREAM_MIGRATION.split("--> statement-breakpoint")
  .map((statement) => statement.trim())
  .filter(Boolean);

type NameRow = { name: string };
type ColumnRow = {
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
};
type SchemaObjectRow = { name: string; type: string; tableName: string; sql: string | null };

function normalizedSql(value: string | null) {
  return (value ?? "")
    .replace(/[`\"]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ",")
    .trim()
    .toLowerCase();
}

async function schemaState() {
  const d1 = getD1();
  const table = await d1
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'stream_direct_uploads' LIMIT 1",
    )
    .first<NameRow>();

  const columns = table
    ? (await d1.prepare("PRAGMA table_info(stream_direct_uploads)").all<ColumnRow>()).results
    : [];
  const columnConflicts = table
    ? REQUIRED_COLUMNS.flatMap((name) => {
        const actual = columns.find((column) => column.name === name);
        if (!actual) return [`missing column ${name}`];
        const expected = EXPECTED_COLUMN_SHAPES[name];
        const actualShape = [
          actual.type.toUpperCase(),
          Number(actual.notnull),
          actual.dflt_value,
          Number(actual.pk),
        ];
        return JSON.stringify(actualShape) === JSON.stringify(expected)
          ? []
          : [`column ${name} has an unexpected shape`];
      })
    : [];
  if (table && columns.length !== REQUIRED_COLUMNS.length) {
    columnConflicts.push("the table has unexpected extra columns");
  }

  const placeholders = REQUIRED_SCHEMA_OBJECTS.map(() => "?").join(",");
  const objects = (
    await d1
      .prepare(
        `SELECT name, type, tbl_name AS tableName, sql FROM sqlite_master WHERE name IN (${placeholders}) ORDER BY name`,
      )
      .bind(...REQUIRED_SCHEMA_OBJECTS)
      .all<SchemaObjectRow>()
  ).results;
  const objectNames = objects.map((row) => row.name);
  const missingObjects = REQUIRED_SCHEMA_OBJECTS.filter((name) => !objectNames.includes(name));
  const objectConflicts = objects.flatMap((object) => {
    const expected = EXPECTED_OBJECT_SHAPES[object.name as keyof typeof EXPECTED_OBJECT_SHAPES];
    if (!expected) return [`unexpected schema object ${object.name}`];
    if (object.type !== expected.type || object.tableName !== expected.tableName) {
      return [`schema object ${object.name} has an unexpected type or table`];
    }
    const sql = normalizedSql(object.sql);
    const missingClauses = expected.sqlIncludes.filter(
      (clause) => !sql.includes(normalizedSql(clause)),
    );
    return missingClauses.length > 0
      ? [`schema object ${object.name} is missing expected safeguards`]
      : [];
  });

  return {
    tablePresent: Boolean(table),
    columnConflicts,
    objects: objectNames,
    missingObjects,
    objectConflicts,
  };
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const before = await schemaState();
  const beforeConflicts = [...before.columnConflicts, ...before.objectConflicts];
  if (before.tablePresent && beforeConflicts.length > 0) {
    return apiError(
      "DIRECT_STREAM_SCHEMA_CONFLICT",
      `The existing direct Stream schema does not match migration 0021: ${beforeConflicts.join("; ")}.`,
      409,
    );
  }

  const alreadyApplied = before.tablePresent && before.missingObjects.length === 0;
  if (!alreadyApplied) {
    const d1 = getD1();
    const now = new Date().toISOString();
    const auditStatement = d1
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      )
      .bind(
        `audit_${crypto.randomUUID()}`,
        auth.organizationId,
        auth.actor,
        "studio.schema.direct_stream_v43_applied",
        "database_schema",
        "stream_direct_uploads",
        requestId(request),
        JSON.stringify({
          migration: "0021_direct_stream_studio",
          schemaObjects: REQUIRED_SCHEMA_OBJECTS,
        }),
        now,
      );

    await d1.batch([
      ...DIRECT_STREAM_STATEMENTS.map((statement) => d1.prepare(statement)),
      auditStatement,
    ]);
  }

  const after = await schemaState();
  if (
    !after.tablePresent ||
    after.columnConflicts.length > 0 ||
    after.missingObjects.length > 0 ||
    after.objectConflicts.length > 0
  ) {
    return apiError(
      "DIRECT_STREAM_MIGRATION_INCOMPLETE",
      "The direct Stream migration did not produce the complete expected schema.",
      500,
    );
  }

  return Response.json(
    {
      migration: "0021_direct_stream_studio",
      state: alreadyApplied ? "already_applied" : "applied",
      verified: true,
      schemaObjects: after.objects,
    },
    { headers: { "cache-control": "no-store" } },
  );
}

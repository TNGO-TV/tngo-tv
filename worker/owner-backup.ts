import { logError } from "../lib/server/log";
// TNGO owner recovery export. Dedicated expiring authority; all operations are read-only.
export interface OwnerBackupEnv {
  DB: D1Database;
  BUCKET: R2Bucket;
  TNGO_BACKUP_ENABLED?: string;
  TNGO_BACKUP_SHA256?: string;
  TNGO_BACKUP_UNTIL?: string;
}
const PATH = "/api/internal/owner-backup";
const PRIVATE_HEADERS = {
  "cache-control": "private, no-store, max-age=0",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
};
const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: PRIVATE_HEADERS });
const quote = (identifier: string) => '"' + identifier.replaceAll('"', '""') + '"';
const SCHEMA_SQL = "SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name";
type SchemaEntry = { type: string; name: string; tbl_name: string; sql: string | null };
type ColumnInfo = { name: string; type: string; pk: number; hidden: number };

const FTS5_SHADOWS = ["_data", "_idx", "_docsize", "_config"];
/**
 * External-content FTS5 indexes hold no original data: they are rebuilt from their content table on restore.
 * Any other virtual table (or an FTS5 index that stores its own content) still requires a provider snapshot.
 */
export function derivedIndexes(
  schema: SchemaEntry[],
): { indexes: { name: string; content: string }[]; tables: Set<string> } | null {
  const indexes: { name: string; content: string }[] = [],
    tables = new Set<string>();
  for (const entry of schema) {
    if (entry.type !== "table" || !/CREATE\s+VIRTUAL\s+TABLE/i.test(entry.sql || "")) continue;
    const match = /USING\s+fts5\s*\(([\s\S]*)\)\s*$/i.exec(entry.sql || "");
    const content = match && /(?:^|,)\s*content\s*=\s*'([A-Za-z_][A-Za-z0-9_]*)'/i.exec(match[1]);
    if (
      !content ||
      !schema.some(
        (s) => s.type === "table" && s.name === content[1] && !/VIRTUAL/i.test(s.sql || ""),
      )
    )
      return null;
    indexes.push({ name: entry.name, content: content[1] });
    tables.add(entry.name);
    for (const suffix of FTS5_SHADOWS) tables.add(entry.name + suffix);
  }
  return { indexes, tables };
}

async function databaseSnapshot(database: D1Database, cursor?: string) {
  const session = database.withSession("first-primary");
  const before = await session.prepare(SCHEMA_SQL).all<SchemaEntry>();
  if (!before.success) throw Error("Schema unavailable");
  const applicationSchema = before.results.filter(
    (s) => !s.name.toLowerCase().startsWith("_cf_") && !s.tbl_name.toLowerCase().startsWith("_cf_"),
  );
  const derived = derivedIndexes(applicationSchema);
  if (derived === null) return reply({ error: "Schema requires provider snapshot" }, 422);
  const tableSchema = applicationSchema.filter(
    (s) =>
      s.type === "table" &&
      (s.name === "sqlite_sequence" || !s.name.startsWith("sqlite_")) &&
      !derived.tables.has(s.name),
  );
  if (tableSchema.length > 300) return reply({ error: "Schema requires provider snapshot" }, 422);
  const info = await session
    .prepare(
      "SELECT m.name AS table_name,p.name,p.type,p.pk,p.hidden FROM sqlite_schema m JOIN pragma_table_xinfo(m.name) p WHERE m.type='table' AND substr(lower(m.name),1,4)!='_cf_' ORDER BY m.name,p.cid",
    )
    .all<ColumnInfo & { table_name: string }>();
  if (!info.success) throw Error("Columns unavailable");
  const tables = tableSchema.map((s) => {
    const columns = info.results
      .filter((c) => c.table_name === s.name)
      .map(({ name, type, pk, hidden }) => ({ name, type, pk, hidden }));
    const rowid = /WITHOUT\s+ROWID/i.test(s.sql || "")
      ? null
      : ["rowid", "_rowid_", "oid"].find((id) => !columns.some((c) => c.name.toLowerCase() === id));
    if (rowid === undefined || !columns.length || columns.length > 100)
      throw Error("Unsupported column layout");
    return { name: s.name, columns, rowid, rows: [] as unknown[][] };
  });
  // Each request returns a bounded page, never a truncated whole-database export.
  // D1 sessions order reads but do not hold a transaction across HTTP requests.
  const counts = tables.length
    ? await session.batch(
        tables.map((table) => session.prepare(`SELECT COUNT(*) AS n FROM ${quote(table.name)}`)),
      )
    : [];
  if (counts.some((result) => !result.success)) throw Error("Row counts unavailable");
  const sizes = counts.map((result) => Number((result.results[0] as { n: number }).n));
  const fingerprint = Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify([applicationSchema, sizes])),
      ),
    ),
    (value) => value.toString(16).padStart(2, "0"),
  ).join("");
  let tableIndex = 0,
    offset = 0;
  if (cursor) {
    let saved;
    try {
      saved = JSON.parse(atob(cursor));
    } catch {
      return reply({ error: "Invalid database cursor" }, 400);
    }
    if (!saved || typeof saved !== "object" || Array.isArray(saved))
      return reply({ error: "Invalid database cursor" }, 400);
    if (saved.fingerprint !== fingerprint)
      return reply({ error: "Database changed; restart export or use a provider snapshot" }, 409);
    tableIndex = saved.tableIndex;
    offset = saved.offset;
    if (
      !Number.isSafeInteger(tableIndex) ||
      tableIndex < 0 ||
      tableIndex >= tables.length ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset >= sizes[tableIndex]
    )
      return reply({ error: "Invalid database cursor" }, 400);
  }
  while (tableIndex < tables.length && sizes[tableIndex] === 0) tableIndex++;
  let next: string | null = null;
  if (tableIndex < tables.length) {
    const table = tables[tableIndex];
    const names = [...(table.rowid ? [table.rowid] : []), ...table.columns.map((c) => c.name)];
    const cells = names.map((name) => {
      const id = quote(name);
      return `json_array(typeof(${id}),CASE typeof(${id}) WHEN 'integer' THEN CAST(${id} AS TEXT) WHEN 'real' THEN printf('%!.26g',${id}) WHEN 'blob' THEN hex(${id}) ELSE ${id} END)`;
    });
    const parts: string[] = [];
    for (let index = 0; index < cells.length; index += 24)
      parts.push(`json_array(${cells.slice(index, index + 24).join(",")})`);
    const ordering = table.rowid
      ? quote(table.rowid)
      : table.columns
          .filter((c) => c.pk)
          .sort((a, b) => a.pk - b.pk)
          .map((c) => quote(c.name))
          .join(",");
    if (!ordering) throw Error("Stable table ordering unavailable");
    const sql = `WITH page AS (SELECT ROW_NUMBER() OVER (ORDER BY ${ordering}) AS ordinal,json_array(${parts.join(",")}) AS encoded FROM ${quote(table.name)} ORDER BY ${ordering} LIMIT 256 OFFSET ?), measured AS (SELECT ordinal,encoded,SUM(length(CAST(encoded AS BLOB))) OVER (ORDER BY ordinal) AS bytes FROM page) SELECT encoded FROM measured WHERE bytes<=1048576 ORDER BY ordinal`;
    const page = await session.prepare(sql).bind(offset).all<{ encoded: string }>();
    if (!page.success) throw Error("Database page unavailable");
    if (page.results.length === 0)
      return reply({ error: "A row requires a provider snapshot" }, 422);
    table.rows = page.results.map((row) => (JSON.parse(row.encoded) as unknown[][]).flat());
    offset += page.results.length;
    if (offset >= sizes[tableIndex]) {
      tableIndex++;
      offset = 0;
    }
    while (tableIndex < tables.length && sizes[tableIndex] === 0) tableIndex++;
    if (tableIndex < tables.length)
      next = btoa(JSON.stringify({ fingerprint, tableIndex, offset }));
  }
  const after = await session.prepare(SCHEMA_SQL).all<SchemaEntry>();
  if (!after.success || JSON.stringify(after.results) !== JSON.stringify(before.results))
    return reply({ error: "Schema changed during capture" }, 409);
  return reply({
    format: "sqlite-typed-cells-v3-pages",
    consistency: "sequential-read; use provider export for an atomic backup",
    captured_at: new Date().toISOString(),
    fingerprint,
    complete: next === null,
    next_cursor: next,
    expected_rows: sizes,
    schema: applicationSchema,
    tables,
    excluded_provider_internal: before.results
      .filter((s) => s.name.toLowerCase().startsWith("_cf_"))
      .map((s) => s.name),
    derived_indexes: derived.indexes,
  });
}

export async function ownerBackup(request: Request, env: OwnerBackupEnv): Promise<Response | null> {
  if (new URL(request.url).pathname !== PATH) return null;
  const deny = () => new Response("Not found", { status: 404, headers: PRIVATE_HEADERS });
  const until = Number(env.TNGO_BACKUP_UNTIL),
    hash = env.TNGO_BACKUP_SHA256 || "";
  if (
    env.TNGO_BACKUP_ENABLED !== "true" ||
    !Number.isSafeInteger(until) ||
    until <= Date.now() ||
    until > Date.now() + 3600000 ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    request.method !== "POST" ||
    request.headers.has("origin")
  )
    return deny();
  const token = request.headers.get("x-owner-backup-token") || "";
  if (!/^[a-f0-9]{64}$/.test(token)) return deny();
  const actual = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  let mismatch = 0;
  for (let i = 0; i < 64; i++) mismatch |= actual.charCodeAt(i) ^ hash.charCodeAt(i);
  if (mismatch) return deny();
  try {
    const reader = request.body?.getReader(),
      decoder = new TextDecoder();
    let body = "",
      size = 0;
    if (reader)
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 8192) {
          await reader.cancel();
          return reply({ error: "Request too large" }, 413);
        }
        body += decoder.decode(part.value, { stream: true });
      }
    body += decoder.decode();
    const input = JSON.parse(body) as {
      action?: string;
      cursor?: string;
      key?: string;
      etag?: string;
      version?: string;
      offset?: number;
      length?: number;
    };
    switch (input.action) {
      case "health":
        return reply({ ok: true, read_only: true, expires_at: until });
      case "database":
        return await databaseSnapshot(env.DB, input.cursor);
      case "objects": {
        const options: R2ListOptions & { include: ("httpMetadata" | "customMetadata")[] } = {
          limit: 500,
          include: ["httpMetadata", "customMetadata"],
        };
        if (input.cursor) options.cursor = input.cursor;
        return reply(await env.BUCKET.list(options));
      }
      case "object": {
        if (
          typeof input.key !== "string" ||
          typeof input.etag !== "string" ||
          typeof input.version !== "string"
        )
          return reply({ error: "Object identity required" }, 400);
        const offset = input.offset ?? 0,
          length = input.length;
        if (
          !Number.isSafeInteger(offset) ||
          offset < 0 ||
          (length !== undefined &&
            (!Number.isSafeInteger(length) || length < 1 || length > 16777216))
        )
          return reply({ error: "Invalid byte range" }, 400);
        const object = await env.BUCKET.get(input.key, {
          onlyIf: { etagMatches: input.etag },
          ...(length !== undefined ? { range: { offset, length } } : {}),
        });
        if (!object) return reply({ error: "Object missing" }, 404);
        if (!("body" in object) || object.version !== input.version)
          return reply({ error: "Object changed" }, 412);
        return new Response(object.body, {
          headers: {
            ...PRIVATE_HEADERS,
            "content-type": "application/octet-stream",
            "content-length": String(
              object.range && "length" in object.range
                ? (object.range.length ?? object.size)
                : object.size,
            ),
            "x-backup-offset": String(
              object.range && "offset" in object.range ? (object.range.offset ?? 0) : 0,
            ),
            "x-backup-version": object.version,
            "x-backup-etag": object.etag,
          },
        });
      }
      default:
        return reply({ error: "Unknown backup action" }, 400);
    }
  } catch (error) {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("studio.backup.read", error, { request, status: 503 });
    return reply(
      {
        error: "Read-only backup failed",
      },
      503,
    );
  }
}

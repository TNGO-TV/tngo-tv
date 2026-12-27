// Makes TNGO TV's nightly encrypted copy of its database. Runs on a schedule only: it has no address.
// Database -> SQL -> gzip -> encrypted for a key this Worker can't open -> private bucket -> read back.
// It reads through its own database binding, so there is no Cloudflare key to keep or lose.
// Never logs data, keys or database messages.
const MAX_BYTES = 60 * 1024 * 1024; // Held in memory. Past this, copy the tables in parts.
const FORMAT = "tngo-d1-backup-v3";
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const hex = (bytes) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
const sha256 = async (bytes) => hex(await crypto.subtle.digest("SHA-256", bytes));
const ident = (name) => `"${name.replaceAll('"', '""')}"`;

class BackupError extends Error {}

const SCHEMA = `SELECT type, name, sql FROM sqlite_schema
  WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY rowid`;
// Generated columns are left out: the database fills them in again.
const COLUMNS = `SELECT m.name AS "table", c.name AS "column" FROM sqlite_schema m, pragma_table_info(m.name) c
  WHERE m.type = 'table' AND m.name NOT LIKE '_cf_%' ORDER BY m.name, c.cid`;

/** The whole database as SQL, read in one transaction so every table is from the same moment. */
export async function copySql(db) {
  const preflight = await db.batch([
    db.prepare(SCHEMA),
    db.prepare(COLUMNS),
    db.prepare("PRAGMA page_count"),
    db.prepare("PRAGMA page_size"),
  ]);
  const estimatedMetaBytes = Math.max(
    preflight[0]?.meta?.size_after ?? 0,
    preflight[1]?.meta?.size_after ?? 0,
  );
  const pageCount = Number(preflight[2]?.results?.[0]?.page_count ?? 0);
  const pageSize = Number(preflight[3]?.results?.[0]?.page_size ?? 0);
  const estimatedPageBytes =
    Number.isFinite(pageCount) && Number.isFinite(pageSize) && pageCount > 0 && pageSize > 0
      ? pageCount * pageSize
      : 0;
  if (Math.max(estimatedMetaBytes, estimatedPageBytes) > MAX_BYTES) {
    throw new BackupError("DATABASE_TOO_LARGE");
  }
  const [schema, columns] = preflight.slice(0, 2).map(({ results }) => results);
  const search = schema.filter(({ sql }) => /^CREATE VIRTUAL TABLE/i.test(sql));
  if (
    search.some(({ sql }) => !/USING\s+fts5\s*\(/i.test(sql) || !/\bcontent\s*=\s*'\w+'/i.test(sql))
  )
    throw new BackupError("UNSUPPORTED_SEARCH_TABLE");
  // A search index is rebuilt from its source table, so its own storage tables aren't copied.
  const storage = new Set(
    search.flatMap(({ name }) =>
      ["data", "idx", "docsize", "config", "content"].map((part) => `${name}_${part}`),
    ),
  );
  const own = schema.filter((item) => !search.includes(item) && !storage.has(item.name));
  const tables = own.filter(({ type }) => type === "table");
  const counted = columns.some(({ table }) => table === "sqlite_sequence");
  const sources = [...tables.map(({ name }) => name), ...(counted ? ["sqlite_sequence"] : [])].map(
    (name) => ({
      name,
      columns: columns.filter(({ table }) => table === name).map(({ column }) => column),
    }),
  );
  if (!tables.length || sources.some((source) => !source.columns.length))
    throw new BackupError("NO_TABLES");

  const read = await db.batch([
    db.prepare(SCHEMA),
    ...sources.flatMap((source) => [
      db.prepare(`SELECT COUNT(*) AS n FROM ${ident(source.name)}`),
      // quote() writes each value as SQL inside the database, so nothing is rounded or re-encoded here.
      db.prepare(
        `SELECT ${source.columns.map((column, i) => `quote(${ident(column)}) AS c${i}`).join(", ")} FROM ${ident(source.name)}`,
      ),
    ]),
  ]);
  if ((read[0].meta?.size_after ?? 0) > MAX_BYTES) throw new BackupError("DATABASE_TOO_LARGE");
  if (JSON.stringify(read[0].results) !== JSON.stringify(schema))
    throw new BackupError("SCHEMA_CHANGED_WHILE_COPYING");

  const lines = [
    "PRAGMA foreign_keys=OFF;",
    "BEGIN TRANSACTION;",
    ...tables.map(({ sql }) => `${sql};`),
  ];
  let estimatedSqlBytes = lines.reduce((sum, line) => sum + line.length + 1, 0);
  let rows = 0;
  sources.forEach((source, i) => {
    const values = read[2 + i * 2].results;
    if (values.length !== read[1 + i * 2].results[0].n) throw new BackupError("ROWS_MISSING");
    rows += values.length;
    // Putting rows back starts new counters: the copied ones replace them.
    if (source.name === "sqlite_sequence") lines.push("DELETE FROM sqlite_sequence;");
    const into = `INSERT INTO ${ident(source.name)} (${source.columns.map(ident).join(",")}) VALUES(`;
    for (const row of values) {
      const statement = `${into}${source.columns.map((_, c) => row[`c${c}`]).join(",")});`;
      estimatedSqlBytes += statement.length + 1;
      if (estimatedSqlBytes > MAX_BYTES) throw new BackupError("DATABASE_TOO_LARGE");
      lines.push(statement);
    }
  });
  for (const { name, sql } of search)
    lines.push(`${sql};`, `INSERT INTO ${ident(name)}(${ident(name)}) VALUES('rebuild');`);
  // Triggers come last, so they don't fire while rows are put back.
  lines.push(
    ...own.filter(({ type }) => type !== "table").map(({ sql }) => `${sql};`),
    "COMMIT;",
    "",
  );
  const encoded = new TextEncoder().encode(lines.join("\n"));
  if (encoded.byteLength > MAX_BYTES) throw new BackupError("DATABASE_TOO_LARGE");
  return { sql: encoded, tables: tables.length, rows };
}

/**
 * Reconciles restored backup records against post-snapshot erasures and session revocations
 * so directory/reports/tokens stay aligned with deletion horizons independently of relay generations.
 */
export function reconcileBackupPrivacy({
  accounts = [],
  sessions = [],
  erasedAccountIds = [],
  revokedSessionIds = [],
  deletionHorizonIso,
}) {
  if (!Number.isFinite(Date.parse(String(deletionHorizonIso ?? "")))) {
    throw new BackupError("INVALID_DELETION_HORIZON");
  }
  const erasedSet = new Set(erasedAccountIds);
  const revokedSet = new Set(revokedSessionIds);
  const remainingAccounts = accounts.filter((id) => !erasedSet.has(id));
  const remainingSessions = sessions.filter((id) => !revokedSet.has(id));
  return {
    deletionHorizonIso,
    remainingAccounts,
    remainingSessions,
    reappliedErasures: accounts.length - remainingAccounts.length,
    reappliedRevocations: sessions.length - remainingSessions.length,
  };
}

/** One header line, then the ciphertext. Only the private key kept on Server A opens the wrapped key. */
export async function seal(sql, publicKeyBase64, about) {
  const zipped = await new Response(
    new Blob([sql]).stream().pipeThrough(new CompressionStream("gzip")),
  ).arrayBuffer();
  const publicKey = await crypto.subtle.importKey(
    "spki",
    Uint8Array.from(atob(publicKeyBase64), (c) => c.charCodeAt(0)),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["wrapKey"],
  );
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header = new TextEncoder().encode(
    JSON.stringify({
      format: FORMAT,
      ...about,
      sql_sha256: await sha256(sql),
      sql_bytes: sql.byteLength,
      key: b64(await crypto.subtle.wrapKey("raw", key, publicKey, { name: "RSA-OAEP" })),
      iv: b64(iv),
    }) + "\n",
  );
  // The header is authenticated too: a changed header no longer opens.
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: header },
    key,
    zipped,
  );
  return new Blob([header, sealed]).arrayBuffer();
}

export async function backup(env, now = Date.now()) {
  const made = new Date(now).toISOString();
  try {
    const { sql, tables, rows } = await copySql(env.DB);
    const file = await seal(sql, env.PUBLIC_KEY, {
      database: env.DATABASE_NAME,
      made,
      tables,
      rows,
    });
    const digest = await sha256(file);
    const name = `tngo-tv/${made.slice(0, 10).replaceAll("-", "/")}/${made.slice(11, 19).replaceAll(":", "")}-${digest.slice(0, 16)}.sql.gz.enc`;
    await env.BACKUPS.put(name, file, { sha256: digest });
    const stored = await env.BACKUPS.get(name);
    if (!stored || (await sha256(await stored.arrayBuffer())) !== digest)
      throw new BackupError("READ_BACK_DIFFERS");
    const status = { ok: true, made, name, tables, rows, bytes: file.byteLength };
    await env.BACKUPS.put("status/latest.json", JSON.stringify(status));
    console.log(JSON.stringify({ event: "backup.made", ...status }));
    return status;
  } catch (error) {
    // Our own codes only: a database message could carry data.
    const code = error instanceof BackupError ? error.message : "UNEXPECTED";
    await env.BACKUPS.put("status/latest.json", JSON.stringify({ ok: false, made, code })).catch(
      () => {},
    );
    console.error(JSON.stringify({ event: "backup.failed", made, code }));
    throw new Error(`Backup failed: ${code}`);
  }
}

const worker = { scheduled: (_event, env) => backup(env) };
export default worker;

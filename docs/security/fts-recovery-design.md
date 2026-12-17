# Native D1 export and FTS recovery

The hosted backup candidate uses one native provider export, not the paginated
owner-recovery endpoint. Activation remains default-off. Local tests use mock HTTP
and storage with real SQLite and GPG; no hosted export, production SQL, provider
configuration, secret access or deployment has been performed.

## The FTS-compatible contract

The [D1 export API](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/export/)
now documents `dump_options.compatibility: "sqlite3_cli_only"`. Unlike the default
`d1` format, this mode includes virtual tables, including FTS5, and matches SQLite
`.dump`. Installed Wrangler 4.175.0 and the current
[Wrangler command documentation](https://developers.cloudflare.com/workers/wrangler/commands/d1/#d1-export)
confirm this option. The general import/export guide's virtual-table restriction
applies to the default export format; it does not describe this compatibility mode.

The client requests `output_format: "polling"`, all tables, schema and data, and
`compatibility: "sqlite3_cli_only"` on every poll. The provider serializes export
with database requests. A completed export supplies one signed **SQL dump** URL,
not a SQLite database-file URL. This removes the app-level multi-page consistency
problem without an application write freeze. Provider export can temporarily block
database requests; schedule activation must account for that availability cost.

The compatibility flag is material: switching from Wrangler to REST with the
same default options would not solve the FTS restriction. Error responses never
fall back to a paginated or per-table capture. Polls, wall-clock duration, response
size, statement size and download size are bounded. HTTP errors, timeouts, missing
bookmarks, unsupported states, redirects and incomplete downloads fail closed.
Only Cloudflare R2 export download origins are accepted; the bearer token goes
only to the fixed Cloudflare API origin. Neither bookmarks nor signed URLs are
logged or written to the artifact manifest.

## Safe local restore

SQLite `.dump` encodes virtual-table definitions as literal `sqlite_master`
INSERTs bracketed by `PRAGMA writable_schema` markers. The verifier decodes only
the exact literal catalog form for an external-content FTS5 table, verifies its
identity/content table, and executes a normal `CREATE VIRTUAL TABLE` instead.
**It never enables writable_schema or executes a catalog INSERT.** Other virtual
modules, self-contained/contentless FTS, malformed catalog entries, incomplete
transactions and unsupported SQL fail closed.

Owned FTS `_data`, `_idx`, `_docsize`, `_config` and `_content` shadow rows are
skipped. Ordinary tables merely sharing a suffix are retained. Source tables load
before triggers to avoid replaying derived writes. The verifier recreates the FTS
schema, runs `INSERT INTO <fts>(<fts>) VALUES('rebuild')`, and checks external-content
FTS integrity, `PRAGMA integrity_check` and foreign keys. Rebuild binds the index
to the restored content rowids; SQLite `.dump` does not promise to preserve hidden
rowids. Ordinary values and application IDs must survive unchanged.

Raw `sqlite3_cli_only` output **cannot be imported directly into D1**. The artifact
contains the original SQL, acquisition/checksum metadata and restore verification.
Use the supplied verifier in an isolated SQLite recovery environment. A future
hosted recovery must use a reviewed D1-compatible import of ordinary data plus
schema/index recreation, and needs a separate authorized disposable hosted drill.
This PR neither provisions a target nor claims a tested hosted restore.

The job encrypts with a public GPG key before upload and reads back ciphertext to
check its SHA-256 before reporting success. The production private key stays
outside CI; decryption is verified in the local rehearsal and must be periodically
verified by its custodian. Provider retention, object-lock, key custody, alerting,
recovery objectives and media custody are separate operational checks.

## Local evidence and reproduction

The follow-up base is `c9cf50762b3c8e2aebc18616cafdb156df5ab4d7`, including migration
`0242_account_redaction_and_catalogue.sql`. With Node 22.23.4+, Python SQLite/FTS5
and GnuPG, after `npm run install:ci`:

```sh
node --test tests/native-d1-export.test.mjs tests/d1-changes-guard.test.mjs
CLOUDFLARE_CF_FETCH_ENABLED=false node --test tests/fts-recovery.test.mjs
```

The native test applies every repository migration with real `node:sqlite`, seeds
a neutral news article and uses Python's real SQLite `.dump` output as the mock
provider payload. It deliberately corrupts shadow bytes. Eleven Python contract
checks cover polling, failure/timeout handling, default-off settings, origin and
redirect rules, catalog spoofing, legacy paginated rejection, encryption,
ciphertext readback/decryption, exact schema/data restore, FTS search parity and
integrity. The signed URL and storage service are synthetic; these checks prove
the client and local restore, not a completed hosted backup.

The earlier paginated rehearsal remains as an explicit negative control: frozen
local pages restore successfully, but same-count edits between pages produce
mixed generations without changing the cursor fingerprint. Such captures are
never accepted by hosted mode. Its cold Miniflare metadata/schema rejection is
retained and the capture restarts from page one; no schema check is relaxed.
`fts-recovery-receipt.json` records the earlier local-only baseline and its exact
base, not the follow-up native export verification.

Keep activation off until the owner completes configuration and an authorized
isolated hosted acquisition/readback/recovery drill. No production FTS drop or
application-wide write fence is needed by this native export design.

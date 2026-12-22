# D1 backups

## The nightly copy (live since 22 Dec 2026)

Cloudflare Worker `tngo-backup`, code in `ops/d1-backup`, runs at 09:17 UTC. The owner chose Cloudflare on
22 Dec 2026.

- It copies every table of `tngo-tv` in one transaction, through its own database binding. No Cloudflare key exists for it.
- The copy is encrypted before it is stored in the private bucket `tngo-backups`. The Worker holds only the
  public half of the key. The private half is on Server A, `/opt/tngo-backup-key`, and nowhere else.
- Nobody can delete a copy for 30 days (bucket lock). Copies are deleted after 35 days.
- `status/latest.json` in the bucket says when the last copy was made, or the code of what failed.
- It holds the database only: not the films and pictures in the `tngo-tv` bucket.

To restore: fetch a copy, open it on Server A with `ops/d1-backup/open.py`, check it with `verify_restore`
from `scripts/security/d1-backup.py`, then load the SQL into a new D1 database. Never load it over the live one.
D1's own Time Travel is the quicker way back for a recent mistake.

Everything below describes the older GitHub workflow. Its settings were never made; it runs by hand only.

# The GitHub workflow — default-off

Keep `TNGO_BACKUP_SCHEDULE_ENABLED` absent/false until configuration and an
independent hosted recovery drill are approved. The current schema contains
external-content FTS5. The native client explicitly requests the documented
`sqlite3_cli_only` compatibility mode; the default `d1` export format does not
support this schema. See [the contract and recovery design](fts-recovery-design.md).
No production export or provider settings were used to validate this candidate.

The dedicated `d1-backup.yml` workflow performs only a D1 export and an encrypted
backup upload. It does not enable the legacy release workflow, apply migrations,
change Worker settings, or deploy. It has no schedule; manual dispatch
is restricted to the repository default branch.

It remains inactive until the owner sets `TNGO_BACKUP_SCHEDULE_ENABLED=true` and
configures the `backups` GitHub environment. No hosted settings are changed by the
implementation or its tests. Verify the native compatibility mode and recovery in an isolated hosted drill before
activation. Require the appropriate environment approvals for
manual/first-run activation and restrict its branch policy to the default branch.

## Required names

| Name                               | GitHub location              | Purpose                                                                                               |
| ---------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| `TNGO_BACKUP_SCHEDULE_ENABLED`     | Repository variable          | Explicit activation, default absent/false                                                             |
| `TNGO_BACKUP_CLOUDFLARE_API_TOKEN` | `backups` environment secret | Least-privilege D1 export token                                                                       |
| `TNGO_BACKUP_ACCOUNT_ID`           | Environment secret           | Source account                                                                                        |
| `TNGO_BACKUP_DATABASE_ID`          | Environment secret           | Exact source D1 database UUID                                                                         |
| `TNGO_BACKUP_DATABASE_NAME`        | Environment variable         | Exact source database name                                                                            |
| `TNGO_BACKUP_GPG_PUBLIC_KEY`       | Environment secret           | Armored public encryption key; never its private key                                                  |
| `TNGO_BACKUP_GPG_RECIPIENT`        | Environment variable         | Independently verified full encryption-key fingerprint                                                |
| `TNGO_BACKUP_S3_ENDPOINT`          | Environment secret           | HTTPS S3-compatible origin at an independent backup provider, or a separate private R2 backup account |
| `TNGO_BACKUP_S3_BUCKET`            | Environment secret           | Dedicated private backup bucket                                                                       |
| `TNGO_BACKUP_S3_ACCESS_KEY_ID`     | Environment secret           | Backup-only upload/readback identity                                                                  |
| `TNGO_BACKUP_S3_SECRET_ACCESS_KEY` | Environment secret           | Backup-only signing secret                                                                            |

Keep the decryption key outside GitHub, Cloudflare and the backup bucket. Establish
retention, versioning/object-lock and access policy independently with the owner.
Prefer an off-Cloudflare provider to avoid sharing the source account's failure
boundary. No public ACL, public download URL or unencrypted Actions artifact is
created. The workflow only receives the public encryption key.

## Integrity and recovery

`scripts/security/d1-backup.py` calls the native D1 `/export` REST endpoint with
`output_format: "polling"` and `dump_options.compatibility: "sqlite3_cli_only"`. It requests all schema and data in one provider export,
continues with `at_bookmark`, requires `status: "complete"`, and downloads the single
signed SQL object. This is the same backend export used by Wrangler, with the FTS-compatible mode
explicitly selected. The API documents that mode as SQLite `.dump`, including
virtual tables; its raw output cannot be imported directly into D1. No application
write freeze is required, although the native export blocks database requests
while it runs. Local mock responses do not prove a completed hosted backup.

Both the workflow and script require `TNGO_BACKUP_SCHEDULE_ENABLED=true`. Until it and
every name above are set, each run fails and lists the missing names. Native
API errors (including unsupported FTS), non-2xx responses, redirects, missing
bookmarks, polling deadlines, incomplete downloads and unverified acquisition
metadata fail closed. There is no table-by-table or legacy paginated fallback.
Only HTTPS download hosts beneath `r2.cloudflarestorage.com` are accepted; the API
token is never sent to the signed download. A different provider download origin
requires a reviewed contract update, not a configurable arbitrary host. Responses,
bookmarks and signed URLs are never logged or placed in the encrypted manifest.

The restore verifier streams bounded SQL statements into a new local SQLite
file. It identifies external-content FTS5 virtual tables from their explicit
schema, skips only their owned `_data`, `_idx`, `_docsize`, `_config` and `_content`
shadow tables, loads source data before triggers, then recreates and rebuilds the
indexes. Tables merely sharing a suffix are preserved. Contentless/self-contained
FTS and other virtual-table modules fail closed. No source-side FTS table is
changed. The verifier checks FTS external-content integrity, SQLite integrity,
foreign keys, table counts and SHA-256. Literal virtual-schema catalog entries from SQLite `.dump` are decoded into
normal CREATE statements; writable-schema markers and raw catalog writes are
never executed. Other unsupported SQL fails rather than silently dropping source data.

SQL, a checksum file and the validation/acquisition manifest are packed and GPG
encrypted before S3 upload. A readback of the uploaded ciphertext must match its
SHA-256 before success is reported. Only the ciphertext checksum and success are
logged; child stdout/stderr never expose SQL rows or provider request details.
Temporary plaintext is removed on normal completion or handled failure; an
interrupted job relies on ephemeral runner teardown. Signing settings are never
packed. The hosted job has only a public encryption key, so decryption is exercised
in isolated recovery drills, not by giving CI the production private key.

After hosted acquisition is independently verified, the owner should periodically download a ciphertext into an isolated recovery
machine, verify its encrypted SHA-256 metadata, decrypt with the separately held
key, check `SHA256SUMS`, and run the same local restore verifier. Do not test a
restore against production. Record the restore result without personal rows or
credentials. A successful mocked pipeline test does not prove provider access,
key custody, retention, or a genuine provider backup; those remain activation
and recovery-drill tasks for the owner.

## Expiring owner recovery endpoint

`POST /api/internal/owner-backup` retains its separate, default-off, one-hour
maximum credential boundary (`TNGO_BACKUP_ENABLED`, `TNGO_BACKUP_SHA256`,
`TNGO_BACKUP_UNTIL`). Its `database` action now returns `sqlite-typed-cells-v3-pages`:
metadata, at most 256 rows / 1 MiB of encoded cells, `next_cursor`, `complete`, and
expected per-table counts. Continue with the returned cursor until `complete` is
true; validate counts before accepting the export. Never treat a single response
with a cursor as a whole database. A row too large for a page fails explicitly.

`capture-owner-recovery.py` follows every cursor and validates the completed export.
The 20,000-row / 8 MiB whole-export cap is removed. Schema and row-count changes
invalidate cursors. Updates that keep row counts unchanged can span pages:
**D1 session reads are sequentially consistent, not an atomic multi-request
snapshot.** Hosted backup uses the single native export with explicit FTS compatibility;
the paginated endpoint remains an operational recovery tool only. Even a complete
paginated dump is rejected as a hosted acquisition. See the design for the separate
negative-control proof showing mixed generations across pages.

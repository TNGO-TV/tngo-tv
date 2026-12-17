# Encrypted D1 backup candidate — activation blocked by FTS

**Keep `TNGO_BACKUP_SCHEDULE_ENABLED` absent/false.** The current schema contains
the external-content `tngo_search_fts` virtual table (migration `0142`). Cloudflare
[documents](https://developers.cloudflare.com/d1/best-practices/import-export-data/#known-limitations)
that export is unsupported for databases containing virtual tables. The workflow
below has not been verified as a usable backup of this schema. Do not enable it,
drop production FTS, or substitute sequential pages and call them an atomic backup.
See [the local recovery proof and hosted recovery design](fts-recovery-design.md).

The dedicated `d1-backup.yml` workflow performs only a D1 export and an encrypted
backup upload. It does not enable the legacy release workflow, apply migrations,
change Worker settings, or deploy. Its schedule runs at 03:17 UTC; manual dispatch
uses the same steps and is restricted to the repository default branch.

It remains inactive until the owner sets `TNGO_BACKUP_SCHEDULE_ENABLED=true` and
configures the `backups` GitHub environment. No hosted settings are changed by the
implementation or its tests. Resolve the FTS snapshot prerequisite before any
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
| `TNGO_BACKUP_S3_ACCESS_KEY_ID`     | Environment secret           | Backup-only upload identity                                                                           |
| `TNGO_BACKUP_S3_SECRET_ACCESS_KEY` | Environment secret           | Backup-only signing secret                                                                            |

Keep the decryption key outside GitHub, Cloudflare and the backup bucket. Establish
retention, versioning/object-lock and access policy independently with the owner.
Prefer an off-Cloudflare provider to avoid sharing the source account's failure
boundary. No public ACL, public download URL or unencrypted Actions artifact is
created. The workflow only receives the public encryption key.

## Integrity and recovery

`wrangler d1 export --remote` produces the SQL. The verifier streams SQL statements
into a new local SQLite database, including quoted semicolons, triggers and
transaction boundaries. It checks `PRAGMA integrity_check`, foreign keys, table
row counts and SHA-256. SQL, a checksum file and the validation manifest are packed
and encrypted before the S3 upload. Only the ciphertext checksum and success are
logged; child stdout/stderr never expose SQL rows or provider request details.
Temporary plaintext is removed on normal completion or handled failure; an interrupted
job relies on ephemeral runner teardown. Signing settings are never packed.

The owner should periodically download a ciphertext into an isolated recovery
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
snapshot.** The nightly provider export is also blocked by the current FTS schema;
it is not an available authoritative backup path. The paged endpoint is an
operational recovery export, subject to a separately established write freeze if
a coherent recovery point is needed. No complete hosted write freeze or supported
FTS-compatible hosted snapshot acquisition has been verified here.

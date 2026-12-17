# FTS recovery proof and blocked hosted snapshot prerequisite

This is a local recovery candidate, not a production backup implementation or a
successful hosted backup receipt. The scheduled workflow remains default-off and
unchanged. No provider export, production SQL, settings, secrets, provisioning,
dispatch, deployment or remote storage is needed by the proof.

## Why the full export is blocked

Migration `0142_search_fts.sql` creates `tngo_search_fts` with external content in
`tngo_search_documents`. The owner supplied read-only confirmation of this virtual
table on active version `61b215c2-036a-4ed6-b979-148b55a37ddf`; this rehearsal does not
query that deployment or establish its complete migration history.

Cloudflare's [D1 export limitations](https://developers.cloudflare.com/d1/best-practices/import-export-data/#known-limitations)
state: “Export is not supported for virtual tables, including databases with
virtual tables.” Their documented workaround deletes and recreates virtual
tables. That production mutation is outside this task and is not an acceptable
backup procedure here. Neither `--table` exports across separate requests nor D1
session bookmarks establish a common database snapshot. Encryption and successful
restore cannot repair an inconsistent acquisition.

## Reproduce the isolated recovery proof

Use Node 22.23.4 or later, Python 3 with FTS5 SQLite, and GnuPG. After
`npm run install:ci`, run:

```sh
CLOUDFLARE_CF_FETCH_ENABLED=false node --test tests/fts-recovery.test.mjs
```

Optionally set `TNGO_FTS_PROOF_RECEIPT` to a local output file. It records migration
hashes, row counts, artifact hashes and verification results, never keys or row
contents. All temporary data and the ephemeral synthetic decryption key are
removed when the test finishes. The encrypted artifact is deliberately disposable;
its receipt is evidence of a rehearsal, not a retained recovery backup.

The test provisions only a local Miniflare D1 binding. It applies every numbered
repository migration, unchanged and in order, through `node:sqlite` to that
binding's disposable SQLite storage before reads, matching the existing local
Worker fixture technique. This is not proof of hosted migration parity. It seeds
300 neutral news rows and reads the actual authenticated owner-backup Worker route
against the local D1 binding, with network egress refused. Writers remain stopped
through the successful capture; this is a harness invariant, not a database lock
or a new snapshot API. A cold Miniflare session lazily creates `_cf_METADATA`;
the first capture is rejected by the unchanged schema guard. The proof discards
that response and starts again from page one after initialization. No partial
export is accepted and no schema check is relaxed.

It follows all cursors, verifies the schema fingerprint, complete marker and all
table counts, and captures FTS source rows without derived shadow-table rows. The
existing recovery script creates tables, restores typed cells/rowids, adds indexes,
views and triggers, and rebuilds the FTS index. The proof compares the restored
schema and every exported table's cells and SQLite storage classes independently
against the frozen source, checks integrity/foreign keys and exercises restored
search, including update/delete trigger maintenance. Internal `_cf_` storage is
excluded, as in the existing export contract; FTS shadow contents are rebuilt,
not copied or counted as source data.

Before restore, real GPG encrypts the capture using a newly generated local test
key. A separate local directory stands in for artifact storage; the original
plaintext and ciphertext are removed, the stored ciphertext is read back and its
SHA-256 checked, then decrypted and compared byte-for-byte. Changed ciphertext
fails the checksum check; decryption without the private key fails. This verifies
the cryptographic/file round trip only, not S3/R2 delivery, key custody, retention,
object lock, or recoverability after loss of the Cloudflare account.

The test also changes titles without changing row counts between two pages and
demonstrates that the unchanged fingerprint accepts mixed generations. Such a
capture is **not atomic**, even if counts and SQLite integrity pass.

## Exact remaining recovery design

Keep both backup activation and production recovery access closed until one of
these acquisition paths is implemented and independently rehearsed:

1. A documented FTS-compatible, consistent provider snapshot that can be restored
   or cloned to an isolated database, without changing the source. Verify the
   exact supported acquisition/clone API, snapshot identity, retention and restore
   semantics first. No such path was established in this pass. D1 Time Travel
   should not be presented as an independent encrypted external backup or assumed
   to support cross-database cloning without verification.
2. A proven, owner-authorized write-freeze recovery window for the existing typed
   paged export. Every writer must honor the same durable fence: web requests,
   queues, crons, webhooks, background work, imports, administrative SQL and schema
   migrations. Drain in-flight writes, pin a migration/schema epoch, capture and
   validate all pages, then release the fence. A UI maintenance switch or session
   bookmark is insufficient. No comprehensive write fence exists in this
   candidate; do not enable this procedure on production based on the local test.

After acquisition is resolved, reuse the current exact typed restore and FTS
rebuild rather than writing a parallel recovery format. Encrypt before uploading;
use a separate private failure domain and an independently held decryption key.
Record immutable artifact identity, encrypted/plaintext hashes, schema/migration
identity, all table counts and the acquisition consistency evidence. Read back the
actual stored object and rehearse decryption, cell-complete restore and search in
an isolated target. Retention, delete protection, failed/missed-run alerting,
recovery objectives and key recovery require explicit verification before
activation. Database recovery alone does not prove private media/original custody.

No production FTS drop, newly granted authority, workflow dispatch, provider
configuration or release operation is part of this candidate.

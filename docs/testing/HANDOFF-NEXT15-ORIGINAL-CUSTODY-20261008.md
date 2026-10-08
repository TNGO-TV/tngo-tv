# Task 14: original-custody recovery checkpoint — 2026-10-08

This increment extends the existing owner recovery workflow. It does not activate the exporter, capture real media, change production, select a provider, or add a migration.

## Corrected gap

The existing backup exported the whole R2 inventory, but its recovery check followed older `media_assets.storage_key` rows. New independent sources are referenced by immutable `media_original_receipts` while their encoded delivery assets may have no storage key. A missing or corrupt independent original could therefore escape the old reference check.

`scripts/capture-owner-recovery.py` now binds every receipt to the captured upload identity and verifies the exact organization, scope, uploader, key, ETag, byte count, filename, MIME, provenance and verification timestamp. It checks captured R2 metadata and nonempty object version, reads every bounded 8 MiB part, rebuilds the canonical immutable SHA256 part manifest, and separately calculates whole-file SHA256. ETag is only object identity; it is not presented as a checksum.

The original-custody report is included inside the private encrypted recovery artifact. After decrypting, the same receipt and byte verification runs again against the restored database and objects. Conditional export reads also require exact ETag, version, range offset, length and no-store behavior, with a streaming size bound. The existing typed-cell SQLite restore and legacy reference verification remain in place.

A Cloudflare delivery only resolves a historical custody gap when its accepted provider object, asset identity and original receipt agree and its real channel/course upload binds the same organization, scope and actor. Misleading links remain gaps. Existing live encoder events explicitly report independent capture as unimplemented.

## Evidence

The 73 affected tests pass with no failures or skips. Python syntax passes. Canonical lint passes with 0 errors and 64 existing warnings.

The new tests use the actual read-only owner exporter, the migrated SQLite schema and a Miniflare R2 bucket. The inert source has 8,388,631 bytes in two parts. The tests exercise actual loopback HTTP capture, GPG encryption, decryption, database restore and original-part re-verification.

- 22 adversarial cases reject missing objects, substituted receipts, changed identity, wrong tenant/scope/uploader, wrong checksums, invalid part evidence, corrupt or extra bytes, traversal and symlink paths.
- Three provider/actor association cases preserve a visible custody gap instead of granting false coverage.
- Actual capture runs reject a missing object and an object labelled for another organization.
- Replacing the object during capture returns HTTP 412 and fails without a success receipt or encrypted archive.
- The valid encrypted restore preserves one exact receipt and its original bytes while keeping the historical and live-capture gaps visible.

Exact commands, source hashes and log hashes are in `docs/testing/NEXT15-ORIGINAL-CUSTODY-VERIFICATION-20261008.json`. Logs are saved under `docs/testing/evidence/NEXT15-ORIGINAL-CUSTODY-20261008/`.

## Gates still open

Task 14 remains incomplete: real provider acceptance/re-ingest, recovery of already missing historical sources, independent original capture for live broadcasts, and second-cloud media replication/restore remain unexecuted. A verified local encrypted backup is not evidence of second-cloud replication. Existing R2 original storage is independent of Stream encoding; it does not establish a separate cloud provider copy.

Task 15 remains incomplete. The existing Cloudflare, Mux, Bunny and AWS evaluation/contracts are preserved. Runtime selection, provider provisioning, tariffs and paid commitments remain unset. No North America or early Asia measurements were run in this increment. The original regional matrix and rollout criteria remain in force.

## Integration

Apply this commit after `5b2c3dc9fcf13fb4f8cb9e86ae96a1fd8b62ab6a`. Source changes are limited to the existing capture script and its new test; no shared schema, migration journal, browser UI or provider configuration changed. Root owns combined verification and any deployment. Generated `scripts/__pycache__` files are excluded from the commit.

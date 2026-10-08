# Brand artwork original-retention correction — 8 October 2026

Parent: `6609e5227ae3a6b3e931cbdc999b4edaa4e438fd`. This separately owned increment depends on that commit's `lib/server/retained-image.ts`. Command owns integration and combined migration validation. No deployment is included.

## Behavior and scope

The Brand artwork upload and private preview previously trusted R2 object size. Six adversarial cases reproduced a successful preview of corrupt or incorrectly scoped objects before this change. Upload now conditionally writes an absent content-addressed object and reads back the exact bytes, SHA256 and original organization/channel/slot metadata before accepting a database asset. A lost write reply is reconciled only by a successful exact readback; existing objects are not overwritten. Missing, corrupt or foreign readback cannot produce a successful upload receipt.

Private previews and Brand, Creator and Business published artwork readers now hash the actual returned bytes and enforce organization/channel/slot/SHA256 metadata. Valid existing artwork remains readable. Invalid or metadata-less originals fail closed. Published access still uses the existing approved-snapshot and withdrawal predicates. The only shared public-profile helper change projects its already matched channel ID for this binding.

All six production files were byte-identical to canonical at the recorded baseline. Existing artworkMutationAuthority, stable identity, review, revision-race, transactional audit and publication code is preserved. No schema or UI appearance changes.

## Verification

Evidence: `docs/testing/evidence/MEDIA-BRAND-RETENTION-20261008/`.

- Before: 20 prior tests passed; six new corruption/scope checks failed as expected.
- Final affected suites: 64/64 passed. Covers actual SQLite-backed upload/review/retry, actor revocation, inactive workspace, audit rejection, ignored writes, concurrent revisions, publication/withdrawal and three scoped public readers. Public-reader adversarial tests isolate the publication helper; existing public-profile tests independently exercise its actual predicates.
- Real PNG disk restore acceptance: 22,335 bytes; SHA256 `ff45f020f5abf40bd199b133e6fb3e0eff519727c6e49d33d82cef41c4ec5ae4`; native sharp decode 1800×600 RGBA. SQLite snapshot integrity passed. Missing original produced 503; disk-restored bytes and metadata produced 200 with exact original bytes; retry 200 added no audit event or duplicate object.
- `node scripts/cloud-verify.mjs`: type-check, lint and production build passed. Its tests exceeded the existing 120-second wrapper limit. Two old Creator/Business test adapters also lacked the new real digest/readback dependencies; corrected adapters passed in the final 64-test run. No production code change was needed for those failures. Command reports canonical has a 300-second test timeout; this assigned lane preserves its older wrapper unchanged.
- Final changed-file ESLint passed, including the new restore acceptance script. The acceptance script was added after the initial verifier started and was separately executed and linted.
- Complete bounded-concurrency run: 2,037 tests, 2,018 passed, 10 skipped, nine failed. Eight are the previously known lane migration-chain assertions. The ninth was a static assertion looking for the private cache setting in the former upload body; it now checks the real shared helper and separately passes 1/1. Final source therefore has only the eight known unresolved lane assertions; no combined/full-green claim. Counts, exact failures and source hashes are recorded in TESTED-SOURCE.json and all-tests-final.log.

Restore command: `PYTHONDONTWRITEBYTECODE=1 TMPDIR=$PWD/.sites-runtime/media-test-tmp node scripts/acceptance/brand-artwork-retained-restore.mjs <new-output-directory-under-.sites-runtime>`. It refuses an existing output directory. This executes real handlers against isolated object/identity adapters and a real SQLite metadata snapshot. It is not remote R2 restoration, hosted durability, complete database disaster recovery, browser acceptance or live publication. Synthetic PNG and database remain in the existing VPS workspace `.sites-runtime/brand-artwork-retained-restore-20261008`.

## Remaining original acceptance

Acceptance remains 8/15, Tasks 14/15 open. This closes the identified Brand image retention implementation gap. Remote original restore/re-ingest and whole-event capture proofs still need their existing authorized runtime prerequisites; geographic North America/early Asia playback and real provider fallback remain unproven. Existing recovery timers, provider choices, live infrastructure and production publication are unchanged. See the previous MEDIA-PATH-ACCEPTANCE inventory for the exact capability gaps; no fixture evidence is promoted to live or geographic proof.

Generated tsconfig.tsbuildinfo and pre-existing scripts/__pycache__ are preserved outside this commit and copied in the VPS source checkpoint overlay. The source checkpoint excludes live data, media, secrets and other lanes.

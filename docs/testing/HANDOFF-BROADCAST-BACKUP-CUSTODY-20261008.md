# Broadcast backup custody — 8 October 2026

Continues Media dispatch315d9dcc9f856cfc2c5a58addf3eb7878d7371a3. Existing offline owner backup verification now checks retained broadcast objects instead of describing all live captures as unimplemented. It rebuilds only the database-committed receipt and segment prefix from captured private objects, reuses the Python capture verifier, and compares session totals, every receipt total, claim/actor/context identity, object metadata, checksums and chained receipts. Original spool and provider copies are not inputs. No endpoint, credential, migration, live storage, deployment or access change.

The custody and backup reports now include verified broadcast sessions/bytes and an exact reconstructed-byte SHA256. Missing captures remain explicit gaps. A verified source EOF still does not prove complete event coverage or remote provider delivery; every captured event retains its whole-event coverage gap. Current membership is not used to erase historical custody after owner revocation. Offline integrity verification grants no authority to resume forwarding.

## Evidence

Final focused recovery tests:10 pass, including21 corrupt/missing/cross-session/contradictory evidence cases. One intermediate receipt-total corruption case first failed and was fixed; its before log is retained. Earlier affected regression run:200 pass before that additional fix. Exact final source hashes and complete logs are saved under evidence/BROADCAST-BACKUP-CUSTODY-20261008. Final full lane verifier:2,015 tests,1,997 pass,10 skip,8 failures, all the established contiguous migration-chain assertions. Typecheck, lint and production build pass. FULL-VERIFICATION.json records each failure; no complete combined integration pass is inferred.

Final native normal, revocation and actual owner Stop all pass, using the existing pinned capture image, network=none, read-only source, no host ports. Normal independently recovered21,897 bytes; revocation14,575; owner Stop14,092. Normal reconstructed SHA256 matches native retained FLV bytes. Native TLS/auth/FFmpeg/Python/SQLite and protected routes execute; R2/provider control are explicit fixture adapters. This does not measure real remote durability, regional performance, native provider service acceptance or whole-event capture. The separate fixture moves its original spool aside before offline recovery.

Current generated tsconfig.tsbuildinfo is preserved. Existing Python import tests refreshed owner-recovery bytecode and created helper bytecode; checkpoint inventories preserve their current bytes and record the earlier owner-cache hash without claiming it stayed unchanged. No cache or backup purge.

## Remaining work

Task14 remains open for actual independently retained-object restore/re-ingest across all selected upload/import/runtime paths and complete coverage evidence. Task15 remains open for actual selected-provider runtime/receipt and North America/early Asia playback measurements. Browser acceptance remains blocked by the established Chromium sandbox limitation. Canonical acceptance stays8/15, original criteria unchanged. Command owns integration/combined verification. All genuine deployment, DNS/domain, security/access, credentials, paid-resource, alternate-backup/purge, Academy redesign, Tervory and Shot Bonus holds remain unchanged. Recovery timers unchanged.
